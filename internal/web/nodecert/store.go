// Package nodecert manages TLS certificates on the machine that serves an inbound.
package nodecert

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/util/common"
)

const renewBefore = 30 * 24 * time.Hour
const renewIPBefore = 72 * time.Hour

const HTTP01 = "http-01"
const DNS01 = "dns-01"
const PanelIPSource = "panel-ip"

var label = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)
var zoneID = regexp.MustCompile(`^[a-f0-9]{32}$`)
var dnsToken = regexp.MustCompile(`^[a-zA-Z0-9_-]{20,256}$`)

type Request struct {
	Domain string `json:"domain"`
	ZoneID string `json:"zoneId"`
	Token  string `json:"token"`
	Method string `json:"method,omitempty"`
	Action string `json:"action,omitempty"`
	Source string `json:"source,omitempty"`
}

type Certificate struct {
	Domain    string               `json:"domain"`
	Path      string               `json:"path,omitempty"`
	ExpiresAt time.Time            `json:"expiresAt,omitzero"`
	State     string               `json:"state"`
	Method    string               `json:"method,omitempty"`
	Issuer    string               `json:"issuer,omitempty"`
	UpdatedAt time.Time            `json:"updatedAt,omitzero"`
	IP        bool                 `json:"ip,omitempty"`
	Source    string               `json:"source,omitempty"`
	Inbounds  []CertificateInbound `json:"inbounds,omitempty"`
}

type credentials struct {
	ZoneID string
	Token  string
	Method string
}

type Store struct {
	root     string
	panelIP  string
	mu       sync.Mutex
	jobs     map[string]string
	httpSlot chan struct{}
}

func New(root string) *Store {
	return &Store{root: root, jobs: make(map[string]string), httpSlot: make(chan struct{}, 1)}
}

// NewWithPanelIP enables the shared login certificate when the public IP
// installer explicitly provisions it for this machine.
func NewWithPanelIP(root, address string) *Store {
	store := New(root)
	if ip, ok := common.PublicCertificateIP(address); ok {
		store.panelIP = ip.String()
	}
	return store
}

func (s *Store) certificatePath(domain, source string) string {
	switch source {
	case "":
		return s.path(domain, "tls.pem")
	case PanelIPSource:
		if domain != "" && domain == s.panelIP {
			return filepath.Join(filepath.Dir(s.root), "panel-ip", filepath.Base(s.root), domain, "tls.pem")
		}
	}
	return ""
}

func validDomain(domain string) bool {
	labels := strings.Split(domain, ".")
	if len(domain) > 253 || len(labels) < 2 {
		return false
	}
	for _, part := range labels {
		if !label.MatchString(part) {
			return false
		}
	}
	tld := labels[len(labels)-1]
	return tld[0] >= 'a' && tld[0] <= 'z'
}

func certificateName(value string) (string, bool) {
	value = strings.ToLower(strings.TrimSpace(value))
	if ip, ok := common.PublicCertificateIP(value); ok {
		return ip.String(), true
	}
	if validDomain(value) {
		return value, true
	}
	return "", false
}

func renewalWindow(value string) time.Duration {
	if _, ok := common.PublicCertificateIP(value); ok {
		return renewIPBefore
	}
	return renewBefore
}

func (s *Store) path(domain, name string) string {
	return filepath.Join(s.root, domain, name)
}

func fileCertificate(domain, path, source string) Certificate {
	_, ip := common.PublicCertificateIP(domain)
	result := Certificate{Domain: domain, State: "pending", IP: ip, Source: source}
	if pair, err := tls.LoadX509KeyPair(path, path); err == nil {
		if leaf, err := verifiedLeaf(pair, domain); err == nil {
			result.ExpiresAt = leaf.NotAfter
			result.Issuer = leaf.Issuer.CommonName
			if info, err := os.Stat(path); err == nil {
				result.UpdatedAt = info.ModTime()
			}
		}
	}
	if !result.ExpiresAt.IsZero() {
		result.Path = path
		result.State = "ready"
		if !time.Now().Before(result.ExpiresAt) {
			result.Path = ""
			result.State = "expired"
		}
	}
	return result
}

func (s *Store) fileStatus(domain string) Certificate {
	result := fileCertificate(domain, s.certificatePath(domain, ""), "")
	if credential, ok := s.credentials(domain); ok {
		result.Method = credential.Method
	}
	return result
}

func (s *Store) status(domain string) Certificate {
	s.mu.Lock()
	defer s.mu.Unlock()
	result := s.fileStatus(domain)
	if state := s.jobs[domain]; state != "" {
		result.State = state
	}
	return result
}

func verifiedLeaf(pair tls.Certificate, domain string) (*x509.Certificate, error) {
	leaf, err := x509.ParseCertificate(pair.Certificate[0])
	if err != nil {
		return nil, err
	}
	if err := leaf.VerifyHostname(domain); err != nil {
		return nil, err
	}
	if time.Now().Before(leaf.NotBefore) {
		return nil, errors.New("证书尚未生效")
	}
	return leaf, nil
}

func (s *Store) List() ([]Certificate, error) {
	result := []Certificate{}
	if s.panelIP != "" {
		result = append(result, fileCertificate(s.panelIP, s.certificatePath(s.panelIP, PanelIPSource), PanelIPSource))
	}
	dirs, err := os.ReadDir(s.root)
	if errors.Is(err, fs.ErrNotExist) {
		return result, nil
	}
	if err != nil {
		return nil, errors.New("无法读取节点证书")
	}
	for _, dir := range dirs {
		if name, ok := certificateName(dir.Name()); dir.IsDir() && ok && name == dir.Name() {
			result = append(result, s.status(dir.Name()))
		}
	}
	return result, nil
}

// Start queues an ACME order. Successful orders save credentials for renewal.
// The caller controls the service lifetime independently of the HTTP request.
func (s *Store) Start(ctx context.Context, req Request) error {
	if req.Source != "" {
		return errors.New("证书申请不接受现有证书来源")
	}
	name, valid := certificateName(req.Domain)
	req.Domain = name
	req.ZoneID = strings.ToLower(strings.TrimSpace(req.ZoneID))
	if !valid {
		return errors.New("请输入完整域名或公网 IP")
	}
	if req.Method == "" {
		req.Method = DNS01
	}
	if _, ip := common.PublicCertificateIP(req.Domain); ip && req.Method != HTTP01 {
		return errors.New("公网 IP 证书必须通过 80 端口验证")
	}
	switch req.Method {
	case HTTP01:
		if req.ZoneID != "" || req.Token != "" {
			return errors.New("80 端口验证只需填写域名或公网 IP")
		}
	case DNS01:
		if !zoneID.MatchString(req.ZoneID) || !dnsToken.MatchString(req.Token) {
			return errors.New("请输入有效的 Cloudflare 区域 ID 和 DNS API 令牌")
		}
	default:
		return errors.New("不支持该验证方式")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.jobs[req.Domain] == "issuing" {
		return errors.New("该域名正在申请证书")
	}
	if err := os.MkdirAll(s.path(req.Domain, ""), 0700); err != nil {
		return errors.New("无法创建证书目录")
	}
	s.launch(ctx, req.Domain, credentials{ZoneID: req.ZoneID, Token: req.Token, Method: req.Method}, true)
	return nil
}

// launch is called with the store lock held.
func (s *Store) launch(ctx context.Context, domain string, dns credentials, saveCredentials bool) {
	s.jobs[domain] = "issuing"
	go func() {
		orderCtx, cancel := context.WithTimeout(ctx, 4*time.Minute)
		defer cancel()
		err := s.issue(orderCtx, domain, dns)
		if err == nil && saveCredentials {
			config := dns.ZoneID + "\n" + dns.Token
			if dns.Method == HTTP01 {
				config = HTTP01 + "\n"
			}
			if writeErr := writePrivate(s.path(domain, "dns"), []byte(config)); writeErr != nil {
				err = errors.New("无法保存自动续签的验证设置")
			}
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if err == nil {
			delete(s.jobs, domain)
		} else {
			s.jobs[domain] = err.Error()
		}
	}()
}

func (s *Store) credentials(domain string) (credentials, bool) {
	raw, err := os.ReadFile(s.path(domain, "dns"))
	if err != nil {
		return credentials{}, false
	}
	if string(raw) == HTTP01+"\n" {
		return credentials{Method: HTTP01}, true
	}
	zone, token, ok := strings.Cut(string(raw), "\n")
	if !ok || !zoneID.MatchString(zone) || !dnsToken.MatchString(token) {
		return credentials{}, false
	}
	return credentials{ZoneID: zone, Token: token, Method: DNS01}, true
}

type Renewal struct {
	State string `json:"state"`
}

// CheckRenewal uses the saved verification method and starts at most one order.
func (s *Store) CheckRenewal(ctx context.Context, domain string) (Renewal, error) {
	domain, valid := certificateName(domain)
	if !valid {
		return Renewal{}, errors.New("请输入完整域名或公网 IP")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.jobs[domain] == "issuing" {
		return Renewal{State: "issuing"}, nil
	}
	method, ok := s.credentials(domain)
	if !ok {
		return Renewal{}, errors.New("证书尚未保存续签设置，请先重新申请")
	}
	if time.Until(s.fileStatus(domain).ExpiresAt) > renewalWindow(domain) {
		return Renewal{State: "not_due"}, nil
	}
	if err := ctx.Err(); err != nil {
		return Renewal{}, err
	}
	s.launch(ctx, domain, method, false)
	return Renewal{State: "issuing"}, nil
}

// Renew is run periodically, including after a process restart.
func (s *Store) Renew(ctx context.Context) {
	list, err := s.List()
	if err != nil {
		return
	}
	for _, cert := range list {
		if ctx.Err() != nil {
			return
		}
		if cert.Method != "" && time.Until(cert.ExpiresAt) <= renewalWindow(cert.Domain) {
			_, _ = s.CheckRenewal(ctx, cert.Domain)
		}
	}
}

func writePrivate(path string, content []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".pending-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	if _, err := tmp.Write(content); err != nil {
		return err
	}
	if err := tmp.Sync(); err != nil {
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

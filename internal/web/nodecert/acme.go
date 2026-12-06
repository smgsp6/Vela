package nodecert

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"slices"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/util/common"
	"golang.org/x/crypto/acme"
)

const directory = "https://acme-v02.api.letsencrypt.org/directory"
const cloudflareAPI = "https://api.cloudflare.com/client/v4"

var lookupTXT = net.DefaultResolver.LookupTXT

var httpClient = &http.Client{
	Timeout:       20 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func (s *Store) accountKey() (*ecdsa.PrivateKey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	path := s.path("", "account.key")
	raw, err := os.ReadFile(path)
	if err == nil {
		return x509.ParseECPrivateKey(raw)
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	raw, err = x509.MarshalECPrivateKey(key)
	if err != nil {
		return nil, err
	}
	return key, writePrivate(path, raw)
}

func (s *Store) issue(ctx context.Context, domain string, dns credentials) error {
	if err := ctx.Err(); err != nil {
		return errors.New("证书申请已中止")
	}
	key, err := s.accountKey()
	if err != nil {
		return errors.New("无法读取 ACME 账号密钥")
	}
	client := &acme.Client{Key: key, DirectoryURL: directory, HTTPClient: httpClient}
	if _, err = client.Register(ctx, &acme.Account{}, acme.AcceptTOS); err != nil && !errors.Is(err, acme.ErrAccountAlreadyExists) {
		return errors.New("无法连接 Let's Encrypt 或注册 ACME 账号")
	}

	identifiers := acme.DomainIDs(domain)
	var options []acme.OrderOption
	if _, ip := common.PublicCertificateIP(domain); ip {
		identifiers = acme.IPIDs(domain)
		options = append(options, acme.WithOrderIssuanceProfile("shortlived"))
	}
	order, err := client.AuthorizeOrder(ctx, identifiers, options...)
	if err != nil {
		return errors.New("Let's Encrypt 未接受证书申请")
	}
	for _, authURL := range order.AuthzURLs {
		if err := s.authorize(ctx, client, authURL, domain, identifiers[0].Type, dns); err != nil {
			return err
		}
	}
	if _, err := client.WaitOrder(ctx, order.URI); err != nil {
		return errors.New("Let's Encrypt 未完成证书验证")
	}
	return s.finish(ctx, client, order.FinalizeURL, domain)
}

func (s *Store) authorize(ctx context.Context, client *acme.Client, authURL, domain, identifierType string, dns credentials) error {
	auth, err := client.GetAuthorization(ctx, authURL)
	if err != nil || auth.Identifier.Type != identifierType {
		return errors.New("无法读取证书验证信息")
	}
	name := auth.Identifier.Value
	if identifierType == "ip" {
		address, ok := common.PublicCertificateIP(name)
		if !ok {
			return errors.New("无法读取证书验证信息")
		}
		name = address.String()
	}
	if name != domain {
		return errors.New("无法读取证书验证信息")
	}
	if auth.Status == acme.StatusValid {
		return nil
	}
	if dns.Method == HTTP01 {
		for _, challenge := range auth.Challenges {
			if challenge.Type == HTTP01 {
				return s.authorizeHTTP(ctx, client, authURL, domain, challenge)
			}
		}
		return errors.New("Let's Encrypt 未提供 80 端口验证")
	}
	for _, challenge := range auth.Challenges {
		if challenge.Type == "dns-01" {
			return applyChallenge(ctx, client, authURL, domain, dns, challenge)
		}
	}
	return errors.New("此申请缺少 DNS 验证")
}

func applyChallenge(ctx context.Context, client *acme.Client, authURL, domain string, dns credentials, challenge *acme.Challenge) error {
	content, err := client.DNS01ChallengeRecord(challenge.Token)
	if err != nil {
		return errors.New("无法生成 DNS 验证记录")
	}
	name := "_acme-challenge." + domain
	record, err := dns.record(ctx, http.MethodPost, "", map[string]any{
		"type": "TXT", "name": name, "content": content, "ttl": 60,
	})
	if err != nil {
		return errors.New("无法添加 TXT 记录，请检查区域 ID 和 DNS 编辑权限")
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		_, _ = dns.record(cleanup, http.MethodDelete, "/"+record, nil)
	}()
	published, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	for {
		values, _ := lookupTXT(published, name)
		if slices.Contains(values, content) {
			break
		}
		select {
		case <-published.Done():
			return errors.New("TXT 记录未传播，请检查域名的 DNS 委派")
		case <-time.After(4 * time.Second):
		}
	}
	if _, err := client.Accept(ctx, challenge); err != nil {
		return errors.New("Let's Encrypt 未接受 DNS 验证请求")
	}
	if _, err := client.WaitAuthorization(ctx, authURL); err != nil {
		return errors.New("Let's Encrypt 域名验证失败")
	}
	return nil
}

func (dns credentials) record(ctx context.Context, method, suffix string, data any) (string, error) {
	var body io.Reader
	if data != nil {
		raw, err := json.Marshal(data)
		if err != nil {
			return "", err
		}
		body = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, cloudflareAPI+"/zones/"+dns.ZoneID+"/dns_records"+suffix, body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+dns.Token)
	req.Header.Set("Content-Type", "application/json")
	res, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var result struct {
		Success bool
		Result  struct{ ID string }
	}
	if res.StatusCode/100 != 2 ||
		json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&result) != nil ||
		!result.Success || !zoneID.MatchString(result.Result.ID) {
		return "", errors.New("Cloudflare 未接受 DNS 更新")
	}
	return result.Result.ID, nil
}

func (s *Store) domainKey(domain string) (*ecdsa.PrivateKey, error) {
	path := s.path(domain, "tls.pem")
	if pair, err := tls.LoadX509KeyPair(path, path); err == nil {
		if key, ok := pair.PrivateKey.(*ecdsa.PrivateKey); ok {
			// Xray reads the certificate and key in two operations. Keep the key
			// stable so a read racing an atomic renewal sees a matching pair.
			return key, nil
		}
	}
	return ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
}

func (s *Store) finish(ctx context.Context, client *acme.Client, finalizeURL, domain string) error {
	key, err := s.domainKey(domain)
	if err != nil {
		return errors.New("无法生成证书私钥")
	}
	template := &x509.CertificateRequest{DNSNames: []string{domain}}
	if ip, ok := common.PublicCertificateIP(domain); ok {
		template.DNSNames = nil
		template.IPAddresses = []net.IP{net.IP(ip.AsSlice())}
	}
	csr, err := x509.CreateCertificateRequest(rand.Reader, template, key)
	if err != nil {
		return errors.New("无法生成证书签名申请")
	}
	chain, _, err := client.CreateOrderCert(ctx, finalizeURL, csr, true)
	if err != nil {
		return errors.New("Let's Encrypt 未签发证书")
	}
	keyDER, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return errors.New("无法编码证书私钥")
	}
	var bundle []byte
	for _, der := range chain {
		bundle = append(bundle, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})...)
	}
	bundle = append(bundle, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: keyDER})...)
	pair, err := tls.X509KeyPair(bundle, bundle)
	if err != nil {
		return errors.New("收到的证书与私钥不匹配")
	}
	leaf, err := verifiedLeaf(pair, domain)
	if err != nil || time.Until(leaf.NotAfter) <= renewalWindow(domain) {
		return errors.New("收到的证书未通过校验")
	}
	if ctx.Err() != nil {
		return errors.New("证书申请已中止")
	}
	if err := writePrivate(s.path(domain, "tls.pem"), bundle); err != nil {
		return errors.New("无法安装签发的证书")
	}
	return nil
}

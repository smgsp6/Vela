package nodecert

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/json"
	"errors"
	"net"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
)

type LoadedInbound struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	State string `json:"state"`
}

type CertificateInbound struct {
	ID      int    `json:"id"`
	Name    string `json:"name"`
	Enabled bool   `json:"enabled"`
}

// Inventory includes saved associations without probing or exposing inbound credentials.
func (s *Store) Inventory(ctx context.Context) ([]Certificate, error) {
	list, err := s.List()
	if err != nil || len(list) == 0 {
		return list, err
	}
	var inbounds []model.Inbound
	if err := database.GetDB().WithContext(ctx).Select("id", "remark", "enable", "protocol", "settings", "stream_settings").
		Where("node_id IS NULL").Order("id").Find(&inbounds).Error; err != nil {
		return nil, errors.New("无法读取本机入站证书关联")
	}
	paths := make(map[string]int, len(list))
	for index, cert := range list {
		paths[s.certificatePath(cert.Domain, cert.Source)] = index
	}
	for _, inbound := range inbounds {
		seen := map[int]bool{}
		for _, file := range inboundCertificateFiles(inbound) {
			index, exists := paths[file.CertificateFile]
			if exists && !seen[index] && file.CertificateFile == file.KeyFile && file.Usage != "verify" {
				list[index].Inbounds = append(list[index].Inbounds, CertificateInbound{
					ID: inbound.Id, Name: inbound.Remark, Enabled: inbound.Enable,
				})
				seen[index] = true
			}
		}
	}
	return list, nil
}

// CheckLoaded compares the managed certificate with the certificate presented by
// an enabled TCP inbound. Probes stay on the local machine and send no app data.
func (s *Store) CheckLoaded(ctx context.Context, domain string, sources ...string) ([]LoadedInbound, error) {
	domain, valid := certificateName(domain)
	if !valid {
		return nil, errors.New("请输入完整域名或公网 IP")
	}
	source := ""
	if len(sources) > 0 {
		source = sources[0]
	}
	path := s.certificatePath(domain, source)
	if path == "" {
		return nil, errors.New("证书来源在本机不可用")
	}
	pair, err := tls.LoadX509KeyPair(path, path)
	if err != nil {
		return nil, errors.New("无法读取证书文件")
	}
	leaf, err := verifiedLeaf(pair, domain)
	if err != nil || !time.Now().Before(leaf.NotAfter) {
		return nil, errors.New("证书尚未生效或已过期")
	}
	var inboundRows []model.Inbound
	if err := database.GetDB().WithContext(ctx).Select("id", "remark", "listen", "port", "protocol", "settings", "stream_settings").
		Where("enable = ? AND node_id IS NULL", true).Order("id").Find(&inboundRows).Error; err != nil {
		return nil, errors.New("无法读取已启用的本机入站")
	}
	expected := sha256.Sum256(leaf.Raw)
	result := []LoadedInbound{}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	for _, inbound := range inboundRows {
		match, oneTime := usesFile(inboundCertificateFiles(inbound), path)
		if !match {
			continue
		}
		check := LoadedInbound{ID: inbound.Id, Name: inbound.Remark, State: "unavailable"}
		if address := localTLSEndpoint(inbound); address != "" {
			state := probeLeaf(ctx, address, domain, expected)
			if state == "pending" && oneTime {
				state = "restart_required"
			}
			check.State = state
		}
		result = append(result, check)
	}
	return result, nil
}

type configuredCertificate struct {
	CertificateFile string `json:"certificateFile"`
	KeyFile         string `json:"keyFile"`
	Usage           string `json:"usage"`
	OneTimeLoading  bool   `json:"oneTimeLoading"`
}

func certificateFiles(raw string) []configuredCertificate {
	var stream struct {
		Security string `json:"security"`
		TLS      struct {
			Certificates []configuredCertificate `json:"certificates"`
		} `json:"tlsSettings"`
	}
	if json.Unmarshal([]byte(raw), &stream) != nil || stream.Security != "tls" {
		return nil
	}
	return stream.TLS.Certificates
}

func inboundCertificateFiles(inbound model.Inbound) []configuredCertificate {
	if inbound.Protocol == model.TUIC {
		var conf struct {
			Server struct {
				Certificate string `json:"certificate"`
				Key         string `json:"private_key"`
			} `json:"server"`
		}
		if json.Unmarshal([]byte(inbound.Settings), &conf) != nil {
			return nil
		}
		return []configuredCertificate{{CertificateFile: conf.Server.Certificate, KeyFile: conf.Server.Key}}
	}
	return certificateFiles(inbound.StreamSettings)
}

func usesFile(files []configuredCertificate, path string) (match, oneTime bool) {
	for _, cert := range files {
		if cert.CertificateFile == path && cert.KeyFile == path && cert.Usage != "verify" {
			return true, cert.OneTimeLoading
		}
	}
	return false, false
}

func localTLSEndpoint(inbound model.Inbound) string {
	if inbound.Port < 1 || inbound.Port > 65535 {
		return ""
	}
	switch string(inbound.Protocol) {
	case "hysteria", "tuic", "masque", "wireguard", "amneziawg", "tun":
		return ""
	}
	var stream struct {
		Network string `json:"network"`
	}
	if json.Unmarshal([]byte(inbound.StreamSettings), &stream) != nil {
		return ""
	}
	switch stream.Network {
	case "", "tcp", "raw", "ws", "grpc", "http", "h2", "httpupgrade", "xhttp", "splithttp":
	default:
		return ""
	}
	host := inbound.Listen
	switch host {
	case "", "0.0.0.0":
		host = "127.0.0.1"
	case "::", "[::]":
		host = "::1"
	default:
		host = strings.Trim(host, "[]")
		if !net.ParseIP(host).IsLoopback() {
			return ""
		}
	}
	return net.JoinHostPort(host, strconv.Itoa(inbound.Port))
}

func probeLeaf(ctx context.Context, address, domain string, expected [32]byte) string {
	dialer := tls.Dialer{
		NetDialer: &net.Dialer{Timeout: 1200 * time.Millisecond},
		Config: &tls.Config{
			ServerName: domain, MinVersion: tls.VersionTLS12,
			NextProtos: []string{"h2", "http/1.1"},
			// This fixed loopback diagnostic compares the actual leaf above
			// with the managed file. An older leaf is an expected result.
			InsecureSkipVerify: true,
		},
	}
	conn, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return "unavailable"
	}
	defer conn.Close()
	peers := conn.(*tls.Conn).ConnectionState().PeerCertificates
	if len(peers) > 0 && sha256.Sum256(peers[0].Raw) == expected {
		return "loaded"
	}
	return "pending"
}

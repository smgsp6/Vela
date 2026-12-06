package nodecert

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

type fixtureTransport func(*http.Request) (*http.Response, error)

func (f fixtureTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestDNSOrderCreatesAndRemovesOneRecordAndInstallsMatchingPair(t *testing.T) {
	const ca = "https://acme-v02.api.letsencrypt.org"
	const domain = "node.example.test"
	const name = "_acme-challenge." + domain
	const cfToken = "fictional_dns_token_for_order"
	const recordID = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	const regionID = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	cfPath := "/client/v4/zones/" + regionID + "/dns_records"
	var published string
	var accepted, cleaned bool
	var cert []byte
	beforeHTTP, beforeDNS := httpClient, lookupTXT
	t.Cleanup(func() { httpClient, lookupTXT = beforeHTTP, beforeDNS })
	lookupTXT = func(_ context.Context, label string) ([]string, error) {
		if label != name || published == "" {
			return nil, fmt.Errorf("unexpected fixture DNS lookup")
		}
		return []string{published}, nil
	}
	httpClient = &http.Client{Transport: fixtureTransport(func(req *http.Request) (*http.Response, error) {
		reply := func(status int, data string) (*http.Response, error) {
			resp := &http.Response{
				StatusCode: status,
				Header:     http.Header{},
				Body:       io.NopCloser(strings.NewReader(data)),
			}
			resp.Header.Set("Replay-Nonce", "fixture-nonce")
			return resp, nil
		}
		switch req.URL.Host + req.URL.Path {
		case "api.cloudflare.com" + cfPath:
			var body struct{ Type, Name, Content string }
			if req.Method != http.MethodPost || req.Header.Get("Authorization") != "Bearer "+cfToken ||
				json.NewDecoder(req.Body).Decode(&body) != nil || body.Name != name || body.Type != "TXT" {
				return nil, fmt.Errorf("wrong DNS challenge request")
			}
			published = body.Content
			return reply(200, `{"success":true,"result":{"id":"`+recordID+`"}}`)
		case "api.cloudflare.com" + cfPath + "/" + recordID:
			cleaned = req.Method == http.MethodDelete && req.Header.Get("Authorization") == "Bearer "+cfToken
			return reply(200, `{"success":true,"result":{"id":"`+recordID+`"}}`)
		case "acme-v02.api.letsencrypt.org/directory":
			return reply(200, `{"newNonce":"`+ca+`/nonce","newAccount":"`+ca+`/account","newOrder":"`+ca+`/new-order"}`)
		case "acme-v02.api.letsencrypt.org/nonce":
			return reply(200, "")
		case "acme-v02.api.letsencrypt.org/account":
			resp, _ := reply(201, `{"status":"valid"}`)
			resp.Header.Set("Location", ca+"/account/1")
			return resp, nil
		case "acme-v02.api.letsencrypt.org/new-order":
			resp, _ := reply(201, `{"status":"pending","authorizations":["`+ca+`/auth"],"finalize":"`+ca+`/finalize"}`)
			resp.Header.Set("Location", ca+"/order")
			return resp, nil
		case "acme-v02.api.letsencrypt.org/auth":
			status := "pending"
			if accepted {
				status = "valid"
			}
			return reply(200, `{"identifier":{"type":"dns","value":"`+domain+`"},"status":"`+status+`","challenges":[{"type":"dns-01","url":"`+ca+`/challenge","token":"fixture-token"}]}`)
		case "acme-v02.api.letsencrypt.org/challenge":
			accepted = published != ""
			return reply(200, `{"status":"processing"}`)
		case "acme-v02.api.letsencrypt.org/order":
			return reply(200, `{"status":"ready","finalize":"`+ca+`/finalize"}`)
		case "acme-v02.api.letsencrypt.org/finalize":
			var envelope struct{ Payload string }
			if err := json.NewDecoder(req.Body).Decode(&envelope); err != nil {
				return nil, err
			}
			raw, err := base64.RawURLEncoding.DecodeString(envelope.Payload)
			if err != nil {
				return nil, err
			}
			var body struct{ CSR string }
			if err := json.Unmarshal(raw, &body); err != nil {
				return nil, err
			}
			csr, err := base64.RawURLEncoding.DecodeString(body.CSR)
			if err != nil {
				return nil, err
			}
			cert, err = createFixtureCertificate(csr, domain)
			if err != nil {
				return nil, err
			}
			return reply(200, `{"status":"valid","certificate":"`+ca+`/certificate"}`)
		case "acme-v02.api.letsencrypt.org/certificate":
			return reply(200, string(cert))
		default:
			return nil, fmt.Errorf("unexpected request to mock transport")
		}
	})}

	store := New(t.TempDir())
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := store.Start(ctx, Request{Domain: domain, ZoneID: regionID, Token: cfToken}); err != nil {
		t.Fatal(err)
	}
	status := store.status(domain)
	for ctx.Err() == nil && status.State == "issuing" {
		time.Sleep(time.Millisecond)
		status = store.status(domain)
	}
	if status.State != "ready" {
		t.Fatalf("certificate was not ready: %s", status.State)
	}
	if published == "" || !accepted || !cleaned {
		t.Fatal("expected the exact challenge record to be published and cleaned up")
	}
	bundle, err := os.ReadFile(status.Path)
	if err != nil || !bytes.Contains(bundle, cert) || !bytes.Contains(bundle, []byte("EC PRIVATE KEY")) {
		t.Fatalf("matching entry was not installed: %v", err)
	}
	dnsPath := store.path(domain, "dns")
	info, err := os.Stat(dnsPath)
	if err != nil || info.Mode().Perm() != 0600 {
		t.Fatalf("renewal credential is missing or readable by others: %v", err)
	}

}

func TestIPOrderUsesShortProfileAndIPSAN(t *testing.T) {
	const ca = "https://acme-v02.api.letsencrypt.org"
	const identifier = "8.8.4.4" // Public-address syntax fixture. All requests are intercepted.
	before := httpClient
	t.Cleanup(func() { httpClient = before })
	var cert []byte
	httpClient = &http.Client{Transport: fixtureTransport(func(req *http.Request) (*http.Response, error) {
		if req.URL.Scheme != "https" || req.URL.Host != "acme-v02.api.letsencrypt.org" {
			return nil, fmt.Errorf("unexpected fixture request")
		}
		reply := func(status int, body string) *http.Response {
			result := &http.Response{StatusCode: status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(body))}
			result.Header.Set("Replay-Nonce", "fixture-nonce")
			return result
		}
		switch req.URL.Path {
		case "/directory":
			return reply(200, `{"newNonce":"`+ca+`/nonce","newAccount":"`+ca+`/account","newOrder":"`+ca+`/new-order","meta":{"profiles":{"shortlived":"Short"}}}`), nil
		case "/nonce":
			return reply(200, ""), nil
		case "/account":
			response := reply(201, `{"status":"valid"}`)
			response.Header.Set("Location", ca+"/account/1")
			return response, nil
		case "/new-order":
			var order struct {
				Profile     string
				Identifiers []struct{ Type, Value string }
			}
			if err := decodeFixtureJWS(req, &order); err != nil {
				return nil, err
			}
			if order.Profile != "shortlived" || len(order.Identifiers) != 1 ||
				order.Identifiers[0].Type != "ip" || order.Identifiers[0].Value != identifier {
				return nil, fmt.Errorf("wrong IP order")
			}
			response := reply(201, `{"status":"pending","authorizations":["`+ca+`/auth"],"finalize":"`+ca+`/finalize"}`)
			response.Header.Set("Location", ca+"/order")
			return response, nil
		case "/auth":
			return reply(200, `{"status":"valid","identifier":{"type":"ip","value":"`+identifier+`"}}`), nil
		case "/order":
			return reply(200, `{"status":"ready","finalize":"`+ca+`/finalize"}`), nil
		case "/finalize":
			var body struct{ CSR string }
			if err := decodeFixtureJWS(req, &body); err != nil {
				return nil, err
			}
			csr, err := base64.RawURLEncoding.DecodeString(body.CSR)
			if err != nil {
				return nil, err
			}
			cert, err = createFixtureCertificate(csr, identifier)
			if err != nil {
				return nil, err
			}
			return reply(200, `{"status":"valid","certificate":"`+ca+`/certificate"}`), nil
		case "/certificate":
			return reply(200, string(cert)), nil
		default:
			return nil, fmt.Errorf("unexpected fixture path")
		}
	})}
	store := New(t.TempDir())
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := store.Start(ctx, Request{Domain: identifier, Method: HTTP01}); err != nil {
		t.Fatal(err)
	}
	status := store.status(identifier)
	for ctx.Err() == nil && status.State == "issuing" {
		time.Sleep(time.Millisecond)
		status = store.status(identifier)
	}
	if !status.IP || status.State != "ready" || status.Method != HTTP01 {
		t.Fatalf("IP certificate not installed: %+v", status)
	}
	renewed, err := store.CheckRenewal(ctx, identifier)
	if err != nil || renewed.State != "not_due" {
		t.Fatalf("new short-lived IP certificate should not renew yet: %+v %v", renewed, err)
	}
	for _, value := range []string{"127.0.0.1", "192.168.1.2", "203.0.113.5", "::1", "2001:db8::1"} {
		if err := store.Start(ctx, Request{Domain: value, Method: HTTP01}); err == nil {
			t.Errorf("accepted non-public address %s", value)
		}
	}
	if err := store.Start(ctx, Request{Domain: identifier, Method: DNS01}); err == nil {
		t.Fatal("accepted DNS verification for an IP certificate")
	}
}

func decodeFixtureJWS(req *http.Request, value any) error {
	var envelope struct{ Payload string }
	if err := json.NewDecoder(req.Body).Decode(&envelope); err != nil {
		return err
	}
	raw, err := base64.RawURLEncoding.DecodeString(envelope.Payload)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, value)
}

func createFixtureCertificate(csr []byte, domain string) ([]byte, error) {
	req, err := x509.ParseCertificateRequest(csr)
	if err != nil {
		return nil, err
	}
	validity := 90 * 24 * time.Hour
	if ip := net.ParseIP(domain); ip != nil {
		if len(req.DNSNames) != 0 || len(req.IPAddresses) != 1 || !req.IPAddresses[0].Equal(ip) {
			return nil, fmt.Errorf("wrong certificate IP SAN")
		}
		validity = 160 * time.Hour
	} else if len(req.DNSNames) != 1 || req.DNSNames[0] != domain {
		return nil, fmt.Errorf("wrong certificate hostname")
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), DNSNames: req.DNSNames, IPAddresses: req.IPAddresses,
		NotBefore: time.Now().Add(-time.Minute), NotAfter: time.Now().Add(validity),
	}
	ca := &x509.Certificate{SerialNumber: big.NewInt(2), IsCA: true}
	der, err := x509.CreateCertificate(rand.Reader, template, ca, req.PublicKey, key)
	if err != nil {
		return nil, err
	}
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), nil
}

package nodecert

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCertificateBundleRemainsReadableAtStablePath(t *testing.T) {
	root := t.TempDir()
	store := New(root)
	const domain = "node.example.test"
	dir := filepath.Join(root, domain)
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "tls.pem")
	write := func(serial int64) {
		t.Helper()
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		template := &x509.Certificate{
			SerialNumber: big.NewInt(serial), DNSNames: []string{domain},
			NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(60 * 24 * time.Hour),
		}
		der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
		if err != nil {
			t.Fatal(err)
		}
		priv, err := x509.MarshalECPrivateKey(key)
		if err != nil {
			t.Fatal(err)
		}
		bundle := append(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}),
			pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: priv})...)
		if err := writePrivate(path, bundle); err != nil {
			t.Fatal(err)
		}
	}
	for _, serial := range []int64{1, 2} {
		write(serial)
		list, err := store.List()
		if err != nil || len(list) != 1 || list[0].Path != path || list[0].State != "ready" {
			t.Fatalf("list = %+v, err = %v", list, err)
		}
		pair, err := tls.LoadX509KeyPair(path, path)
		if err != nil {
			t.Fatal(err)
		}
		leaf, err := verifiedLeaf(pair, domain)
		if err != nil || leaf.SerialNumber.Int64() != serial {
			t.Fatalf("expected replacement certificate serial %d: %v", serial, err)
		}
		fi, err := os.Stat(path)
		if err != nil || fi.Mode().Perm() != 0600 {
			t.Fatalf("certificate bundle should be private: %v", err)
		}
	}
	if err := writePrivate(store.path(domain, "dns"), []byte(HTTP01+"\n")); err != nil {
		t.Fatal(err)
	}
	state, err := store.CheckRenewal(t.Context(), domain)
	if err != nil || state.State != "not_due" {
		t.Fatalf("fresh certificate renewal = %+v, %v", state, err)
	}

}

func TestCertificateInputsAndWriteOnlyCredentials(t *testing.T) {
	for _, invalid := range []string{"*.example.test", "../etc", "example.test:443", "127.0.0.1", "a..example.test"} {
		if validDomain(invalid) {
			t.Errorf("accepted invalid domain %q", invalid)
		}
	}
	store := New(t.TempDir())
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	const token = "fictional_dns_token_for_test"
	const domain = "example.test"
	if err := store.Start(ctx, Request{Domain: domain, ZoneID: strings.Repeat("a", 32), Token: token}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for store.status(domain).State == "issuing" {
			time.Sleep(time.Millisecond)
		}
	})
	list, err := store.List()
	if err != nil || len(list) != 1 {
		t.Fatalf("list = %+v, err = %v", list, err)
	}
	body, err := json.Marshal(list)
	if err != nil || strings.Contains(string(body), token) {
		t.Fatal("credential appeared in certificate response")
	}
	if _, err := os.Stat(store.path(domain, "dns")); !os.IsNotExist(err) {
		t.Fatalf("a cancelled order should not save its DNS token: %v", err)
	}
}

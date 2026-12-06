package nodecert

import (
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHTTP01ServesOnlyTheRequestedDomainAndToken(t *testing.T) {
	const domain = "inbound.example.test"
	const path = "/.well-known/acme-challenge/fixture"
	handler := challengeHandler(domain, path, "fixture-response")
	for _, tc := range []struct {
		method, host, target string
		want                 int
	}{
		{http.MethodGet, domain, path, http.StatusOK},
		{http.MethodGet, domain + ":80", path, http.StatusOK},
		{http.MethodGet, "other.example.test", path, http.StatusNotFound},
		{http.MethodGet, domain, "/panel", http.StatusNotFound},
		{http.MethodPost, domain, path, http.StatusNotFound},
	} {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(tc.method, "http://"+tc.host+tc.target, nil))
		if w.Code != tc.want || (w.Code == http.StatusOK && w.Body.String() != "fixture-response") {
			t.Fatalf("unexpected response for %s %s%s: %d %q", tc.method, tc.host, tc.target, w.Code, w.Body.String())
		}
	}
}

func TestCertificateLiveProbeComparesLeaf(t *testing.T) {
	server := httptest.NewTLSServer(http.NotFoundHandler())
	defer server.Close()
	want := sha256.Sum256(server.Certificate().Raw)
	address := server.Listener.Addr().String()
	if got := probeLeaf(t.Context(), address, "inbound.example.test", want); got != "loaded" {
		t.Fatalf("certificate matches, got %s", got)
	}
	if got := probeLeaf(t.Context(), address, "inbound.example.test", [32]byte{}); got != "pending" {
		t.Fatalf("certificate differs, got %s", got)
	}
}

package controller

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestGetRemoteIpIgnoresForwardedHeadersFromUntrustedRemote(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Request.RemoteAddr = "203.0.113.10:12345"
	c.Request.Header.Set("X-Real-IP", "198.51.100.9")
	c.Request.Header.Set("X-Forwarded-For", "198.51.100.8")

	if got := getRemoteIp(c); got != "203.0.113.10" {
		t.Fatalf("remote IP = %q, want request remote address", got)
	}
}

func TestGetRemoteIpHonorsForwardedHeadersFromTrustedLoopbackProxy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Request.RemoteAddr = "127.0.0.1:12345"
	c.Request.Header.Set("X-Forwarded-For", "198.51.100.8, 127.0.0.1")

	if got := getRemoteIp(c); got != "198.51.100.8" {
		t.Fatalf("remote IP = %q, want forwarded client IP", got)
	}
}

// Caddy and HAProxy set X-Forwarded-For but pass the client's own X-Real-IP
// through, so a client could pick its login-limiter bucket per request.
func TestGetRemoteIpDistrustsRealIPThatContradictsForwardedFor(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Request.RemoteAddr = "127.0.0.1:12345"
	c.Request.Header.Set("X-Forwarded-For", "203.0.113.5")
	c.Request.Header.Set("X-Real-IP", "198.51.100.1")

	if got := getRemoteIp(c); got != "127.0.0.1" {
		t.Fatalf("remote IP = %q, want the proxy address when the forwarded headers disagree", got)
	}
}

// An appending proxy keeps whatever X-Forwarded-For the client sent in front of
// the address it saw, so only the hop next to the trusted proxies is real.
func TestGetRemoteIpReadsForwardedForFromTheProxyEnd(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Request.RemoteAddr = "127.0.0.1:12345"
	c.Request.Header.Set("X-Forwarded-For", "198.51.100.1, 203.0.113.5")

	if got := getRemoteIp(c); got != "203.0.113.5" {
		t.Fatalf("remote IP = %q, want the hop the trusted proxy appended", got)
	}
}

func TestLoginNoticeIPUsesTrustedClientAddress(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const loopback = "127.0.0.1:12345"
	for _, test := range []struct {
		name, peer, forwarded, real, cloudflare, trustTunnel, want string
	}{
		{name: "direct ignores claimed headers", peer: "203.0.113.10:12345", forwarded: "198.51.100.9", cloudflare: "198.51.100.8", trustTunnel: "1", want: "203.0.113.10"},
		{name: "local reverse proxy", peer: loopback, forwarded: "198.51.100.9, 203.0.113.10", want: "203.0.113.10"},
		{name: "local reverse proxy ignores Cloudflare claim", peer: loopback, forwarded: "203.0.113.10", cloudflare: "198.51.100.8", want: "203.0.113.10"},
		{name: "forwarding without IP", peer: loopback, cloudflare: "198.51.100.8"},
		{name: "contradictory headers behind ordinary proxy", peer: loopback, forwarded: "203.0.113.10", real: "198.51.100.9"},
		{name: "configured loopback Tunnel", peer: loopback, cloudflare: "2001:db8::30", trustTunnel: "1", want: "2001:db8::30"},
		{name: "configured Tunnel rejects multiple addresses", peer: loopback, cloudflare: "2001:db8::30, 198.51.100.8", trustTunnel: "1"},
		{name: "configured Tunnel rejects loopback visitor", peer: loopback, cloudflare: "127.0.0.1", trustTunnel: "1"},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("VELA_TRUST_CLOUDFLARE_TUNNEL", test.trustTunnel)
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/telegram-login", nil)
			c.Request.RemoteAddr = test.peer
			c.Request.Header.Set("X-Forwarded-For", test.forwarded)
			c.Request.Header.Set("X-Real-IP", test.real)
			c.Request.Header.Set("CF-Connecting-IP", test.cloudflare)
			if got := loginNoticeIP(c); got != test.want {
				t.Fatalf("login IP = %q, want %q", got, test.want)
			}
		})
	}
}

func TestResolveHostPrefersForwardedHostOverRealIP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Request.Host = "panel.example.com:2053"
	c.Request.RemoteAddr = "127.0.0.1:12345"
	c.Request.Header.Set("X-Forwarded-Host", "sub.example.net:443")
	c.Request.Header.Set("X-Real-IP", "198.51.100.7")

	if got := resolveHost(c); got != "sub.example.net" {
		t.Fatalf("resolveHost = %q, want X-Forwarded-Host", got)
	}
}

func TestResolveHostIgnoresRealIPFromTrustedProxy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	c.Request.Host = "panel.example.com:2053"
	c.Request.RemoteAddr = "127.0.0.1:12345"
	c.Request.Header.Set("X-Real-IP", "198.51.100.7")

	if got := resolveHost(c); got != "panel.example.com" {
		t.Fatalf("resolveHost = %q, want request host (not X-Real-IP)", got)
	}
}

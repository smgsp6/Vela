package controller

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/gin-contrib/sessions"
	"github.com/gin-contrib/sessions/cookie"
	"github.com/gin-gonic/gin"
)

func TestTelegramLoginRateLimit(t *testing.T) {
	t.Setenv("VELA_TRUST_CLOUDFLARE_TUNNEL", "1")
	router := gin.New()
	router.Use(sessions.Sessions("login-test", cookie.NewStore([]byte("synthetic-test-key"))))
	NewIndexController(router.Group("/vela"))
	request := func(peer, tunnelIP string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/vela/telegram-login", nil)
		req.RemoteAddr = peer
		req.Header.Set("CF-Connecting-IP", tunnelIP)
		req.Header.Set("X-Forwarded-For", tunnelIP)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	for i := range telegramLoginRequests {
		if got := request("127.0.0.1:4000", "2001:db8::"+strconv.Itoa(i+1)); got.Code != http.StatusForbidden {
			t.Fatalf("request %d: got %d, want CSRF rejection", i+1, got.Code)
		}
	}
	blocked := request("127.0.0.1:4001", "2001:db8::ffff")
	retry, err := strconv.Atoi(blocked.Header().Get("Retry-After"))
	if blocked.Code != http.StatusTooManyRequests || err != nil || retry < 1 || retry > 60 || blocked.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("rate limit response: %d %v", blocked.Code, blocked.Header())
	}
	if got := request("127.0.0.1:4001", "2001:db8:1::1"); got.Code != http.StatusForbidden {
		t.Fatalf("different source: got %d, want CSRF rejection", got.Code)
	}
	for i := range telegramLoginRequests + 1 {
		want := http.StatusForbidden
		if i == telegramLoginRequests {
			want = http.StatusTooManyRequests
		}
		if got := request("192.0.2.1:4002", "198.51.100."+strconv.Itoa(i+1)); got.Code != want {
			t.Fatalf("direct request %d with spoofed headers: got %d, want %d", i+1, got.Code, want)
		}
	}
}

func TestTelegramLoginRateLimitExpiresWithoutExtendingOnDenial(t *testing.T) {
	limiter := telegramLoginLimiter{hits: make(map[netip.Addr][]time.Time)}
	ip := netip.MustParseAddr("192.0.2.1")
	now := time.Now()
	for range telegramLoginRequests {
		if retry := limiter.retryAfter(ip, now); retry != 0 {
			t.Fatalf("valid request blocked for %v", retry)
		}
	}
	if retry := limiter.retryAfter(ip, now.Add(59*time.Second)); retry != time.Second {
		t.Fatalf("retry at 59s = %v, want 1s", retry)
	}
	if retry := limiter.retryAfter(ip, now.Add(time.Minute)); retry != 0 {
		t.Fatalf("request at 60s blocked for %v", retry)
	}
}

func TestVerifyTelegramLaunch(t *testing.T) {
	const token = "12345:test-fixture"
	const raw = "auth_date=1760000000&query_id=preview&user=%7B%22id%22%3A4242%7D&hash=1210c66a234609ecd3be90c49cfe60822c4946f67bad226bd4304f190f6e76c8"
	issued := time.Unix(1760000000, 0)
	now := issued.Add(time.Second)
	id, _, expires, ok := verifyTelegramLaunch(raw, token, now)
	if !ok || id != 4242 || !expires.Equal(issued.Add(telegramLoginMaxAge)) {
		t.Fatalf("valid Telegram fixture rejected: id %d, expires %s", id, expires)
	}
	for _, tc := range []struct {
		name, raw, token string
		now              time.Time
	}{
		{"tampered user", strings.Replace(raw, "4242", "4243", 1), token, now},
		{"duplicate", raw + "&user=x", token, now},
		{"wrong bot", raw, "wrong", now},
		{"expired", raw, token, expires},
		{"future", raw, token, issued.Add(-time.Minute - time.Second)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, _, _, ok := verifyTelegramLaunch(tc.raw, tc.token, tc.now); ok {
				t.Fatal("invalid launch accepted")
			}
		})
	}
}

func TestPasswordLoginRoutesAreAbsent(t *testing.T) {
	t.Setenv("VELA_TELEGRAM_BOT_TOKEN", "")
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "")
	router := gin.New()
	NewIndexController(router.Group("/"))
	for _, path := range []string{"/login", "/getTwoFactorEnable"} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodPost, path, nil))
		if response.Code != http.StatusNotFound {
			t.Fatalf("%s status = %d, want 404", path, response.Code)
		}
	}
}

func TestTelegramOnlyServesLaunchPageEvenWhenAuthenticated(t *testing.T) {
	t.Setenv("VELA_TELEGRAM_BOT_TOKEN", "synthetic-test-token")
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "4242")
	router := newSPAFallbackTestEngineWithBasePath(t, "/")
	SetDistFS(fstest.MapFS{
		"dist/login.html": {Data: []byte("<html><head></head><body>launch</body></html>")},
	})
	router.GET("/", (&IndexController{}).index)
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Test-Login", "1")
	response := httptest.NewRecorder()
	router.ServeHTTP(response, req)
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), "<body>launch</body>") {
		t.Fatalf("existing session bypassed the launch page: status %d", response.Code)
	}
}

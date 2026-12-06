package controller

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/gin-contrib/sessions"
	"github.com/gin-contrib/sessions/cookie"
	"github.com/gin-gonic/gin"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/dbtest"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/util/crypto"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/web/session"
)

type inboundLinkScopeProbe struct {
	service.SubLinkProvider
}

func (inboundLinkScopeProbe) LinksForInbounds(_ string, inbounds []*model.Inbound) []string {
	names := make([]string, 0, len(inbounds))
	for _, inbound := range inbounds {
		names = append(names, inbound.Remark)
	}
	return names
}

func TestInboundLinksServerScopeAndAuth(t *testing.T) {
	engine, api := newAPIAuthTestEngine(t)
	service.RegisterSubLinkProvider(inboundLinkScopeProbe{})
	t.Cleanup(func() { service.RegisterSubLinkProvider(nil) })
	engine.GET("/panel/api/inbounds/allLinks", api.checkAPIAuth, api.enforceTokenScope, (&InboundController{}).getAllInboundLinks)

	user, err := api.userService.GetFirstUser()
	if err != nil {
		t.Fatal(err)
	}
	node, otherNode := 7, 8
	db := database.GetDB()
	for _, token := range []struct{ plaintext, scope string }{
		{"fixture-scope-admin", model.ApiScopeAdmin},
		{"fixture-scope-monitor", model.ApiScopeMonitor},
	} {
		if err := db.Create(&model.ApiToken{Name: token.scope, Token: crypto.HashTokenSHA256(token.plaintext), Enabled: true, Scope: token.scope}).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, inbound := range []model.Inbound{
		{Tag: "fixture-local", Remark: "local", UserId: user.Id},
		{Tag: "fixture-node", Remark: "selected", UserId: user.Id, NodeID: &node},
		{Tag: "fixture-other-node", Remark: "other", UserId: user.Id, NodeID: &otherNode},
		{Tag: "fixture-other-owner", Remark: "different owner", UserId: user.Id + 20, NodeID: &node},
	} {
		if err := db.Create(&inbound).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, test := range []struct {
		query, token string
		code         int
		links        []string
	}{
		{"", "fixture-scope-admin", http.StatusOK, []string{"local", "selected", "other"}},
		{"?server=7", "fixture-scope-admin", http.StatusOK, []string{"selected"}},
		{"?server=0", "fixture-scope-admin", http.StatusOK, []string{"local"}},
		{"?server=99", "fixture-scope-admin", http.StatusOK, nil},
		{"?server=", "fixture-scope-admin", http.StatusBadRequest, nil},
		{"?server=7&server=8", "fixture-scope-admin", http.StatusBadRequest, nil},
		{"?server=-1", "fixture-scope-admin", http.StatusBadRequest, nil},
		{"?server=7", "", http.StatusUnauthorized, nil},
		{"?server=7", "fixture-scope-monitor", http.StatusForbidden, nil},
	} {
		t.Run(test.query+"/"+test.token, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/panel/api/inbounds/allLinks"+test.query, nil)
			request.Header.Set("X-Requested-With", "XMLHttpRequest")
			if test.token != "" {
				request.Header.Set("Authorization", "Bearer "+test.token)
			}
			response := httptest.NewRecorder()
			engine.ServeHTTP(response, request)
			if response.Code != test.code {
				t.Fatalf("HTTP %d, expected %d: %s", response.Code, test.code, response.Body.String())
			}
			if test.code == http.StatusOK {
				var result struct {
					Success bool     `json:"success"`
					Links   []string `json:"obj"`
				}
				if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || !result.Success || !slices.Equal(result.Links, test.links) {
					t.Fatalf("expected links %v, got %s (%v)", test.links, response.Body.String(), err)
				}
			}
		})
	}
}

// newAPIAuthTestEngine builds a gin engine that mirrors the production auth
// wiring: the sessions middleware, then checkAPIAuth guarding a sentinel
// handler that reports whether c.Next() was reached and whether api_authed was
// set. The APIController is the zero value, exactly as NewAPIController leaves
// its service fields (they query the global DB), so this exercises the real
// auth path. A fresh temp DB is initialised per test.
func newAPIAuthTestEngine(t *testing.T) (*gin.Engine, *APIController) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	t.Setenv("VELA_TELEGRAM_BOT_TOKEN", "synthetic-api-test-token")
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "4242")
	dbDir := t.TempDir()
	t.Setenv("XUI_DB_FOLDER", dbDir)
	dbtest.InitDB(t, filepath.Join(dbDir, "x-ui.db"))
	engine := gin.New()
	store := cookie.NewStore([]byte("api-auth-test-secret"))
	engine.Use(sessions.Sessions("3x-ui", store))

	a := &APIController{}

	// Logs in as the first user so the session path can be exercised over a
	// cookie round-trip without reaching into checkAPIAuth's internals.
	engine.GET("/test-login", func(c *gin.Context) {
		u, err := a.userService.GetFirstUser()
		if err != nil {
			c.Status(http.StatusInternalServerError)
			return
		}
		now := time.Now()
		if ok, err := session.SetTelegramLoginUser(c, u, 4242, [32]byte{1}, now.Add(time.Minute), now); !ok || err != nil {
			c.Status(http.StatusInternalServerError)
			return
		}
		c.Status(http.StatusOK)
	})

	api := engine.Group("/panel/api")
	api.Use(a.checkAPIAuth)
	api.Use(a.enforceTokenScope)
	api.GET("/ping", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"api_authed": c.GetBool("api_authed")})
	})
	api.GET("/server/status", func(c *gin.Context) {
		scope, _ := c.Get("api_token_scope")
		c.JSON(http.StatusOK, gin.H{"api_authed": c.GetBool("api_authed"), "scope": scope})
	})
	api.POST("/server/updatePanel", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"reached": true})
	})
	api.POST("/clients/:email/detach", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"reached": true})
	})
	api.POST("/inbounds/:id/resetTraffic", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"reached": true})
	})
	api.POST("/clients/clientIpsByGuid", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"reached": true})
	})
	return engine, a
}

// TestCheckAPIAuth_BearerSuccess characterizes the bearer-token path: a valid
// token reaches the handler and sets api_authed (the contract the later
// client-cert branch must match).
func TestCheckAPIAuth_BearerSuccess(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)

	const plaintext = "characterization-token-value"
	if err := database.GetDB().Create(&model.ApiToken{
		Name:    "t1",
		Token:   crypto.HashTokenSHA256(plaintext),
		Enabled: true,
		Scope:   model.ApiScopeAdmin,
	}).Error; err != nil {
		t.Fatalf("seed token: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/panel/api/ping", nil)
	req.Header.Set("Authorization", "Bearer "+plaintext)
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", w.Code, w.Body.String())
	}
	if got := w.Body.String(); got != `{"api_authed":true}` {
		t.Fatalf("body = %s, want api_authed true", got)
	}
}

func TestPanelUpdateRequiresNodeAdminScope(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)

	cases := []struct {
		name     string
		scope    string
		wantCode int
		wantBody string
	}{
		{"node sync denied", model.ApiScopeNodeSync, http.StatusForbidden, `{"msg":"this API token is not permitted to access this endpoint","success":false}`},
		{"node admin allowed", model.ApiScopeNodeAdmin, http.StatusOK, `{"reached":true}`},
		{"monitor denied", model.ApiScopeMonitor, http.StatusForbidden, `{"msg":"this API token is not permitted to access this endpoint","success":false}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			plaintext := tc.name + "-token"
			if err := database.GetDB().Create(&model.ApiToken{
				Name:    tc.name,
				Token:   crypto.HashTokenSHA256(plaintext),
				Enabled: true,
				Scope:   tc.scope,
			}).Error; err != nil {
				t.Fatalf("seed token: %v", err)
			}

			req := httptest.NewRequest(http.MethodPost, "/panel/api/server/updatePanel", nil)
			req.Header.Set("Authorization", "Bearer "+plaintext)
			w := httptest.NewRecorder()
			engine.ServeHTTP(w, req)

			if w.Code != tc.wantCode || w.Body.String() != tc.wantBody {
				t.Fatalf("response = %d %s, want %d %s", w.Code, w.Body.String(), tc.wantCode, tc.wantBody)
			}
		})
	}
}

// TestCheckAPIAuth_AcceptsVerifiedClientCert ensures verified mTLS authenticates
// as node-sync rather than bypassing scope checks as admin.
func TestCheckAPIAuth_AcceptsVerifiedClientCert(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)

	req := httptest.NewRequest(http.MethodGet, "/panel/api/server/status", nil)
	req.TLS = &tls.ConnectionState{
		VerifiedChains: [][]*x509.Certificate{{&x509.Certificate{}}},
	}
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", w.Code, w.Body.String())
	}
	if got := w.Body.String(); got != `{"api_authed":true,"scope":"node-sync"}` {
		t.Fatalf("body = %s, want node-sync scope", got)
	}

	forbidden := httptest.NewRequest(http.MethodPost, "/panel/api/server/updatePanel", nil)
	forbidden.TLS = &tls.ConnectionState{
		VerifiedChains: [][]*x509.Certificate{{&x509.Certificate{}}},
	}
	w = httptest.NewRecorder()
	engine.ServeHTTP(w, forbidden)
	if w.Code != http.StatusForbidden {
		t.Fatalf("updatePanel status = %d, want 403; body=%s", w.Code, w.Body.String())
	}

	for _, legacyScope := range []string{model.ApiScopeAdmin, model.ApiScopeMonitor, model.ApiScopeNodeSync} {
		plaintext := "mtls-" + legacyScope + "-token"
		if err := database.GetDB().Create(&model.ApiToken{
			Name:    "mtls-" + legacyScope,
			Token:   crypto.HashTokenSHA256(plaintext),
			Enabled: true,
			Scope:   legacyScope,
		}).Error; err != nil {
			t.Fatalf("seed %s token: %v", legacyScope, err)
		}
		legacy := httptest.NewRequest(http.MethodGet, "/panel/api/server/status", nil)
		legacy.Header.Set("Authorization", "Bearer "+plaintext)
		legacy.TLS = &tls.ConnectionState{
			VerifiedChains: [][]*x509.Certificate{{&x509.Certificate{}}},
		}
		w = httptest.NewRecorder()
		engine.ServeHTTP(w, legacy)
		if w.Code != http.StatusOK || w.Body.String() != `{"api_authed":true,"scope":"node-sync"}` {
			t.Fatalf("mTLS %s response = %d %s, want preserved node-sync scope", legacyScope, w.Code, w.Body.String())
		}
	}

	const plaintext = "mtls-node-admin-token"
	if err := database.GetDB().Create(&model.ApiToken{
		Name:    "mtls-node-admin",
		Token:   crypto.HashTokenSHA256(plaintext),
		Enabled: true,
		Scope:   model.ApiScopeNodeAdmin,
	}).Error; err != nil {
		t.Fatalf("seed node-admin token: %v", err)
	}
	allowed := httptest.NewRequest(http.MethodPost, "/panel/api/server/updatePanel", nil)
	allowed.Header.Set("Authorization", "Bearer "+plaintext)
	allowed.TLS = &tls.ConnectionState{
		VerifiedChains: [][]*x509.Certificate{{&x509.Certificate{}}},
	}
	w = httptest.NewRecorder()
	engine.ServeHTTP(w, allowed)
	if w.Code != http.StatusOK || w.Body.String() != `{"reached":true}` {
		t.Fatalf("mTLS node-admin response = %d %s, want 200 update launch", w.Code, w.Body.String())
	}
}

func TestNodeSyncScopeUsesFullPathPatterns(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)
	cases := []struct {
		name   string
		method string
		path   string
		want   int
	}{
		{"detach email parameter", http.MethodPost, "/panel/api/clients/alice@example.com/detach", http.StatusOK},
		{"reset inbound id parameter", http.MethodPost, "/panel/api/inbounds/42/resetTraffic", http.StatusOK},
		{"client IP by guid endpoint", http.MethodPost, "/panel/api/clients/clientIpsByGuid", http.StatusOK},
		{"update panel forbidden", http.MethodPost, "/panel/api/server/updatePanel", http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, nil)
			req.TLS = &tls.ConnectionState{
				VerifiedChains: [][]*x509.Certificate{{&x509.Certificate{}}},
			}
			w := httptest.NewRecorder()
			engine.ServeHTTP(w, req)
			if w.Code != tc.want {
				t.Fatalf("status = %d, want %d; body=%s", w.Code, tc.want, w.Body.String())
			}
		})
	}
}

func TestClientLiveEndpointsHonorAPIScope(t *testing.T) {
	engine, api := newAPIAuthTestEngine(t)
	clients := &ClientController{}
	engine.POST("/panel/api/clients/onlinesByGuid", api.checkAPIAuth, api.enforceTokenScope, clients.onlinesByGuid)
	engine.GET("/panel/api/clients/liveNodes", api.checkAPIAuth, api.enforceTokenScope, clients.liveNodes)
	for _, tc := range []struct {
		method, path string
		nodeCert     bool
		status       int
	}{
		{http.MethodGet, "/panel/api/clients/liveNodes", false, http.StatusUnauthorized},
		{http.MethodPost, "/panel/api/clients/onlinesByGuid?live=1", false, http.StatusUnauthorized},
		{http.MethodGet, "/panel/api/clients/liveNodes", true, http.StatusForbidden},
		{http.MethodPost, "/panel/api/clients/onlinesByGuid?live=1", true, http.StatusOK},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Header.Set("X-Requested-With", "XMLHttpRequest")
		if tc.nodeCert {
			req.TLS = &tls.ConnectionState{VerifiedChains: [][]*x509.Certificate{{{}}}}
		}
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, req)
		if recorder.Code != tc.status {
			t.Errorf("%s %s returned %d, want %d", tc.method, tc.path, recorder.Code, tc.status)
		}
		if tc.status == http.StatusOK && recorder.Header().Get("Cache-Control") != "no-store" {
			t.Error("client live response is missing Cache-Control: no-store")
		}
	}
}

// TestCheckAPIAuth_EmptyVerifiedChainsFallsThrough asserts a TLS request with no
// verified client chain is NOT treated as authenticated (it falls through to the
// bearer/session paths) — so the cert branch can't accidentally authorize plain
// browser HTTPS.
func TestCheckAPIAuth_EmptyVerifiedChainsFallsThrough(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)

	req := httptest.NewRequest(http.MethodGet, "/panel/api/ping", nil)
	req.TLS = &tls.ConnectionState{} // handshake done, but no client cert verified
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 (unauthenticated, no verified chain)", w.Code)
	}
}

// TestCheckAPIAuth_RejectsUnauthenticated characterizes the reject paths:
// no credential → 404 (masking); XHR or a presented (but invalid) Bearer → 401
// so script authors can tell auth failure from a wrong base path.
func TestCheckAPIAuth_RejectsUnauthenticated(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)

	cases := []struct {
		name   string
		xhr    bool
		bearer string // empty = omit Authorization header
		want   int
	}{
		{"xhr gets 401", true, "", http.StatusUnauthorized},
		{"non-xhr gets 404", false, "", http.StatusNotFound},
		{"invalid bearer gets 401", false, "definitely-not-a-token", http.StatusUnauthorized},
		{"invalid bearer xhr gets 401", true, "definitely-not-a-token", http.StatusUnauthorized},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/panel/api/ping", nil)
			if c.xhr {
				req.Header.Set("X-Requested-With", "XMLHttpRequest")
			}
			if c.bearer != "" {
				req.Header.Set("Authorization", "Bearer "+c.bearer)
			}
			w := httptest.NewRecorder()
			engine.ServeHTTP(w, req)
			if w.Code != c.want {
				t.Fatalf("status = %d, want %d", w.Code, c.want)
			}
		})
	}
}

// TestCheckAPIAuth_SessionLoginPasses characterizes the session path: a
// logged-in browser session (no bearer token) reaches the handler.
func TestCheckAPIAuth_SessionLoginPasses(t *testing.T) {
	engine, _ := newAPIAuthTestEngine(t)

	db := database.GetDB()
	var n int64
	if err := db.Model(&model.User{}).Count(&n).Error; err != nil {
		t.Fatalf("count users: %v", err)
	}
	if n == 0 {
		if err := db.Create(&model.User{Username: "sess", Password: "x"}).Error; err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}

	ts := httptest.NewTLSServer(engine)
	defer ts.Close()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookiejar: %v", err)
	}
	client := ts.Client()
	client.Jar = jar

	loginResp, err := client.Get(ts.URL + "/test-login")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	loginResp.Body.Close()
	if loginResp.StatusCode != http.StatusOK {
		t.Fatalf("login status = %d, want 200", loginResp.StatusCode)
	}

	pingResp, err := client.Get(ts.URL + "/panel/api/ping")
	if err != nil {
		t.Fatalf("ping: %v", err)
	}
	pingResp.Body.Close()
	if pingResp.StatusCode != http.StatusOK {
		t.Fatalf("session ping status = %d, want 200", pingResp.StatusCode)
	}
}

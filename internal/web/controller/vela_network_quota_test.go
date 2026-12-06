package controller

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/util/crypto"
	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
)

func TestNetworkQuotaScopeAndPermissions(t *testing.T) {
	engine, auth := newAPIAuthTestEngine(t)
	registerNetworkQuota(engine.Group("/panel/api/server", auth.checkAPIAuth, auth.enforceTokenScope))
	db := database.GetDB()
	if err := db.Create(&model.VelaNetworkQuota{ID: 1, Limit: 250, ResetTime: "00:00"}).Error; err != nil {
		t.Fatal(err)
	}
	for _, scope := range []string{model.ApiScopeNodeAdmin, model.ApiScopeNodeSync, model.ApiScopeMonitor, model.ApiScopeAdmin} {
		if err := db.Create(&model.ApiToken{Name: scope, Token: crypto.HashTokenSHA256(scope), Enabled: true, Scope: scope}).Error; err != nil {
			t.Fatal(err)
		}
	}
	previous := runtime.GetManager()
	runtime.SetManager(runtime.NewManager(runtime.LocalDeps{}))
	t.Cleanup(func() { runtime.SetManager(previous) })

	var remoteCalls, redirects atomic.Int32
	var redirect atomic.Bool
	const path = "/panel/api/server/velaNetworkQuota"
	peer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/redirect" {
			redirects.Add(1)
			return
		}
		remoteCalls.Add(1)
		if r.URL.RequestURI() != "/node"+path || r.Header.Get("Authorization") != "Bearer synthetic-node-quota" {
			t.Error("request did not use the selected node path and credentials")
		}
		if redirect.Load() {
			http.Redirect(w, r, "/redirect", http.StatusTemporaryRedirect)
			return
		}
		settings := entity.NetworkQuotaSettings{Limit: 500, ResetTime: "00:00"}
		if r.Method == http.MethodPost {
			var change entity.NetworkQuotaChange
			if err := json.NewDecoder(r.Body).Decode(&change); err != nil || change.Action != "configure" || change.Settings.Limit != 1000 {
				t.Errorf("unexpected quota change: %+v, %v", change, err)
			}
			settings = change.Settings
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(entity.Msg{Success: true, Obj: entity.NetworkQuotaStatus{NetworkQuotaSettings: settings, Interface: "fixture-node"}})
	}))
	t.Cleanup(peer.Close)
	base, err := url.Parse(peer.URL)
	if err != nil {
		t.Fatal(err)
	}
	port, err := strconv.Atoi(base.Port())
	if err != nil {
		t.Fatal(err)
	}
	pin := sha256.Sum256(peer.Certificate().Raw)
	node := model.Node{Name: "fixture", Scheme: "https", Address: base.Hostname(), Port: port, BasePath: "/node/",
		ApiToken: "synthetic-node-quota", Enable: true, AllowPrivateAddress: true, TlsVerifyMode: "pin", PinnedCertSha256: hex.EncodeToString(pin[:])}
	if err := db.Create(&node).Error; err != nil {
		t.Fatal(err)
	}
	login := httptest.NewRecorder()
	engine.ServeHTTP(login, httptest.NewRequest(http.MethodGet, "https://panel.example.invalid/test-login", nil))
	cookies := login.Result().Cookies()
	if login.Code != http.StatusOK || len(cookies) == 0 {
		t.Fatalf("test session failed: %d", login.Code)
	}
	const configure = `{"action":"configure","settings":{"limit":1000,"resetTime":"00:00"}}`
	request := func(method, scheme, query, token string, session bool) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, scheme+"://panel.example.invalid"+path+query, strings.NewReader(configure))
		r.Header.Set("X-Requested-With", "XMLHttpRequest")
		r.Header.Set("Content-Type", "application/json")
		if session {
			r.AddCookie(cookies[0])
		}
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, r)
		return w
	}
	checkStatus := func(w *httptest.ResponseRecorder, code int) {
		t.Helper()
		if w.Code != code {
			t.Fatalf("status %d, want %d: %s", w.Code, code, w.Body.String())
		}
	}
	checkQuota := func(w *httptest.ResponseRecorder, limit int64, iface string) {
		t.Helper()
		checkStatus(w, http.StatusOK)
		var result struct {
			Success bool                      `json:"success"`
			Obj     entity.NetworkQuotaStatus `json:"obj"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || !result.Success || result.Obj.Limit != limit || result.Obj.Interface != iface {
			t.Fatalf("unexpected quota: %+v, %v", result, err)
		}
	}

	query := "?nodeId=" + strconv.Itoa(node.Id)
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		checkStatus(request(method, "https", query, "", false), http.StatusUnauthorized)
		checkStatus(request(method, "https", query, model.ApiScopeNodeAdmin, false), http.StatusForbidden)
		checkStatus(request(method, "http", "", model.ApiScopeNodeAdmin, false), http.StatusForbidden)
		for _, scope := range []string{model.ApiScopeNodeSync, model.ApiScopeMonitor, model.ApiScopeAdmin} {
			checkStatus(request(method, "https", "", scope, false), http.StatusForbidden)
		}
	}
	checkStatus(request(http.MethodGet, "https", "?nodeId=", "", true), http.StatusBadRequest)
	checkStatus(request(http.MethodPost, "https", "?nodeId=%ZZ", "", true), http.StatusBadRequest)
	checkStatus(request(http.MethodGet, "https", query+"&nodeId=2", "", true), http.StatusBadRequest)
	checkStatus(request(http.MethodGet, "https", "?nodeId=999999", "", true), http.StatusNotFound)
	if err := db.Model(&node).Update("tls_verify_mode", "skip").Error; err != nil {
		t.Fatal(err)
	}
	checkStatus(request(http.MethodPost, "https", query, "", true), http.StatusBadGateway)
	if err := db.Model(&node).Update("tls_verify_mode", "pin").Error; err != nil {
		t.Fatal(err)
	}
	if remoteCalls.Load() != 0 {
		t.Fatal("a denied request reached the peer")
	}
	checkQuota(request(http.MethodGet, "https", "", model.ApiScopeNodeAdmin, false), 250, "")
	checkQuota(request(http.MethodGet, "https", query, "", true), 500, "fixture-node")
	checkQuota(request(http.MethodPost, "https", query, "", true), 1000, "fixture-node")
	checkQuota(request(http.MethodGet, "https", "", "", true), 250, "")
	redirect.Store(true)
	checkStatus(request(http.MethodPost, "https", query, "", true), http.StatusBadGateway)
	if remoteCalls.Load() != 3 || redirects.Load() != 0 {
		t.Fatal("scoped calls did not stay on the selected node endpoint")
	}
}

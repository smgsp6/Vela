package web

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/sub"
	"github.com/mhsanaei/3x-ui/v3/internal/web/global"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

func TestCloudflareTunnelSubscriptionAndShareLinks(t *testing.T) {
	t.Setenv("VELA_TRUST_CLOUDFLARE_TUNNEL", "1")
	bin := t.TempDir()
	t.Setenv("XUI_BIN_FOLDER", bin)
	if err := os.WriteFile(filepath.Join(bin, "config.json"), []byte(`{"log":{"access":"none"}}`), 0600); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { service.RegisterSubLinkProvider(nil) })
	panel := newTestEngine(t)
	service.RegisterSubLinkProvider(sub.NewLinkProvider())
	db := database.GetDB()
	create := func(value any) {
		t.Helper()
		if err := db.Create(value).Error; err != nil {
			t.Fatal(err)
		}
	}
	for key, value := range map[string]string{"subPort": "0", "subEncrypt": "false",
		"subJsonEnable": "true", "subClashEnable": "true"} {
		create(&model.Setting{Key: key, Value: value})
	}
	node := &model.Node{Name: "fixture", Address: "10.20.30.40"}
	create(node)
	inbound := &model.Inbound{UserId: 1, Tag: "kr-fixture", Enable: true, Port: 443, Protocol: model.Trojan,
		NodeID: &node.Id, Settings: `{"clients":[]}`, ShareAddrStrategy: "node",
		StreamSettings: `{"network":"tcp","security":"tls","tlsSettings":{"serverName":"kr.example.test"}}`}
	create(inbound)
	client := &model.ClientRecord{Email: "fixture", SubID: "fixture-id", Password: "fixture-pass", Enable: true}
	create(client)
	create(&model.ClientInbound{ClientId: client.Id, InboundId: inbound.Id})

	panelHost := "public.example.test"
	setting := &service.SettingService{}
	rawPath, _ := setting.GetSubPath()
	jsonPath, _ := setting.GetSubJsonPath()
	clashPath, _ := setting.GetSubClashPath()
	defaults, err := setting.GetDefaultSettings(panelHost)
	if err != nil {
		t.Fatal(err)
	}
	settings := defaults.(map[string]any)
	for field, suffix := range map[string]string{"subURI": rawPath, "subJsonURI": jsonPath, "subClashURI": clashPath} {
		if got := settings[field]; got != "https://"+panelHost+suffix {
			t.Fatalf("%s = %q", field, got)
		}
	}
	const publicAddress = "@kr.example.test:443?"
	links, err := (&service.InboundService{}).GetAllClientLinks(panelHost, client.Email)
	if err != nil || len(links) != 1 || !strings.Contains(links[0], publicAddress) || !strings.Contains(links[0], "sni=kr.example.test") {
		t.Fatalf("copied Trojan links = %v, error = %v", links, err)
	}

	sub.SetDistFS(EmbeddedDist())
	subs := sub.NewServer()
	if err := subs.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = subs.Stop() })
	global.GetWebServer().(*Server).SetTunnelSubscriptionFallback(subs.TunnelSubscriptionFallback())
	edge := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.TLS = nil // The tunnel origin only receives HTTP.
		r.Host = panelHost
		r.Header.Set("X-Forwarded-Proto", "https")
		panel.ServeHTTP(w, r)
	}))
	t.Cleanup(edge.Close)
	panelPath, _ := setting.GetBasePath()
	httpClient := edge.Client()
	httpClient.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	for _, tc := range []struct {
		method, path string
		wantStatus   int
		wantBody     string
	}{
		{"GET", rawPath + client.SubID, http.StatusOK, publicAddress},
		{"HEAD", rawPath + client.SubID, http.StatusOK, ""},
		{"GET", jsonPath + client.SubID, http.StatusOK, "kr.example.test"},
		{"GET", clashPath + client.SubID, http.StatusOK, "kr.example.test"},
		{"GET", rawPath + client.SubID + "?view=html", http.StatusOK, "https://" + panelHost + rawPath + client.SubID},
		{"GET", "/sub/fixture-id", http.StatusNotFound, ""},
		{"POST", rawPath + client.SubID, http.StatusNotFound, ""},
		{"POST", panelPath + "panel/api/setting/all", http.StatusUnauthorized, ""},
		{"POST", panelPath + "panel/api/setting/defaultSettings", http.StatusUnauthorized, ""},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			req, err := http.NewRequest(tc.method, edge.URL+tc.path, nil)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Accept", "text/plain")
			req.Header.Set("X-Requested-With", "XMLHttpRequest")
			resp, err := httpClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			body, err := io.ReadAll(resp.Body)
			if err != nil {
				t.Fatal(err)
			}
			if resp.StatusCode != tc.wantStatus || !strings.Contains(string(body), tc.wantBody) {
				t.Fatalf("HTTP %d, body %q; expected HTTP %d with %q", resp.StatusCode, body, tc.wantStatus, tc.wantBody)
			}
		})
	}
}

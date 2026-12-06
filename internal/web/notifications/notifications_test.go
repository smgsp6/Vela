package notifications

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-contrib/sessions"
	"github.com/gin-contrib/sessions/cookie"
	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/eventbus"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/web/session"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"net/http/httptest"
)

type testTransport func(*http.Request) (*http.Response, error)

func (f testTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func isolated(t *testing.T) *Service {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "test.db")), &gorm.Config{Logger: logger.Discard})
	if err != nil {
		t.Fatal(err)
	}
	if err := db.AutoMigrate(&model.VelaNotice{}, &model.VelaNoticeRead{}, &model.VelaNoticeDelivery{}, &model.VelaNoticeSetting{}); err != nil {
		t.Fatal(err)
	}
	s := New(context.Background(), nil)
	s.db = func() *gorm.DB { return db }
	s.sender = newTelegram("123:synthetic-fixture", "100,200,100,-300,0,invalid")
	t.Cleanup(func() { pool, _ := db.DB(); _ = pool.Close() })
	return s
}

func TestNotificationDedupAndPrivateDelivery(t *testing.T) {
	s := isolated(t)
	s.sender.app = "vela"
	p, err := s.Preferences(s.ctx)
	if err != nil || len(p.Telegram) != 0 {
		t.Fatalf("default push: %+v, %v", p, err)
	}
	p.Telegram = []string{"outbound.down"}
	if err := s.SavePreferences(s.ctx, p); err != nil {
		t.Fatal(err)
	}
	event := eventbus.Event{Type: eventbus.EventOutboundDown, Source: "<tag>", Timestamp: time.Now(),
		Data: &eventbus.OutboundHealthData{Error: "raw private credentials"}}
	s.event(event)
	s.event(event)

	var total int64
	if err := s.db().Model(&model.VelaNotice{}).Count(&total).Error; err != nil || total != 1 {
		t.Fatalf("events: %d %v", total, err)
	}
	sent := map[int64]bool{}
	s.sender.client.Transport = testTransport(func(req *http.Request) (*http.Response, error) {
		if req.URL.Host != "api.telegram.org" {
			t.Errorf("unexpected host %s", req.URL.Host)
		}
		result := `{"ok":true,"result":{"username":"synthetic_fixture_bot"}}`
		if strings.HasSuffix(req.URL.Path, "/sendRichMessage") {
			var body struct {
				Chat    int64             `json:"chat_id"`
				Rich    map[string]string `json:"rich_message"`
				Protect bool              `json:"protect_content"`
				Reply   json.RawMessage   `json:"reply_markup"`
			}
			if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if !body.Protect || !strings.Contains(body.Rich["html"], "&lt;tag&gt;") ||
				strings.Contains(body.Rich["html"], "private credentials") || !strings.Contains(string(body.Reply), "startapp=vela_notice_") {
				t.Errorf("unexpected outgoing rich message: %+v", body)
			}
			if sent[body.Chat] {
				t.Fatalf("duplicate delivery to %d", body.Chat)
			}
			sent[body.Chat] = true
			result = `{"ok":true,"result":{}}`
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(result))}, nil
	})
	s.deliverBatch()
	s.deliverBatch()
	if len(sent) != 2 || !sent[100] || !sent[200] {
		t.Fatalf("recipients: %v", sent)
	}
}

func TestNotificationThrottlingAndUncertainDelivery(t *testing.T) {
	s := isolated(t)
	s.sender.admins = []int64{100}
	s.sender.app = "vela"
	p, err := s.Preferences(s.ctx)
	if err != nil {
		t.Fatal(err)
	}
	p.Telegram = []string{loginFailed}
	if err := s.SavePreferences(s.ctx, p); err != nil {
		t.Fatal(err)
	}
	at := time.Now()
	for range loginFailureThreshold - 1 {
		s.event(eventbus.Event{Type: eventbus.EventLoginAttempt, Timestamp: at, Data: &eventbus.LoginEventData{IP: "192.0.2.10"}})
	}
	var early int64
	if err := s.db().Model(&model.VelaNotice{}).Count(&early).Error; err != nil || early != 0 {
		t.Fatalf("notice below the failed-login threshold: %d, %v", early, err)
	}
	for range 2 {
		s.event(eventbus.Event{Type: eventbus.EventLoginAttempt, Timestamp: at, Data: &eventbus.LoginEventData{IP: "192.0.2.10"}})
	}
	s.sender.botName = "synthetic_fixture_bot"
	attempts := 0
	s.sender.client.Transport = testTransport(func(_ *http.Request) (*http.Response, error) {
		attempts++
		if attempts == 1 {
			return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader(`{"ok":false,"error_code":429,"parameters":{"retry_after":3}}`))}, nil
		}
		return nil, io.ErrUnexpectedEOF
	})
	s.deliverBatch()
	var row model.VelaNoticeDelivery
	if err := s.db().First(&row).Error; err != nil || row.State != "pending" || row.Attempts != 1 {
		t.Fatalf("first: %+v %v", row, err)
	}
	if err := s.db().Model(&row).Update("next_try", at.Add(-time.Minute).UTC()).Error; err != nil {
		t.Fatal(err)
	}
	s.deliverBatch()
	s.deliverBatch()
	if err := s.db().First(&row).Error; err != nil || row.State != "uncertain" || attempts != 2 {
		t.Fatalf("retry: %+v, %d sends, %v", row, attempts, err)
	}
}

func TestSSHNoticeUsesJournalTimeAndMasksAddress(t *testing.T) {
	s := isolated(t)
	now := time.Now().UTC().Truncate(time.Microsecond)
	fields := map[string]string{
		"__CURSOR": "synthetic-cursor", "__REALTIME_TIMESTAMP": strconv.FormatInt(now.UnixMicro(), 10),
		"_UID": "0", "SYSLOG_IDENTIFIER": "sshd-session",
		"MESSAGE": "Accepted publickey for fixture from 192.0.2.42 port 51000 ssh2",
	}
	line, err := json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	notice, ok := sshJournalNotice(line, now)
	if !ok || !notice.At.Equal(now) || notice.Account != "fixture" || notice.Address != "192.0.2.*" || notice.ID == fields["__CURSOR"] {
		t.Fatalf("parsed SSH notice: %+v, %t", notice, ok)
	}
	for range 2 {
		if err := s.acceptSSHNotice(notice); err != nil {
			t.Fatal(err)
		}
	}
	var records []model.VelaNotice
	if err := s.db().Find(&records).Error; err != nil || len(records) != 1 || !records[0].CreatedAt.Equal(now) {
		t.Fatalf("recorded notices: %+v, %v", records, err)
	}
	fields["_UID"] = "1000"
	line, err = json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := sshJournalNotice(line, now); ok {
		t.Fatal("accepted a journal entry from an untrusted UID")
	}
}

func TestTelegramAlertsUseCompactLines(t *testing.T) {
	at := time.Date(2026, 12, 5, 8, 26, 3, 0, time.UTC)
	for _, kind := range kinds {
		if kind == dailyReport {
			continue
		}
		card := richCard(model.VelaNotice{Kind: kind, Subject: "示例", CreatedAt: at})
		title := zhLabels[kind]
		if title.Title == "" || !strings.HasPrefix(card, "<p><b>"+title.Icon+" "+title.Title+"</b><br>北京时间 2026-12-05 16:26:03<br>") ||
			strings.Count(card, "<p>") != 1 || !strings.HasSuffix(card, "</p>") {
			t.Errorf("%s layout: %s", kind, card)
		}
	}

	cases := []struct {
		kind, detail, lines string
	}{
		{loginSuccess, "192.0.2.42", "服务器：&lt;示例&gt;<br>来源 IP：192.0.2.*"},
		{loginFailed, "5 分钟内登录失败至少 5 次 · 最近来源 192.0.2.*",
			"服务器：&lt;示例&gt;<br>详情：5 分钟内登录失败至少 5 次<br>最近来源：192.0.2.*"},
		{sshLogin, "账号 fixture · 192.0.2.*", "服务器：&lt;示例&gt;<br>账号：fixture<br>来源 IP：192.0.2.*"},
		{inboundDown, "TROJAN · 10443", "入站：&lt;示例&gt;<br>协议：TROJAN<br>端口：10443"},
		{"node.up", "40 ms", "节点：&lt;示例&gt;<br>延迟：40 ms"},
		{"outbound.down", "", "出站：&lt;示例&gt;"},
		{tlsExpiry, "2026-12-10 10:00（北京时间）", "证书域名：&lt;示例&gt;<br>到期时间：2026-12-10 10:00（北京时间）"},
		{userTraffic, "90%", "用户：&lt;示例&gt;<br>已用比例：90%"},
		{quotaTraffic, "达到 80% · 已用 128 GB / 160 GB", "服务器：&lt;示例&gt;<br>触发比例：80%<br>用量 / 额度：128 GB / 160 GB"},
		{"cpu.high", "94% ≥ 85%", "服务器：&lt;示例&gt;<br>当前占用：94%<br>告警阈值：85%"},
		{backup, "本机数据库备份失败", "服务器：&lt;示例&gt;<br>结果：本机数据库备份失败"},
	}
	for _, test := range cases {
		card := richCard(model.VelaNotice{Kind: test.kind, Subject: "<示例>", Detail: test.detail, CreatedAt: at})
		if !strings.HasSuffix(card, "<br>"+test.lines+"</p>") || strings.Contains(card, "192.0.2.42") {
			t.Errorf("%s fields: %s", test.kind, card)
		}
	}
}

func TestDailyReportAppearsInTelegramWithInboxLink(t *testing.T) {
	n := newTelegram("123:synthetic", "100")
	n.app = ""
	var messages int
	n.client.Transport = testTransport(func(req *http.Request) (*http.Response, error) {
		result := `{"ok":true,"result":{"type":"web_app","web_app":{"url":"https://vela.example.test/panel/?mode=mobile"}}}`
		if strings.HasSuffix(req.URL.Path, "/sendRichMessage") {
			messages++
			var payload struct {
				Rich    map[string]string `json:"rich_message"`
				Protect bool              `json:"protect_content"`
				Reply   json.RawMessage   `json:"reply_markup"`
			}
			if err := json.NewDecoder(req.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			card := payload.Rich["html"]
			if !payload.Protect || strings.Contains(card, "<table") ||
				!strings.Contains(card, "<p><b>📊 运行日报</b><br>北京时间 2026-12-05 16:26</p>") ||
				!strings.Contains(card, "<p><b>运行总览</b><br>🟢 Xray：运行中</p>") ||
				!strings.Contains(card, "<p><b>&lt;fixture&gt;</b><br>⬇️ 下载：24 MiB<br>⬆️ 上传：30 MiB &lt;test&gt;</p>") ||
				!strings.Contains(string(payload.Reply), "vela_notice=42") || !strings.Contains(string(payload.Reply), "mode=mobile") {
				t.Fatalf("unexpected report content or link: %+v", payload)
			}
			result = `{"ok":true,"result":{}}`
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(result))}, nil
	})
	row := model.VelaNotice{ID: 42, Kind: dailyReport, Subject: "Vela", CreatedAt: time.Date(2026, 12, 5, 8, 26, 0, 0, time.UTC),
		Detail: `{"sections":[{"title":"运行总览","rows":[{"label":"Xray","value":"运行中","icon":"state"}]},
			{"title":"<fixture>","rows":[{"label":"下载","value":"24 MiB","icon":"download"},{"label":"上传","value":"30 MiB <test>","icon":"upload"}]}]}`}
	if result, err := n.send(context.Background(), row, 100); err != nil || !result.OK || messages != 1 {
		t.Fatalf("sending report: %+v, %v, %d", result, err, messages)
	}
}

func TestNotificationRoutesReadAndScopes(t *testing.T) {
	if err := database.InitDB(filepath.Join(t.TempDir(), "panel.db")); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	s := New(ctx, nil)
	p, err := s.Preferences(ctx)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	if id := s.Login("192.0.2.42", true); id != 1 {
		t.Fatalf("new inbox login notice ID = %d, want 1", id)
	}
	if err := s.record(loginFailed, "fixture", "127.0.0.*", "second", now, p); err != nil {
		t.Fatal(err)
	}
	if id, err := s.recordNotice(loginFailed, "fixture", "", "second", now, p); id != 0 || err != nil {
		t.Fatalf("duplicate inbox notice = (%d, %v), want (0, nil)", id, err)
	}

	router := gin.New()
	router.Use(sessions.Sessions("fixture", cookie.NewStore([]byte("01234567890123456789012345678901"))))
	group := router.Group("", func(c *gin.Context) {
		switch c.GetHeader("X-Identity") {
		case "token":
			c.Set("api_token_scope", "admin")
			fallthrough
		case "session":
			session.SetAPIAuthUser(c, &model.User{Id: 1})
		case "another-session":
			session.SetAPIAuthUser(c, &model.User{Id: 2})
		}
		c.Next()
	})
	s.Routes(group)
	request := func(method, path, identity string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "/vela-notifications"+path, nil)
		req.Header.Set("X-Identity", identity)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	for _, who := range []string{"", "token"} {
		if got := request("GET", "/inbox", who).Code; got != http.StatusForbidden {
			t.Fatalf("%s: %d", who, got)
		}
	}
	if r := request("GET", "/inbox", "session"); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"unread":2`) {
		t.Fatalf("inbox: %d %s", r.Code, r.Body)
	} else if !strings.Contains(r.Body.String(), "192.0.2.*") || strings.Contains(r.Body.String(), "192.0.2.42") {
		t.Fatalf("inbox did not mask the login IP: %s", r.Body)
	}
	if r := request("GET", "/inbox/1", "session"); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"detail":"192.0.2.42"`) {
		t.Fatalf("signed-in detail: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox/2", "session"); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"detail":""`) {
		t.Fatalf("old loopback detail: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox/1", "token"); r.Code != http.StatusForbidden || strings.Contains(r.Body.String(), "192.0.2.42") {
		t.Fatalf("token detail should remain private: %d %s", r.Code, r.Body)
	}
	if r := request("POST", "/inbox/1/read", "session"); r.Code != http.StatusOK {
		t.Fatalf("read: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox?count=1", "session"); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"unread":1`) {
		t.Fatalf("count: %d %s", r.Code, r.Body)
	}
	if r := request("POST", "/inbox/read-all?through=2", "session"); r.Code != http.StatusOK {
		t.Fatalf("read all: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox?count=1", "session"); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"unread":0`) {
		t.Fatalf("count: %d %s", r.Code, r.Body)
	}
	if r := request("POST", "/inbox/1/delete", "session"); r.Code != http.StatusOK {
		t.Fatalf("delete: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox/1", "session"); r.Code != http.StatusNotFound {
		t.Fatalf("deleted item: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox/1", "another-session"); r.Code != http.StatusOK {
		t.Fatalf("another viewer's item: %d %s", r.Code, r.Body)
	}
	later := s.Login("198.51.100.11", true)
	if later <= 2 {
		t.Fatalf("new notice ID did not advance: %d", later)
	}
	if r := request("POST", "/inbox/delete-all?through=2", "session"); r.Code != http.StatusOK {
		t.Fatalf("delete through ID 2: %d %s", r.Code, r.Body)
	}
	if r := request("GET", "/inbox", "session"); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"id":`+strconv.FormatUint(later, 10)) || strings.Contains(r.Body.String(), `"id":2`) {
		t.Fatalf("inbox after delete all: %d %s", r.Code, r.Body)
	}
}

func TestInboundMissingAndRecovered(t *testing.T) {
	s := isolated(t)
	p, err := s.Preferences(s.ctx)
	if err != nil {
		t.Fatal(err)
	}
	at := time.Now()
	entries := []model.Inbound{{Id: 4, Tag: "fake-tag", Remark: "测试", Protocol: model.Hysteria, Port: 61235}}
	s.observeInbounds(entries, nil, p, at)
	s.observeInbounds(entries, map[string]bool{"fake-tag": true}, p, at.Add(time.Second))
	s.observeInbounds(entries, nil, p, at.Add(5*time.Second))
	s.observeInbounds(entries, nil, p, at.Add(10*time.Second))
	s.observeInbounds(entries, nil, p, at.Add(15*time.Second))
	s.observeInbounds(entries, map[string]bool{"fake-tag": true}, p, at.Add(20*time.Second))
	var items []model.VelaNotice
	if err := s.db().Order("id").Find(&items).Error; err != nil || len(items) != 2 ||
		items[0].Kind != inboundDown || items[1].Kind != inboundUp {
		t.Fatalf("inbound state notices: %+v, %v", items, err)
	}
}

func TestPendingHostShutdownIgnoresStopsAndOtherServices(t *testing.T) {
	if pendingHostShutdown("1 x-ui.service stop running\n2 graphical.target start waiting") {
		t.Fatal("ordinary Vela stop reported as host shutdown")
	}
	if !pendingHostShutdown("1 x-ui.service stop running\n2 poweroff.target start waiting") {
		t.Fatal("poweroff job was missed")
	}
}

func TestNetworkQuotaWarningsAreOncePerBandAcrossRestarts(t *testing.T) {
	s := isolated(t)
	prefs, err := s.Preferences(s.ctx)
	if err != nil {
		t.Fatal(err)
	}
	prefs.Telegram = []string{quotaTraffic}
	if err := s.SavePreferences(s.ctx, prefs); err != nil {
		t.Fatal(err)
	}
	quota := service.NetworkQuotaStatus{NetworkQuotaSettings: service.NetworkQuotaSettings{Enabled: true, Limit: 100},
		StartedAt: time.Now().Add(-time.Hour)}
	for _, used := range []int64{79, 80, 81, 90, 93, 95, 99, 100, 102} {
		quota.Sent = 10
		quota.Recv = used - quota.Sent
		quota.Paused = used >= 100
		s.checkNetworkQuotaWarnings(quota)
	}
	s.quotaPeriod, s.quotaBands = time.Time{}, 0
	s.checkNetworkQuotaWarnings(quota)
	var notices []model.VelaNotice
	if err := s.db().Where("kind = ?", quotaTraffic).Order("id").Find(&notices).Error; err != nil || len(notices) != 4 {
		t.Fatalf("quota warnings: %+v %v", notices, err)
	}
	for i, band := range []string{"80%", "90%", "95%", "100%"} {
		if !notices[i].InInbox || !strings.Contains(notices[i].Detail, band) {
			t.Fatalf("quota warning for %s: %+v", band, notices[i])
		}
	}
	var deliveries int64
	if err := s.db().Model(&model.VelaNoticeDelivery{}).Count(&deliveries).Error; err != nil || deliveries != 8 {
		t.Fatalf("queued Telegram deliveries: %d %v", deliveries, err)
	}
	if report := quotaReportSection(quota); report.Title != "VPS 总流量" || len(report.Rows) != 7 {
		t.Fatalf("daily quota report: %+v", report)
	}
}

func TestNotificationLocalBackupKeepsDatabasePrivate(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_DB_FOLDER", dir)
	if err := database.InitDB(filepath.Join(dir, "x-ui.db")); err != nil {
		t.Fatal(err)
	}
	s := New(context.Background(), nil)
	p, err := s.Preferences(s.ctx)
	if err != nil {
		t.Fatal(err)
	}
	p.Inbox = append(p.Inbox, backup)
	at := time.Now()
	day := at.In(china).Format("2006-01-02")
	s.backup(p, at, day)
	s.backup(p, at.Add(time.Minute), day)
	path := filepath.Join(dir, "vela-notification-backups", "vela-"+day+".db")
	info, err := os.Stat(path)
	if err != nil || info.Mode().Perm() != 0600 {
		t.Fatalf("backup mode: %v %v", info, err)
	}
	var rows []model.VelaNotice
	if err := s.db().Where("kind = ?", backup).Find(&rows).Error; err != nil ||
		len(rows) != 1 || rows[0].Detail != "本机数据库备份完成" {
		t.Fatalf("backup notice: %+v %v", rows, err)
	}
}

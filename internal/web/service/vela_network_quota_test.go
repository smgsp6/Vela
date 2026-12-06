package service

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/dbtest"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/inboundpause"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

func TestFixedVelaAssetUpdatesArePackageOnly(t *testing.T) {
	if !config.IsFixedVelaRelease() {
		t.Skip("requires the fixed Vela build marker")
	}
	var server ServerService
	if err := server.UpdateXray("v26.11.9"); err == nil || !strings.Contains(err.Error(), "固定版本") {
		t.Fatalf("direct Xray update: %v", err)
	}
	if err := server.UpdateGeofile("geoip.dat"); err == nil || !strings.Contains(err.Error(), "固定版本") {
		t.Fatalf("direct Geo update: %v", err)
	}
	if _, err := (&NodeService{}).UpdatePanels([]int{1}, true); err == nil || !strings.Contains(err.Error(), "固定版本") {
		t.Fatalf("direct node update: %v", err)
	}
	if len(StandardGeodataSources()) != 0 {
		t.Fatal("upstream Geo presets remained visible")
	}
	dbtest.InitDB(t, filepath.Join(t.TempDir(), "asset-policy.db"))
	var settings SettingService
	saved, err := settings.GetXrayConfigTemplate()
	if err != nil {
		t.Fatal(err)
	}
	saved = strings.Replace(saved, "{", `{"geodata":{"cron":"0 4 * * *","assets":[{"url":"https://example.invalid/geoip.dat","file":"geoip.dat"}]},`, 1)
	if err := database.GetDB().Where("key = ?", "xrayTemplateConfig").
		Assign(model.Setting{Key: "xrayTemplateConfig", Value: saved}).FirstOrCreate(&model.Setting{}).Error; err != nil {
		t.Fatal(err)
	}
	runtimeConfig, err := (&XrayService{}).GetXrayConfig()
	if err != nil || len(runtimeConfig.Geodata) != 0 {
		t.Fatalf("fixed runtime allowed scheduled Geo: %v, %v", runtimeConfig, err)
	}
	if current, err := settings.GetXrayConfigTemplate(); err != nil || current != saved {
		t.Fatalf("saved template should remain available for rollback: %v", err)
	}
}

func TestVelaQuotaPersistsAcrossBoots(t *testing.T) {
	dbtest.InitDB(t, filepath.Join(t.TempDir(), "quota.db"))
	t.Cleanup(func() { inboundpause.Set(false) })
	ctx := context.Background()
	now := time.Date(2026, 12, 4, 8, 0, 0, 0, time.UTC)
	sample := quotaSample{"boot-a", "fixture0", 4, 100, 200}
	var pauses []bool
	apply := func(paused bool) error {
		inboundpause.Set(paused)
		pauses = append(pauses, paused)
		return nil
	}
	read := func() (quotaSample, error) { return sample, nil }
	s := &NetworkQuotaService{read: read, apply: apply}
	row := model.VelaNetworkQuota{ID: 1, Enabled: true, Limit: 200, BootID: sample.boot,
		Interface: sample.name, IfIndex: sample.ifIndex, RawSent: 100, RawRecv: 200,
		ResetDay: 1, ResetTime: "00:00", Period: quotaPeriod(now, 1, "00:00"), StartedAt: now}
	if err := database.GetDB().Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	sample.sent, sample.recv = 145, 260
	if err := s.tick(ctx, now.Add(quotaCheckpoint), false); err != nil {
		t.Fatal(err)
	}
	sample.boot, sample.sent, sample.recv = "boot-b", 30, 66
	resumed := &NetworkQuotaService{read: read, apply: apply}
	if err := resumed.tick(ctx, now.Add(2*quotaCheckpoint), true); err != nil {
		t.Fatal(err)
	}
	got := resumed.snapshot()
	if !got.Paused || got.Sent != 75 || got.Recv != 126 {
		t.Fatalf("after reboot: %+v", got)
	}
	if firstTick := time.Date(2026, 12, 31, 16, 0, 0, 0, time.UTC); resumed.tick(ctx, firstTick, false) != nil {
		t.Fatal("could not apply scheduled reset")
	}
	got = resumed.snapshot()
	if got.Paused || got.Sent != 0 || got.Recv != 0 || len(pauses) != 1 || pauses[0] {
		t.Fatalf("after scheduled reset: %+v, transitions: %v", got, pauses)
	}
	if start := quotaPeriod(time.Date(2027, 2, 28, 2, 0, 0, 0, time.UTC), 31, "02:00"); start != "2027-02-28T02:00:00+08:00" {
		t.Fatalf("day 31 in February: %s", start)
	}
}

func TestVelaQuotaMetersWithoutEnforcement(t *testing.T) {
	dbtest.InitDB(t, filepath.Join(t.TempDir(), "quota.db"))
	t.Cleanup(func() { inboundpause.Set(false) })
	ctx := context.Background()
	now := time.Now()
	legacy := model.VelaNetworkQuota{ID: 1, Limit: 40, ResetTime: "00:00", StartedAt: now.Add(-time.Hour),
		BootID: "boot-a", Interface: "fixture0", IfIndex: 4, RawSent: 100, RawRecv: 200, Sent: 5, Recv: 10}
	if err := database.GetDB().Create(&legacy).Error; err != nil {
		t.Fatal(err)
	}
	sample := quotaSample{"boot-a", "fixture0", 4, 1000, 2000}
	read := func() (quotaSample, error) { return sample, nil }
	apply := func(paused bool) error { inboundpause.Set(paused); return nil }
	quota := &NetworkQuotaService{read: read, apply: apply}
	if err := quota.tick(ctx, now, true); err != nil {
		t.Fatal(err)
	}
	if got := quota.snapshot(); !got.Available || got.Enabled || got.Sent != 5 || got.Recv != 10 {
		t.Fatalf("old disabled ledger: %+v", got)
	}
	sample.sent, sample.recv = 1020, 2030
	if err := quota.Checkpoint(ctx); err != nil {
		t.Fatal(err)
	}
	sample = quotaSample{"boot-b", "fixture0", 4, 7, 11}
	restarted := &NetworkQuotaService{read: read, apply: apply}
	if err := restarted.tick(ctx, now.Add(time.Second), true); err != nil {
		t.Fatal(err)
	}
	if got := restarted.snapshot(); got.Paused || got.Sent != 32 || got.Recv != 51 {
		t.Fatalf("meter after reboot with enforcement off: %+v", got)
	}
	got, err := restarted.Change(ctx, "configure", NetworkQuotaSettings{Enabled: true, Limit: 40, ResetTime: "00:00"})
	if err != nil || !got.Paused || got.Sent != 32 || got.Recv != 51 {
		t.Fatalf("enable enforcement on the accumulated usage: %+v, %v", got, err)
	}
}

func TestVelaQuotaStopsAndRestoresLiveInbounds(t *testing.T) {
	binary := os.Getenv("XRAY_E2E_BINARY")
	if binary == "" {
		t.Skip("set XRAY_E2E_BINARY to a verified real Xray executable")
	}
	dataDir := t.TempDir()
	t.Setenv("XUI_DB_FOLDER", dataDir)
	dbtest.InitDB(t, filepath.Join(dataDir, "quota.db"))
	ctx := context.Background()
	binDir := t.TempDir()
	t.Setenv("XUI_BIN_FOLDER", binDir)
	if err := os.Symlink(binary, filepath.Join(binDir, xray.GetBinaryName())); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		inboundpause.Set(false)
		var engine XrayService
		_ = engine.StopXray()
		xrayState.replace(nil)
		isManuallyStopped.Store(false)
	})
	first, second := freeLoopbackPort(t), freeLoopbackPort(t)
	apiPort := freeLoopbackPort(t)
	template := fmt.Sprintf(`{"api":{"tag":"api","services":["HandlerService","StatsService"]},"stats":{},"inbounds":[{"listen":"127.0.0.1","port":%d,"protocol":"tunnel","tag":"api","settings":{"rewriteAddress":"127.0.0.1"}}],"outbounds":[{"protocol":"freedom","tag":"direct"}],"routing":{"rules":[{"type":"field","inboundTag":["api"],"outboundTag":"api"}]}}`, apiPort)
	if err := database.GetDB().Create(&model.Setting{Key: "xrayTemplateConfig", Value: template}).Error; err != nil {
		t.Fatal(err)
	}
	for index, port := range []int{first, second} {
		row := model.Inbound{Enable: true, Port: port, Listen: "127.0.0.1", Protocol: model.HTTP,
			Remark: fmt.Sprintf("fixture-%d", index), Tag: fmt.Sprintf("quota-in-%d", index),
			Settings: "{}", StreamSettings: `{"network":"tcp","security":"none"}`, Sniffing: "{}"}
		if err := database.GetDB().Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	management := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	defer management.Close()
	assertMgmt := func() {
		resp, err := management.Client().Get(management.URL)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusNoContent {
			t.Fatalf("management HTTP: %d", resp.StatusCode)
		}
	}
	connect := func(port int) (net.Conn, error) {
		return net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 200*time.Millisecond)
	}
	var engine XrayService
	if err := engine.RestartXray(true); err != nil {
		t.Fatal(err)
	}
	if err := waitForQuotaXray(&engine); err != nil {
		t.Fatal(err)
	}
	held, err := connect(first)
	if err != nil {
		t.Fatal(err)
	}
	defer held.Close()
	if other, err := connect(second); err != nil {
		t.Fatal(err)
	} else {
		other.Close()
	}
	sample := quotaSample{"boot", "fixture0", 2, 1000, 1000}
	quota := &NetworkQuotaService{read: func() (quotaSample, error) { return sample, nil }, apply: applyNetworkQuotaPause}
	if _, err := quota.Change(ctx, "configure", NetworkQuotaSettings{Enabled: true, Limit: 100, ResetTime: "00:00"}); err != nil {
		t.Fatal(err)
	}
	sample.sent, sample.recv = 1060, 1050
	if err := quota.Tick(ctx, false); err != nil {
		t.Fatal(err)
	}
	checkStopped := func() {
		for _, port := range []int{first, second} {
			if c, err := connect(port); err == nil {
				c.Close()
				t.Fatalf("paused inbound port %d still responds", port)
			}
		}
		if c, err := connect(apiPort); err != nil {
			t.Fatalf("Xray management socket unavailable: %v", err)
		} else {
			c.Close()
		}
		assertMgmt()
	}
	checkStopped()
	_ = held.SetReadDeadline(time.Now().Add(time.Second))
	if _, err := held.Read(make([]byte, 1)); err == nil {
		t.Fatal("existing inbound connection survived the quota pause")
	} else if timeout, ok := err.(net.Error); ok && timeout.Timeout() {
		t.Fatal("paused inbound connection was still open")
	}
	if _, err := quota.Change(ctx, "resume", NetworkQuotaSettings{}); err == nil {
		t.Fatal("resuming over the limit was permitted")
	}
	if _, err := quota.Change(ctx, "reset", NetworkQuotaSettings{}); err != nil {
		t.Fatal(err)
	}
	checkStopped()
	if _, err := quota.Change(ctx, "resume", NetworkQuotaSettings{}); err != nil {
		t.Fatal(err)
	}
	for _, port := range []int{first, second} {
		c, err := connect(port)
		if err != nil {
			t.Fatalf("inbound %d did not resume: %v", port, err)
		}
		c.Close()
	}
	var rowCount int64
	if err := database.GetDB().Model(&model.Inbound{}).Where("enable = ?", true).Count(&rowCount).Error; err != nil || rowCount != 2 {
		t.Fatalf("persisted inbound settings: %d, %v", rowCount, err)
	}
	assertMgmt()
}

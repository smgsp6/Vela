package notifications

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/util/common"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

type reportRow struct {
	Icon  string `json:"icon"`
	Label string `json:"label"`
	Value string `json:"value"`
}

type reportSection struct {
	Title string      `json:"title"`
	Rows  []reportRow `json:"rows"`
}

type reportSnapshot struct {
	Sections []reportSection `json:"sections"`
	Omitted  int64           `json:"omitted,omitempty"`
}

func parseDailyReport(detail string) (reportSnapshot, bool) {
	var report reportSnapshot
	err := json.Unmarshal([]byte(detail), &report)
	return report, err == nil && len(report.Sections) > 0
}

func percentage(used, total uint64) string {
	if total == 0 {
		return "未取得"
	}
	return fmt.Sprintf("%.0f%%", 100*float64(used)/float64(total))
}

func sumTraffic(up, down int64) int64 {
	up, down = max(up, 0), max(down, 0)
	return up + min(down, math.MaxInt64-up)
}

func reportTraffic(n int64) string { return common.FormatTraffic(max(n, 0)) }

func makeInboundSection(inbound model.Inbound) reportSection {
	name := clean(inbound.Remark, 48)
	if name == "" {
		name = fmt.Sprintf("入站 #%d", inbound.Id)
	}
	state := "已关闭"
	if inbound.Enable {
		state = "已启用"
	}
	limit := "不限额"
	if inbound.Total > 0 {
		limit = reportTraffic(inbound.Total)
	}
	expiry := "不限期"
	if inbound.ExpiryTime > 0 {
		expiry = time.UnixMilli(inbound.ExpiryTime).In(china).Format("2006-01-02 15:04")
	} else if inbound.ExpiryTime < 0 {
		if inbound.ExpiryTime >= -int64(math.MaxInt64)/int64(time.Millisecond) {
			expiry = "首连后 " + (time.Duration(-inbound.ExpiryTime) * time.Millisecond).String()
		} else {
			expiry = "首连后计时"
		}
	}
	return reportSection{Title: name, Rows: []reportRow{
		{"state", "状态", state},
		{"protocol", "协议", strings.ToUpper(string(inbound.Protocol))},
		{"port", "端口", strconv.Itoa(inbound.Port)},
		{"download", "累计下载", reportTraffic(inbound.Down)},
		{"upload", "累计上传", reportTraffic(inbound.Up)},
		{"traffic", "累计总量", reportTraffic(sumTraffic(inbound.Up, inbound.Down))},
		{"limit", "流量限额", limit},
		{"calendar", "到期时间", expiry},
	}}
}

func (s *Service) buildDailyReport(now time.Time, status *service.Status) (string, error) {
	db := s.db().WithContext(s.ctx)
	var usage struct{ Total, Active, Expired, Depleted, Download, Upload int64 }
	err := db.Model(&xray.ClientTraffic{}).Select(`COUNT(*) AS total,
		COALESCE(SUM(CASE WHEN enable THEN 1 ELSE 0 END), 0) AS active,
		COALESCE(SUM(CASE WHEN expiry_time > 0 AND expiry_time <= ? THEN 1 ELSE 0 END), 0) AS expired,
		COALESCE(SUM(CASE WHEN total > 0 AND up >= total - down THEN 1 ELSE 0 END), 0) AS depleted,
		COALESCE(SUM(down), 0) AS download, COALESCE(SUM(up), 0) AS upload`, now.UnixMilli()).Scan(&usage).Error
	if err != nil {
		return "", err
	}
	var count int64
	if err := db.Model(&model.Inbound{}).Count(&count).Error; err != nil {
		return "", err
	}
	var inbounds []model.Inbound
	if err := db.Select("id", "remark", "enable", "protocol", "port", "up", "down", "total", "expiry_time").
		Order("id ASC").Limit(20).Find(&inbounds).Error; err != nil {
		return "", err
	}
	var xrayService service.XrayService
	core := "已停止"
	if xrayService.IsXrayRunning() {
		core = "运行中"
	}
	var inboundService service.InboundService
	server := reportSection{Title: "运行总览", Rows: []reportRow{{"state", "Xray", core}}}
	if status != nil {
		if status.MetricAvailable("cpu") {
			server.Rows = append(server.Rows, reportRow{"cpu", "CPU", fmt.Sprintf("%.0f%%", status.Cpu)})
		}
		server.Rows = append(server.Rows, reportRow{"memory", "内存", percentage(status.Mem.Current, status.Mem.Total)},
			reportRow{"disk", "磁盘", percentage(status.Disk.Current, status.Disk.Total)})
		if status.MetricAvailable("uptime") {
			server.Rows = append(server.Rows, reportRow{"clock", "连续运行", fmt.Sprintf("%d 天 %d 小时", status.Uptime/86400, status.Uptime%86400/3600)})
		}
	}
	report := reportSnapshot{Sections: []reportSection{server, {Title: "用户与流量", Rows: []reportRow{
		{"users", "用户总数", strconv.FormatInt(usage.Total, 10)},
		{"online", "在线 / 启用", fmt.Sprintf("%d / %d", len(inboundService.GetOnlineClients()), usage.Active)},
		{"calendar", "已到期 / 已耗尽", fmt.Sprintf("%d / %d", usage.Expired, usage.Depleted)},
		{"download", "累计下载", reportTraffic(usage.Download)},
		{"upload", "累计上传", reportTraffic(usage.Upload)},
		{"traffic", "累计总量", reportTraffic(sumTraffic(usage.Upload, usage.Download))},
	}}}, Omitted: max(0, count-int64(len(inbounds)))}
	if quota, err := service.LocalNetworkQuota.Get(s.ctx); err == nil && !quota.StartedAt.IsZero() {
		report.Sections = append(report.Sections, quotaReportSection(quota))
	}
	for _, inbound := range inbounds {
		report.Sections = append(report.Sections, makeInboundSection(inbound))
	}
	raw, err := json.Marshal(report)
	return string(raw), err
}

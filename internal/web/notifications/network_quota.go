package notifications

import (
	"fmt"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

func quotaGB(bytes int64) string {
	return fmt.Sprintf("%.2f GB", float64(bytes)/1_000_000_000)
}

func quotaReportSection(quota service.NetworkQuotaStatus) reportSection {
	used := sumTraffic(quota.Sent, quota.Recv)
	rows := []reportRow{
		{"calendar", "账期开始", quota.StartedAt.In(china).Format("2006-01-02 15:04")},
		{"download", "公网下载", quotaGB(quota.Recv)},
		{"upload", "公网上传", quotaGB(quota.Sent)},
		{"traffic", "双向总量", quotaGB(used)},
	}
	if quota.Limit > 0 {
		rows = append(rows, reportRow{"limit", "流量上限", quotaGB(quota.Limit)},
			reportRow{"traffic", "额度已用", percentage(uint64(used), uint64(quota.Limit))})
	}
	if quota.Paused {
		rows = append(rows, reportRow{"limit", "本机入站", "全部暂停"})
	}
	return reportSection{Title: "VPS 总流量", Rows: rows}
}

func (s *Service) ScanNetworkQuota() {
	quota, err := service.LocalNetworkQuota.Get(s.ctx)
	if err != nil || !quota.Enabled || quota.Limit <= 0 || quota.StartedAt.IsZero() {
		return
	}
	s.checkNetworkQuotaWarnings(quota)
}

func (s *Service) checkNetworkQuotaWarnings(quota service.NetworkQuotaStatus) {
	prefs, err := s.Preferences(s.ctx)
	if err != nil || !enabled(prefs, quotaTraffic) {
		return
	}
	s.quotaMu.Lock()
	defer s.quotaMu.Unlock()
	if !s.quotaPeriod.Equal(quota.StartedAt) {
		s.quotaPeriod, s.quotaBands = quota.StartedAt, 0
	}
	total := sumTraffic(quota.Sent, quota.Recv)
	for index, band := range []int64{80, 90, 95, 100} {
		if total < (quota.Limit*band+99)/100 || s.quotaBands&(1<<index) != 0 {
			continue
		}
		detail := fmt.Sprintf("达到 %d%% · 已用 %s / %s", band, quotaGB(total), quotaGB(quota.Limit))
		if band == 100 && quota.Paused {
			detail += " · 本机入站已暂停"
		}
		key := fmt.Sprintf("%s|%d", quota.StartedAt.UTC().Format(time.RFC3339Nano), band)
		if err := s.record(quotaTraffic, "", detail, key, time.Now(), prefs); err == nil {
			s.quotaBands |= 1 << index
		}
	}
}

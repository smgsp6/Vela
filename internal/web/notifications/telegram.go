package notifications

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/logger"
	"gorm.io/gorm"
)

var china = time.FixedZone("UTC+8", 8*3600)
var appName = regexp.MustCompile(`^[A-Za-z0-9_]{1,64}$`)
var tokenShape = regexp.MustCompile(`^[0-9]+:[A-Za-z0-9_-]+$`)

type label struct{ Title, Icon string }

var zhLabels = map[string]label{
	"login.success": {"Vela 登录成功", "🔑"}, "login.failed": {"Vela 登录失败", "🔑"},
	"ssh.login": {"SSH 登录成功", "🔑"}, "ssh.failed": {"SSH 登录失败过多", "🚨"},
	"host.restart": {"服务器已重启", "🔄"}, "host.shutdown": {"服务器正在关机或重启", "⏻"},
	"vela.restart": {"Vela 已上线", "🟢"}, "vela.stop": {"Vela 正在停止", "🟠"},
	"xray.crash": {"Xray 异常退出", "⚠️"},
	"cpu.high":   {"CPU 占用过高", "⚠️"}, "memory.high": {"内存占用过高", "⚠️"},
	"outbound.down": {"出站已断开", "🔴"}, "outbound.up": {"出站已恢复", "🟢"},
	"inbound.down": {"入站未加载", "🔴"}, "inbound.up": {"入站已恢复加载", "🟢"},
	"node.down": {"节点已离线", "🔴"}, "node.up": {"节点已恢复在线", "🟢"},
	"tls.expiry": {"TLS 证书到期提醒", "🛡️"}, "user.expiry": {"用户到期提醒", "👤"},
	"user.traffic": {"用户流量提醒", "👤"}, "report.daily": {"运行日报", "📊"}, "backup.local": {"备份状态", "💾"},
	"quota.traffic": {"VPS 总流量提醒", "📶"},
}

type telegram struct {
	token   string
	admins  []int64
	client  *http.Client
	botMu   sync.Mutex
	botName string
	menuURL string
	app     string
}

func newTelegram(token, admins string) *telegram {
	n := &telegram{app: strings.TrimSpace(os.Getenv("VELA_TELEGRAM_MINIAPP_NAME"))}
	if !appName.MatchString(n.app) {
		n.app = ""
	}
	if tokenShape.MatchString(token) {
		n.token = token
	}
	for value := range strings.SplitSeq(admins, ",") {
		id, err := strconv.ParseInt(strings.TrimSpace(value), 10, 64)
		if err == nil && id > 0 && !slices.Contains(n.admins, id) {
			n.admins = append(n.admins, id)
		}
	}
	n.client = &http.Client{
		Timeout: 8 * time.Second,
		Transport: &http.Transport{
			DialContext:         (&net.Dialer{Timeout: 3 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
			TLSHandshakeTimeout: 4 * time.Second, IdleConnTimeout: 30 * time.Second,
			MaxIdleConns: 2, MaxIdleConnsPerHost: 2,
		},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return n
}

func (n *telegram) configured() bool { return n.token != "" && len(n.admins) > 0 }

type apiResult struct {
	OK         bool `json:"ok"`
	ErrorCode  int  `json:"error_code"`
	Parameters struct {
		RetryAfter int `json:"retry_after"`
	} `json:"parameters"`
	Result json.RawMessage `json:"result"`
}

// Transport and invalid responses have an unknown outcome for sendRichMessage.
// The Telegram API does not accept an idempotency key. Only retry explicit rejections.
func (n *telegram) call(ctx context.Context, method string, body any) (apiResult, error) {
	var result apiResult
	raw, err := json.Marshal(body)
	if err != nil {
		return result, errors.New("could not encode Telegram request")
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.telegram.org/bot"+n.token+"/"+method, bytes.NewReader(raw))
	if err != nil {
		return result, errors.New("could not build Telegram request")
	}
	request.Header.Set("Content-Type", "application/json")
	resp, err := n.client.Do(request)
	if err != nil {
		return result, errors.New("Telegram transport unavailable")
	}
	defer resp.Body.Close()
	if err := json.NewDecoder(io.LimitReader(resp.Body, 128<<10)).Decode(&result); err != nil ||
		(!result.OK && result.ErrorCode == 0) || (result.OK && resp.StatusCode != http.StatusOK) {
		return apiResult{}, errors.New("Telegram response could not be confirmed")
	}
	return result, nil
}

func (n *telegram) username(ctx context.Context) string {
	if !n.configured() {
		return ""
	}
	n.botMu.Lock()
	defer n.botMu.Unlock()
	if n.botName != "" {
		return n.botName
	}
	result, err := n.call(ctx, "getMe", struct{}{})
	if err != nil || !result.OK {
		return ""
	}
	var user struct {
		Username string `json:"username"`
	}
	if json.Unmarshal(result.Result, &user) == nil && appName.MatchString(user.Username) {
		n.botName = user.Username
	}
	return n.botName
}

func (n *telegram) link(username string, id uint64) string {
	root := "https://t.me/" + username
	if n.app != "" {
		root += "/" + n.app
	}
	return root + "?startapp=vela_notice_" + strconv.FormatUint(id, 10)
}

func (n *telegram) detailButton(ctx context.Context, id uint64) map[string]any {
	if n.app != "" {
		if username := n.username(ctx); username != "" {
			return map[string]any{"text": "查看详情", "url": n.link(username, id)}
		}
		return nil
	}
	n.botMu.Lock()
	defer n.botMu.Unlock()
	if n.menuURL == "" {
		result, err := n.call(ctx, "getChatMenuButton", struct{}{})
		var menu struct {
			Type string               `json:"type"`
			App  struct{ URL string } `json:"web_app"`
		}
		if err != nil || !result.OK || json.Unmarshal(result.Result, &menu) != nil || menu.Type != "web_app" {
			return nil
		}
		parsed, err := url.Parse(menu.App.URL)
		if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil {
			return nil
		}
		n.menuURL = parsed.String()
	}
	parsed, _ := url.Parse(n.menuURL)
	params := parsed.Query()
	params.Set("vela_notice", strconv.FormatUint(id, 10))
	parsed.RawQuery = params.Encode()
	return map[string]any{"text": "查看详情", "web_app": map[string]string{"url": parsed.String()}}
}

var reportIcons = map[string]string{
	"state": "🟢", "cpu": "⚡", "memory": "🧠", "disk": "💽", "clock": "⏱️", "users": "👥",
	"online": "🟢", "calendar": "📅", "protocol": "🔗", "port": "🎯", "download": "⬇️", "upload": "⬆️",
	"traffic": "📊", "limit": "⚠️",
}

func writeAlertLine(card *strings.Builder, name, value string) {
	if value = strings.TrimSpace(value); value != "" {
		fmt.Fprintf(card, "<br>%s：%s", name, html.EscapeString(value))
	}
}

func writeAlertFields(card *strings.Builder, row model.VelaNotice) {
	subjectLabel, detailLabel := "服务器", "详情"
	switch row.Kind {
	case inboundDown, inboundUp:
		subjectLabel = "入站"
	case "outbound.down", "outbound.up":
		subjectLabel, detailLabel = "出站", "延迟"
	case "node.down", "node.up":
		subjectLabel, detailLabel = "节点", "延迟"
	case tlsExpiry:
		subjectLabel, detailLabel = "证书域名", "到期时间"
	case userExpiry:
		subjectLabel, detailLabel = "用户", "到期时间"
	case userTraffic:
		subjectLabel, detailLabel = "用户", "已用比例"
	case backup:
		detailLabel = "结果"
	}
	writeAlertLine(card, subjectLabel, clean(row.Subject, 36))

	detail := clean(row.Detail, 160)
	switch row.Kind {
	case loginSuccess:
		writeAlertLine(card, "来源 IP", maskIP(detail))
		return
	case loginFailed, sshFailed:
		if strings.HasPrefix(detail, "5 分钟内登录失败") {
			reason, source, _ := strings.Cut(detail, " · 最近来源 ")
			writeAlertLine(card, "详情", reason)
			writeAlertLine(card, "最近来源", source)
		} else {
			writeAlertLine(card, "来源 IP", maskIP(detail))
		}
		return
	case sshLogin:
		if account, ok := strings.CutPrefix(detail, "账号 "); ok {
			account, source, _ := strings.Cut(account, " · ")
			writeAlertLine(card, "账号", account)
			writeAlertLine(card, "来源 IP", source)
			return
		}
	case inboundDown, inboundUp:
		if protocol, port, ok := strings.Cut(detail, " · "); ok {
			writeAlertLine(card, "协议", protocol)
			writeAlertLine(card, "端口", port)
			return
		}
	case "cpu.high", "memory.high":
		if usage, threshold, ok := strings.Cut(detail, " ≥ "); ok {
			writeAlertLine(card, "当前占用", usage)
			writeAlertLine(card, "告警阈值", threshold)
			return
		}
	case quotaTraffic:
		if band, ok := strings.CutPrefix(detail, "达到 "); ok {
			band, usage, _ := strings.Cut(band, " · 已用 ")
			writeAlertLine(card, "触发比例", band)
			writeAlertLine(card, "用量 / 额度", usage)
			return
		}
	}
	writeAlertLine(card, detailLabel, detail)
}

func richCard(row model.VelaNotice) string {
	l := zhLabels[row.Kind]
	var card strings.Builder
	if row.Kind != dailyReport {
		fmt.Fprintf(&card, "<p><b>%s %s</b><br>北京时间 %s",
			l.Icon, html.EscapeString(l.Title), row.CreatedAt.In(china).Format("2006-01-02 15:04:05"))
		writeAlertFields(&card, row)
		card.WriteString("</p>")
		return card.String()
	}

	fmt.Fprintf(&card, "<p><b>%s %s</b><br>北京时间 %s</p>",
		l.Icon, html.EscapeString(l.Title), row.CreatedAt.In(china).Format("2006-01-02 15:04"))
	if report, ok := parseDailyReport(row.Detail); ok {
		for index, section := range report.Sections {
			if index == 10 {
				break
			}
			fmt.Fprintf(&card, "<p><b>%s</b>", html.EscapeString(section.Title))
			for _, field := range section.Rows {
				card.WriteString("<br>")
				if icon := reportIcons[field.Icon]; icon != "" {
					card.WriteString(icon + " ")
				}
				fmt.Fprintf(&card, "%s：%s", html.EscapeString(field.Label), html.EscapeString(field.Value))
			}
			card.WriteString("</p>")
		}
		if omitted := int64(max(0, len(report.Sections)-10)) + report.Omitted; omitted > 0 {
			fmt.Fprintf(&card, "<p>另有 %d 个入站，详情见面板。</p>", omitted)
		}
		return card.String()
	}
	if row.Detail != "" {
		fmt.Fprintf(&card, "<p>📋 %s</p>", html.EscapeString(row.Detail))
	}
	return card.String()
}

func (n *telegram) send(ctx context.Context, row model.VelaNotice, admin int64) (apiResult, error) {
	payload := map[string]any{
		"chat_id": admin, "protect_content": true,
		"rich_message": map[string]string{"html": richCard(row)},
	}
	if button := n.detailButton(ctx, row.ID); button != nil {
		payload["reply_markup"] = map[string]any{"inline_keyboard": [][]map[string]any{{button}}}
	}
	return n.call(ctx, "sendRichMessage", payload)
}

func (s *Service) deliver() {
	defer s.sender.client.CloseIdleConnections()
	if !s.sender.configured() {
		return
	}
	timer := time.NewTicker(15 * time.Second)
	defer timer.Stop()
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-timer.C:
		case <-s.wake:
		}
		if s.ctx.Err() == nil {
			s.deliverBatch()
		}
	}
}

func (s *Service) deliverBatch() {
	s.deliverNotices(s.ctx, 0)
}

func (s *Service) deliverNotices(ctx context.Context, id uint64) {
	db := s.db().WithContext(ctx)
	now := time.Now().UTC()
	var deliveries []model.VelaNoticeDelivery
	query := db.Where("state = ? AND next_try <= ?", "pending", now)
	if id != 0 {
		query = query.Where("notice_id = ?", id)
	}
	if query.Order("next_try, notice_id").Limit(10).Find(&deliveries).Error != nil || len(deliveries) == 0 {
		return
	}
	for _, item := range deliveries {
		if ctx.Err() != nil {
			return
		}
		key := db.Model(&model.VelaNoticeDelivery{}).Where("notice_id = ? AND recipient = ?", item.NoticeID, item.Recipient)
		var row model.VelaNotice
		if db.First(&row, item.NoticeID).Error != nil {
			continue
		}
		prefs, err := s.Preferences(ctx)
		if err != nil {
			return
		}
		if now.Sub(row.CreatedAt) > 24*time.Hour || !slices.Contains(s.sender.admins, item.Recipient) || !slices.Contains(prefs.Telegram, row.Kind) {
			key.Update("state", "cancelled")
			continue
		}
		// A process crash between claiming and confirming leaves an uncertain
		// row; the next process never resends it behind the administrator's back.
		result := key.Session(&gorm.Session{}).Where("state = ?", "pending").Updates(map[string]any{"state": "uncertain", "attempts": item.Attempts + 1})
		if result.Error != nil || result.RowsAffected != 1 {
			continue
		}
		reply, err := s.sender.send(ctx, row, item.Recipient)
		if err != nil {
			logger.Warning("Vela Telegram notification delivery could not be confirmed")
			continue
		}
		if reply.OK {
			key.Update("state", "sent")
		} else if (reply.ErrorCode == 429 || reply.ErrorCode >= 500) && item.Attempts < 5 {
			wait := max(30*(1<<item.Attempts), min(24*3600, reply.Parameters.RetryAfter))
			key.Updates(map[string]any{"state": "pending", "next_try": now.Add(time.Duration(wait) * time.Second)})
			if reply.ErrorCode == 429 {
				return
			}
		} else {
			key.Update("state", "rejected")
		}
	}
}

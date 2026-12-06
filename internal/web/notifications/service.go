package notifications

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/eventbus"
	"github.com/mhsanaei/3x-ui/v3/internal/logger"
	"github.com/mhsanaei/3x-ui/v3/internal/util/clientip"
	"github.com/mhsanaei/3x-ui/v3/internal/web/session"
	"github.com/mhsanaei/3x-ui/v3/internal/web/websocket"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	loginSuccess = "login.success"
	loginFailed  = "login.failed"
	sshLogin     = "ssh.login"
	sshFailed    = "ssh.failed"
	inboundDown  = "inbound.down"
	inboundUp    = "inbound.up"
	hostRestart  = "host.restart"
	hostShutdown = "host.shutdown"
	velaRestart  = "vela.restart"
	velaStop     = "vela.stop"
	tlsExpiry    = "tls.expiry"
	userExpiry   = "user.expiry"
	userTraffic  = "user.traffic"
	quotaTraffic = "quota.traffic"
	dailyReport  = "report.daily"
	backup       = "backup.local"
)

var kinds = []string{
	loginSuccess, loginFailed, sshLogin, sshFailed, inboundDown, inboundUp, hostRestart, hostShutdown, velaRestart, velaStop,
	string(eventbus.EventXrayCrash), string(eventbus.EventCPUHigh), string(eventbus.EventMemoryHigh),
	string(eventbus.EventOutboundDown), string(eventbus.EventOutboundUp),
	string(eventbus.EventNodeDown), string(eventbus.EventNodeUp),
	tlsExpiry, userExpiry, userTraffic, quotaTraffic, dailyReport, backup,
}

var defaultInbox = []string{loginSuccess, loginFailed, sshLogin, sshFailed, inboundDown, inboundUp, hostRestart, hostShutdown, velaRestart, velaStop,
	string(eventbus.EventXrayCrash), string(eventbus.EventOutboundDown), string(eventbus.EventOutboundUp),
	string(eventbus.EventNodeDown), string(eventbus.EventNodeUp), tlsExpiry, userExpiry, userTraffic, quotaTraffic,
	string(eventbus.EventCPUHigh), string(eventbus.EventMemoryHigh)}

type Preferences struct {
	Inbox    []string `json:"inbox"`
	Telegram []string `json:"telegram"`
	CPU      int      `json:"cpu"`
	Memory   int      `json:"memory"`
	ReportAt string   `json:"reportAt"`
	Version  int      `json:"version,omitempty"`
}

type Service struct {
	inboxWake   chan struct{}
	onChange    func()
	ctx         context.Context
	sender      *telegram
	db          func() *gorm.DB
	host        string
	wake        chan struct{}
	probeMu     sync.Mutex
	prefsMu     sync.Mutex
	prefs       *Preferences
	failureMu   sync.Mutex
	failures    map[string]loginFailureWindow
	inboundMu   sync.Mutex
	inbounds    map[int]inboundObservation
	quotaMu     sync.Mutex
	quotaPeriod time.Time
	quotaBands  uint8
}

func New(ctx context.Context, onChange func()) *Service {
	token, admins := session.TelegramSettings()
	host := clean(os.Getenv("VELA_NOTIFICATION_NAME"), 36)
	if host == "" {
		host = "Vela"
	}
	return &Service{ctx: ctx, onChange: onChange, sender: newTelegram(token, admins), db: database.GetDB, host: host, wake: make(chan struct{}, 1), inboxWake: make(chan struct{}, 1)}
}

func validPrefs(p Preferences) bool {
	validList := func(list []string) bool {
		if len(list) > len(kinds) {
			return false
		}
		seen := make(map[string]bool, len(list))
		for _, kind := range list {
			if seen[kind] || !slices.Contains(kinds, kind) {
				return false
			}
			seen[kind] = true
		}
		return true
	}
	_, err := time.Parse("15:04", p.ReportAt)
	return err == nil && p.CPU >= 1 && p.CPU <= 100 && p.Memory >= 1 && p.Memory <= 100 &&
		p.Inbox != nil && p.Telegram != nil && validList(p.Inbox) && validList(p.Telegram)
}

func (s *Service) Preferences(ctx context.Context) (Preferences, error) {
	s.prefsMu.Lock()
	defer s.prefsMu.Unlock()
	if s.prefs != nil {
		return *s.prefs, nil
	}
	p := Preferences{Inbox: slices.Clone(defaultInbox), Telegram: []string{}, CPU: 80, Memory: 80, ReportAt: "08:30", Version: 1}
	row := model.VelaNoticeSetting{}
	err := s.db().WithContext(ctx).Take(&row, "key = ?", "preferences").Error
	switch err {
	case nil:
		p.Version = 0
		if err := json.Unmarshal([]byte(row.Value), &p); err != nil || !validPrefs(p) {
			return Preferences{}, fmt.Errorf("invalid stored notification preferences")
		}
		if p.Version == 0 {
			for _, kind := range []string{sshFailed, inboundDown, inboundUp, hostShutdown, velaStop, quotaTraffic} {
				if !slices.Contains(p.Inbox, kind) {
					p.Inbox = append(p.Inbox, kind)
				}
			}
			p.Version = 1
		}
	case gorm.ErrRecordNotFound:
		// Keep push opt-in. The upstream bot used a different recipient list.
	default:
		return Preferences{}, err
	}
	s.prefs = &p
	return p, nil
}

func (s *Service) SavePreferences(ctx context.Context, p Preferences) error {
	s.prefsMu.Lock()
	defer s.prefsMu.Unlock()
	p.Version = 1
	value, err := json.Marshal(p)
	if err != nil {
		return err
	}
	if err := s.db().WithContext(ctx).Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "key"}}, DoUpdates: clause.AssignmentColumns([]string{"value"}),
	}).Create(&model.VelaNoticeSetting{Key: "preferences", Value: string(value)}).Error; err != nil {
		return err
	}
	s.prefs = &p
	return nil
}

func clean(raw string, limit int) string {
	s := strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return ' '
		}
		return r
	}, raw)), " ")
	if chars := []rune(s); len(chars) > limit {
		return string(chars[:limit-1]) + "…"
	}
	return s
}

func digestNotice(kind, dedup string) string {
	hash := sha256.Sum256([]byte(kind + "\x00" + dedup))
	return hex.EncodeToString(hash[:])
}

func (s *Service) recorded(kind, dedup string) bool {
	var count int64
	return s.db().WithContext(s.ctx).Model(&model.VelaNotice{}).
		Where("dedup = ?", digestNotice(kind, dedup)).Count(&count).Error == nil && count > 0
}

func (s *Service) record(kind, subject, detail, dedup string, at time.Time, p Preferences) error {
	_, err := s.recordNotice(kind, subject, detail, dedup, at, p)
	return err
}

func (s *Service) recordNotice(kind, subject, detail, dedup string, at time.Time, p Preferences) (uint64, error) {
	id, err := s.storeNotice(kind, subject, detail, dedup, at, p, true)
	if !slices.Contains(p.Inbox, kind) {
		return 0, err
	}
	return id, err
}

func (s *Service) storeNotice(kind, subject, detail, dedup string, at time.Time, p Preferences, wakePush bool) (uint64, error) {
	inbox, push := slices.Contains(p.Inbox, kind), slices.Contains(p.Telegram, kind) && s.sender.configured()
	if !inbox && !push {
		return 0, nil
	}
	// Reports use compact structured data with individually cleaned fields.
	if kind != dailyReport {
		detail = clean(detail, 160)
	}
	row := model.VelaNotice{
		Kind: kind, InInbox: inbox, Subject: clean(subject, 48), Detail: detail, Dedup: digestNotice(kind, dedup), CreatedAt: at.UTC(),
	}
	if row.Subject == "" {
		row.Subject = s.host
	}
	inserted := false
	err := s.db().WithContext(s.ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "dedup"}}, DoNothing: true}).Create(&row)
		if result.Error != nil || result.RowsAffected == 0 {
			return result.Error
		}
		inserted = true
		if !push {
			return nil
		}
		deliveries := make([]model.VelaNoticeDelivery, 0, len(s.sender.admins))
		for _, admin := range s.sender.admins {
			deliveries = append(deliveries, model.VelaNoticeDelivery{NoticeID: row.ID, Recipient: admin, State: "pending", NextTry: at.UTC()})
		}
		return tx.Create(&deliveries).Error
	})
	if err == nil && inserted && inbox {
		select {
		case s.inboxWake <- struct{}{}:
		default:
		}
	}
	if err == nil && inserted && push && wakePush {
		select {
		case s.wake <- struct{}{}:
		default:
		}
	}
	if err != nil || !inserted {
		return 0, err
	}
	return row.ID, nil
}

// Login records Mini App authentication without sending on the request path.
// It returns the ID only when the event created a new inbox message.
func (s *Service) Login(address string, accepted bool) uint64 {
	status := "fail"
	if accepted {
		status = "success"
	}
	return s.event(eventbus.Event{
		Type:      eventbus.EventLoginAttempt,
		Data:      &eventbus.LoginEventData{IP: address, Status: status},
		Timestamp: time.Now(),
	})
}

func (s *Service) event(e eventbus.Event) uint64 {
	p, err := s.Preferences(s.ctx)
	if err != nil {
		return 0
	}
	kind, subject, detail := string(e.Type), "", ""
	at := e.Timestamp
	if at.IsZero() {
		at = time.Now()
	}
	slot := strconv.FormatInt(at.Unix()/60, 10)
	source := e.Source
	switch e.Type {
	case eventbus.EventLoginAttempt:
		data, _ := e.Data.(*eventbus.LoginEventData)
		if data == nil {
			return 0
		}
		kind = loginFailed
		if data.Status == "success" {
			kind = loginSuccess
		}
		subject = s.host
		slot = at.UTC().Truncate(time.Minute).Format(time.RFC3339)
		if ip, ok := clientip.Parse(data.IP); ok && ip.Zone() == "" && ip.IsGlobalUnicast() {
			detail = ip.String()
		}
		if kind == loginFailed {
			id, err := s.recordLoginFailure(kind, detail, "", at, p)
			if err != nil && s.ctx.Err() == nil {
				logger.Warning("Vela login warning could not be recorded")
			}
			return id
		}
		source = maskIP(detail)
	case eventbus.EventCPUHigh, eventbus.EventMemoryHigh:
		data, _ := e.Data.(*eventbus.SystemMetricData)
		if data == nil {
			return 0
		}
		threshold := p.CPU
		if e.Type == eventbus.EventMemoryHigh {
			threshold = p.Memory
		}
		if data.Percent < float64(threshold) {
			return 0
		}
		slot = strconv.FormatInt(at.Unix()/1800, 10)
		detail = fmt.Sprintf("%.0f%% ≥ %d%%", data.Percent, threshold)
	case eventbus.EventOutboundDown, eventbus.EventOutboundUp:
		subject = e.Source
		if data, _ := e.Data.(*eventbus.OutboundHealthData); data != nil && data.Delay > 0 {
			detail = fmt.Sprintf("%d ms", data.Delay)
		}
	case eventbus.EventNodeDown, eventbus.EventNodeUp:
		subject = e.Source
		if data, _ := e.Data.(*eventbus.NodeHealthData); data != nil {
			source = strconv.Itoa(data.NodeId)
			if data.LatencyMs > 0 {
				detail = fmt.Sprintf("%d ms", data.LatencyMs)
			}
		}
	case eventbus.EventXrayCrash:
		// Process errors may contain config data or credentials.
	default:
		return 0
	}
	id, err := s.recordNotice(kind, subject, detail, source+"|"+slot, at, p)
	if err != nil && s.ctx.Err() == nil {
		logger.Warning("Vela notification event could not be recorded")
	}
	return id
}

func (s *Service) Wants(kind eventbus.EventType) bool {
	p, err := s.Preferences(s.ctx)
	return err == nil && (slices.Contains(p.Inbox, string(kind)) ||
		s.sender.configured() && slices.Contains(p.Telegram, string(kind)))
}

func (s *Service) Start(bus *eventbus.Bus) {
	bus.Subscribe("vela-notifications", func(e eventbus.Event) { s.event(e) })
	go s.deliver()
	go s.signalInbox()
	go s.watchSSHNotices()
}

func (s *Service) signalInbox() {
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-s.inboxWake:
		}
		if s.ctx.Err() != nil {
			return
		}
		websocket.BroadcastInvalidate("vela-notifications")
	}
}

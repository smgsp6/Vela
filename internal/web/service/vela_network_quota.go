package service

import (
	"context"
	"errors"
	"math"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/amneziawgkern"
	"github.com/mhsanaei/3x-ui/v3/internal/amneziawgnet"
	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/inboundpause"
	"github.com/mhsanaei/3x-ui/v3/internal/mtproto"
	"github.com/mhsanaei/3x-ui/v3/internal/tuic"
	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
	"gorm.io/gorm"
)

const quotaCheckpoint = 5 * time.Second

var quotaZone = time.FixedZone("UTC+8", 8*3600)
var LocalNetworkQuota = &NetworkQuotaService{read: readQuotaSample, apply: applyNetworkQuotaPause}

type NetworkQuotaService struct {
	mu        sync.Mutex
	db        *gorm.DB
	row       model.VelaNetworkQuota
	lastSaved time.Time
	available bool
	problem   string
	retry     bool
	dirty     bool
	read      func() (quotaSample, error)
	apply     func(bool) error
}

type quotaSample struct {
	boot, name string
	ifIndex    int
	sent, recv int64
}

type NetworkQuotaSettings = entity.NetworkQuotaSettings
type NetworkQuotaStatus = entity.NetworkQuotaStatus

func networkQuotaSettings(row model.VelaNetworkQuota) NetworkQuotaSettings {
	return NetworkQuotaSettings{Enabled: row.Enabled, Limit: row.Limit, ResetDay: row.ResetDay, ResetTime: row.ResetTime}
}

func readQuotaSample() (quotaSample, error) {
	boot, err := os.ReadFile("/proc/sys/kernel/random/boot_id")
	if err != nil || len(boot) == 0 {
		return quotaSample{}, errNetworkUnavailable
	}
	var svc ServerService
	reader := svc.trafficReader()
	interfaces, err := reader.interfaces()
	if err != nil {
		return quotaSample{}, err
	}
	routes, err := reader.routes(interfaces)
	if err != nil {
		return quotaSample{}, err
	}
	name, err := chooseNetworkDefaultRoute(routes, interfaces)
	if err != nil {
		return quotaSample{}, err
	}
	counters, err := reader.counters()
	if err != nil {
		return quotaSample{}, err
	}
	countersForInterface, err := selectNetworkTraffic(networkTrafficConfig{mode: "auto"}, counters, interfaces, name)
	if err != nil {
		return quotaSample{}, err
	}
	var index int
	for _, iface := range interfaces {
		if iface.Name == name {
			index = iface.Index
			break
		}
	}
	return quotaSample{
		boot: strings.TrimSpace(string(boot)), name: name, ifIndex: index,
		sent: int64(min(countersForInterface.sent, math.MaxInt64)),
		recv: int64(min(countersForInterface.recv, math.MaxInt64)),
	}, nil
}

func quotaPeriod(now time.Time, day int, clock string) string {
	if day == 0 {
		return ""
	}
	at := now.In(quotaZone)
	wall, _ := time.Parse("15:04", clock)
	makeBoundary := func(month time.Time) time.Time {
		lastDay := time.Date(month.Year(), month.Month()+1, 0, 0, 0, 0, 0, quotaZone).Day()
		return time.Date(month.Year(), month.Month(), min(day, lastDay), wall.Hour(), wall.Minute(), 0, 0, quotaZone)
	}
	month := time.Date(at.Year(), at.Month(), 1, 0, 0, 0, 0, quotaZone)
	boundary := makeBoundary(month)
	if at.Before(boundary) {
		boundary = makeBoundary(month.AddDate(0, -1, 0))
	}
	return boundary.Format(time.RFC3339)
}

func addQuotaBytes(a, b int64) int64 {
	return a + min(b, math.MaxInt64-a)
}

func updateQuotaSample(row *model.VelaNetworkQuota, sample quotaSample) {
	// Old versions sampled only when the limit was enabled. An old disabled row
	// starts from a new baseline so an untracked interval is never billed.
	if (row.Metering || row.Enabled) && row.BootID != "" {
		switch {
		case row.BootID != sample.boot:
			row.Sent = addQuotaBytes(row.Sent, sample.sent)
			row.Recv = addQuotaBytes(row.Recv, sample.recv)
		case row.Interface == sample.name && row.IfIndex == sample.ifIndex:
			delta := func(value, previous int64) int64 {
				if value < previous {
					return value
				}
				return value - previous
			}
			row.Sent = addQuotaBytes(row.Sent, delta(sample.sent, row.RawSent))
			row.Recv = addQuotaBytes(row.Recv, delta(sample.recv, row.RawRecv))
		}
	}
	row.Metering = true
	row.BootID, row.Interface, row.IfIndex = sample.boot, sample.name, sample.ifIndex
	row.RawSent, row.RawRecv = sample.sent, sample.recv
}

func (s *NetworkQuotaService) load(ctx context.Context) error {
	db := database.GetDB()
	if s.db == db && db != nil {
		return nil
	}
	if db == nil {
		return errors.New("Vela 数据库不可用")
	}
	row := model.VelaNetworkQuota{ID: 1, ResetTime: "00:00"}
	if err := db.WithContext(ctx).First(&row, 1).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	s.db, s.row, s.lastSaved = db, row, time.Time{}
	s.available = false
	s.retry = false
	s.dirty = false
	inboundpause.Set(row.Paused)
	return nil
}

func (s *NetworkQuotaService) persist(ctx context.Context, row model.VelaNetworkQuota, now time.Time) error {
	if err := s.db.WithContext(ctx).Save(&row).Error; err != nil {
		return err
	}
	s.row, s.lastSaved = row, now
	s.dirty = false
	return nil
}

func (s *NetworkQuotaService) transition(paused bool) error {
	err := s.apply(paused)
	s.retry = err != nil && paused
	s.problem = ""
	if err != nil {
		if paused {
			s.problem = "入站暂停尚未完成，正在重试。"
		} else {
			s.problem = "入站恢复失败，请检查 Xray 配置后重试。"
		}
	}
	return err
}

func (s *NetworkQuotaService) tick(ctx context.Context, now time.Time, startup bool) error {
	if err := s.load(ctx); err != nil {
		return err
	}
	next := s.row
	if startup && next.Paused {
		inboundpause.Set(true)
		stopQuotaSidecars()
	}
	sample, err := s.read()
	s.available = err == nil
	if err != nil {
		if s.retry {
			_ = s.transition(true)
		}
		return nil
	}
	updateQuotaSample(&next, sample)
	if next.StartedAt.IsZero() {
		next.StartedAt = now
	}
	period := quotaPeriod(now, next.ResetDay, next.ResetTime)
	reset := period != "" && next.Period != "" && next.Period != period
	if reset {
		next.Period, next.StartedAt = period, now
		next.Sent, next.Recv, next.Paused = 0, 0, false
	}
	if next.Enabled && next.Limit > 0 && addQuotaBytes(next.Sent, next.Recv) >= next.Limit {
		next.Paused = true
	}
	changed := next.Paused != s.row.Paused
	s.dirty = s.dirty || next != s.row
	if startup || reset || changed || !s.row.Metering || s.dirty && now.Sub(s.lastSaved) >= quotaCheckpoint {
		if err := s.persist(ctx, next, now); err != nil {
			if next.Paused {
				_ = s.transition(true)
			}
			return err
		}
	} else {
		s.row = next
	}
	if startup {
		inboundpause.Set(next.Paused)
		if next.Paused && changed {
			stopQuotaSidecars()
		}
		return nil
	}
	if changed || s.retry {
		if err := s.transition(next.Paused); err != nil && !next.Paused {
			next.Paused = true
			_ = s.transition(true)
			s.problem = "入站恢复失败，请检查 Xray 配置后重试。"
			return errors.Join(err, s.persist(ctx, next, now))
		}
	}
	return nil
}

func (s *NetworkQuotaService) Tick(ctx context.Context, startup bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.tick(ctx, time.Now(), startup)
}

func (s *NetworkQuotaService) Checkpoint(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil || !s.row.Metering {
		return nil
	}
	row := s.row
	if sample, err := s.read(); err == nil {
		updateQuotaSample(&row, sample)
	}
	if row.Enabled && row.Limit > 0 && addQuotaBytes(row.Sent, row.Recv) >= row.Limit {
		row.Paused = true
	}
	return s.persist(ctx, row, time.Now())
}

func (s *NetworkQuotaService) snapshot() NetworkQuotaStatus {
	return NetworkQuotaStatus{
		NetworkQuotaSettings: networkQuotaSettings(s.row), Paused: s.row.Paused || inboundpause.Active(),
		Available: s.available, Interface: s.row.Interface, Sent: s.row.Sent, Recv: s.row.Recv,
		StartedAt: s.row.StartedAt, Problem: s.problem,
	}
}

func (s *NetworkQuotaService) Get(ctx context.Context) (NetworkQuotaStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.load(ctx); err != nil {
		return NetworkQuotaStatus{}, err
	}
	return s.snapshot(), nil
}

func (s *NetworkQuotaService) Change(ctx context.Context, action string, settings NetworkQuotaSettings) (NetworkQuotaStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	if err := s.tick(ctx, now, false); err != nil {
		return s.snapshot(), err
	}
	next := s.row
	switch action {
	case "configure":
		if settings.ResetDay < 0 || settings.ResetDay > 31 || settings.Limit < 0 || settings.Limit > 1_000_000_000_000_000 ||
			settings.Enabled && settings.Limit == 0 {
			return s.snapshot(), errors.New("请填写有效的总流量上限和每月重置日期")
		}
		if _, err := time.Parse("15:04", settings.ResetTime); err != nil {
			return s.snapshot(), errors.New("请填写有效的北京时间")
		}
		if settings.Enabled && !next.Enabled && !s.available {
			return s.snapshot(), errors.New("暂时无法读取公网网卡，请稍后再试")
		}
		next.Enabled, next.Limit = settings.Enabled, settings.Limit
		next.ResetDay, next.ResetTime = settings.ResetDay, settings.ResetTime
		next.Period = quotaPeriod(now, next.ResetDay, next.ResetTime)
		if next.Enabled && addQuotaBytes(next.Sent, next.Recv) >= next.Limit {
			next.Paused = true
		}
	case "reset":
		if !s.available {
			return s.snapshot(), errors.New("暂时无法读取公网网卡，未重置总用量")
		}
		next.Sent, next.Recv, next.StartedAt = 0, 0, now
	case "resume":
		if !next.Paused {
			return s.snapshot(), nil
		}
		if next.Enabled && (!s.available || addQuotaBytes(next.Sent, next.Recv) >= next.Limit) {
			return s.snapshot(), errors.New("请先恢复网卡统计、重置用量或提高上限")
		}
		next.Paused = false
	default:
		return s.snapshot(), errors.New("无法识别的总流量操作")
	}
	if next.Paused != s.row.Paused {
		if next.Paused {
			if err := s.persist(ctx, next, now); err != nil {
				return s.snapshot(), err
			}
			err := s.transition(true)
			return s.snapshot(), err
		}
		if err := s.transition(false); err != nil {
			_ = s.apply(true)
			return s.snapshot(), err
		}
		if err := s.persist(ctx, next, now); err != nil {
			_ = s.transition(true)
			return s.snapshot(), err
		}
		return s.snapshot(), nil
	}
	return s.snapshotAfterSave(ctx, next, now)
}

func (s *NetworkQuotaService) snapshotAfterSave(ctx context.Context, row model.VelaNetworkQuota, now time.Time) (NetworkQuotaStatus, error) {
	err := s.persist(ctx, row, now)
	return s.snapshot(), err
}

func applyNetworkQuotaPause(paused bool) error {
	inboundpause.Set(paused)
	var xray XrayService
	if paused {
		stopQuotaSidecars()
	}
	err := xray.RestartXray(true)
	if err == nil {
		err = waitForQuotaXray(&xray)
	}
	if err != nil {
		if paused {
			stopErr := xray.StopXray()
			if stopErr != nil && !errors.Is(stopErr, ErrXrayNotRunning) {
				return errors.Join(err, stopErr)
			}
		}
		return err
	}
	return nil
}

func waitForQuotaXray(engine *XrayService) error {
	port := engine.GetXrayAPIPort()
	deadline := time.Now().Add(2 * time.Second)
	for port > 0 && time.Now().Before(deadline) && engine.IsXrayRunning() {
		connection, err := net.DialTimeout("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)), 100*time.Millisecond)
		if err == nil {
			connection.Close()
			return nil
		}
		time.Sleep(30 * time.Millisecond)
	}
	return errors.New("Xray 管理端口未恢复，请检查 Xray 状态")
}

func stopQuotaSidecars() {
	mtproto.GetManager().StopAll()
	tuic.GetManager().StopAll()
	amneziawgnet.GetManager().StopAll()
	// Reconcile also removes interfaces recorded by an earlier process.
	amneziawgkern.GetManager().Reconcile(nil)
}

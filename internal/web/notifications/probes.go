package notifications

import (
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/pem"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/config"
	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/logger"
	"github.com/mhsanaei/3x-ui/v3/internal/web/nodecert"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func maskIP(address string) string {
	if host, _, err := net.SplitHostPort(address); err == nil {
		address = host
	}
	ip := net.ParseIP(address)
	if ip == nil {
		return ""
	}
	if v4 := ip.To4(); v4 != nil {
		return fmt.Sprintf("%d.%d.%d.*", v4[0], v4[1], v4[2])
	}
	return fmt.Sprintf("%x:%x::/32", uint16(ip[0])<<8|uint16(ip[1]), uint16(ip[2])<<8|uint16(ip[3]))
}

func enabled(p Preferences, kind string) bool {
	return slices.Contains(p.Inbox, kind) || slices.Contains(p.Telegram, kind)
}

// Startup compares the kernel boot identity with the previous panel run.
func (s *Service) Startup() {
	db := s.db().WithContext(s.ctx)
	content, _ := os.ReadFile("/proc/sys/kernel/random/boot_id")
	digest := sha256.Sum256(content)
	boot := hex.EncodeToString(digest[:])
	var previous model.VelaNoticeSetting
	err := db.Take(&previous, "key = ?", "lastBoot").Error
	if err != nil && err != gorm.ErrRecordNotFound {
		return
	}
	if err := db.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "key"}}, DoUpdates: clause.AssignmentColumns([]string{"value"})}).
		Create(&model.VelaNoticeSetting{Key: "lastBoot", Value: boot}).Error; err != nil || previous.Value == "" {
		return
	}
	p, err := s.Preferences(s.ctx)
	if err != nil {
		return
	}
	at := time.Now()
	kind, key := velaRestart, strconv.FormatInt(at.UnixNano(), 10)
	if len(content) > 0 && previous.Value != boot {
		kind, key = hostRestart, boot
	}
	_ = s.record(kind, "", "", key, at, p)
}

func warningBand(expiry, now time.Time, steps ...int) string {
	days := int(expiry.Sub(now).Hours() / 24)
	if !expiry.After(now) {
		return "expired"
	}
	for _, step := range steps {
		if days < step {
			return strconv.Itoa(step)
		}
	}
	return ""
}

func panelCertificate() (nodecert.Certificate, bool) {
	var settings service.SettingService
	path, err := settings.GetCertFile()
	if err != nil || path == "" {
		return nodecert.Certificate{}, false
	}
	file, err := os.Open(path)
	if err != nil {
		return nodecert.Certificate{}, false
	}
	defer file.Close()
	if info, err := file.Stat(); err != nil || !info.Mode().IsRegular() {
		return nodecert.Certificate{}, false
	}
	data, err := io.ReadAll(io.LimitReader(file, 1<<20))
	if err != nil {
		return nodecert.Certificate{}, false
	}
	for len(data) > 0 {
		block, rest := pem.Decode(data)
		if block == nil {
			break
		}
		data = rest
		if block.Type != "CERTIFICATE" {
			continue
		}
		leaf, err := x509.ParseCertificate(block.Bytes)
		if err != nil {
			break
		}
		return nodecert.Certificate{Domain: "Vela HTTPS", ExpiresAt: leaf.NotAfter}, true
	}
	return nodecert.Certificate{}, false
}

func (s *Service) ScanLimits(certs *nodecert.Store) {
	p, err := s.Preferences(s.ctx)
	if err != nil {
		return
	}
	now := time.Now()
	if enabled(p, tlsExpiry) {
		list, _ := certs.List()
		if panel, ok := panelCertificate(); ok {
			list = append(list, panel)
		}
		for _, cert := range list {
			if cert.ExpiresAt.IsZero() {
				continue
			}
			band := warningBand(cert.ExpiresAt, now, 1, 3, 7, 14, 30)
			if band == "" {
				continue
			}
			if band == "expired" {
				band += now.In(china).Format("2006-01-02")
			}
			_ = s.record(tlsExpiry, cert.Domain, cert.ExpiresAt.In(china).Format("2006-01-02 15:04")+"（北京时间）", cert.Domain+cert.ExpiresAt.String()+band, now, p)
		}
	}
	if enabled(p, userExpiry) || enabled(p, userTraffic) {
		s.scanUsers(p, now)
	}
}

func (s *Service) scanUsers(p Preferences, now time.Time) {
	db := s.db().WithContext(s.ctx)
	var rows []xray.ClientTraffic
	week := now.AddDate(0, 0, 7).UnixMilli()
	query := db.Model(&xray.ClientTraffic{}).Select("id", "expiry_time", "total", "up", "down", "enable").
		Where("(expiry_time > ? AND expiry_time < ?) OR (total > 0 AND up + down >= total * 0.90)", now.AddDate(0, 0, -1).UnixMilli(), week)
	query.FindInBatches(&rows, 250, func(_ *gorm.DB, _ int) error {
		for _, row := range rows {
			user := fmt.Sprintf("#%d", row.Id)
			if row.ExpiryTime > 0 {
				expiry := time.UnixMilli(row.ExpiryTime)
				band := warningBand(expiry, now, 1, 3, 7)
				if band != "" {
					_ = s.record(userExpiry, user, expiry.In(china).Format("2006-01-02 15:04")+"（北京时间）", user+expiry.String()+band, now, p)
				}
			}
			if row.Total <= 0 {
				continue
			}
			percentage := 100 * (float64(row.Up) + float64(row.Down)) / float64(row.Total)
			if percentage >= 90 {
				band := "90"
				if percentage >= 100 {
					band = "100"
				}
				_ = s.record(userTraffic, user, fmt.Sprintf("%.0f%%", percentage), user+"|"+now.In(china).Format("2006-01")+"|"+band, now, p)
			}
		}
		return nil
	})
}

func (s *Service) Scheduled(status func() *service.Status) {
	s.probeMu.Lock()
	defer s.probeMu.Unlock()
	p, err := s.Preferences(s.ctx)
	if err != nil {
		return
	}
	now := time.Now()
	local := now.In(china)
	if local.Format("15:04") < p.ReportAt {
		return
	}
	day := local.Format("2006-01-02")
	if enabled(p, dailyReport) && !s.recorded(dailyReport, day) {
		if detail, err := s.buildDailyReport(now, status()); err == nil {
			_ = s.record(dailyReport, "", detail, day, now, p)
		}
	}
	if enabled(p, backup) {
		s.backup(p, now, day)
	}
}

func (s *Service) backup(p Preferences, now time.Time, day string) {
	dir := filepath.Join(config.GetDBFolderPath(), "vela-notification-backups")
	if err := os.Mkdir(dir, 0700); err != nil && !os.IsExist(err) {
		return
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return
	}
	stamp := model.VelaNoticeSetting{Key: "backupDay", Value: day}
	var previous model.VelaNoticeSetting
	if s.db().WithContext(s.ctx).Take(&previous, "key = ?", stamp.Key).Error == nil && previous.Value == day {
		return
	}
	var server service.ServerService
	data, err := server.GetDb()
	extension := ".db"
	if database.IsPostgres() {
		extension = ".dump"
	}
	path := filepath.Join(dir, "vela-"+day+extension)
	if err == nil && len(data) > 0 {
		var file *os.File
		file, err = os.CreateTemp(dir, "pending-")
		if err == nil {
			temp := file.Name()
			defer os.Remove(temp)
			if _, err = file.Write(data); err == nil {
				err = file.Sync()
			}
			closeErr := file.Close()
			if err == nil {
				err = closeErr
			}
			if err == nil {
				err = os.Rename(temp, path)
			}
		}
	} else if err == nil {
		err = fmt.Errorf("empty backup")
	}
	result := "本机数据库备份完成"
	if err != nil {
		result = "本机数据库备份失败"
	}
	if s.record(backup, "", result, day, now, p) != nil {
		return
	}
	if s.db().WithContext(s.ctx).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "key"}}, DoUpdates: clause.AssignmentColumns([]string{"value"})}).Create(&stamp).Error != nil {
		return
	}
	matches, _ := filepath.Glob(filepath.Join(dir, "vela-????-??-??"+extension))
	for _, match := range matches {
		date := strings.TrimPrefix(strings.TrimSuffix(filepath.Base(match), extension), "vela-")
		if date < now.In(china).AddDate(0, 0, -14).Format("2006-01-02") {
			_ = os.Remove(match)
		}
	}
}

func (s *Service) Prune() {
	db := s.db().WithContext(s.ctx)
	older := time.Now().AddDate(0, 0, -90)
	err := db.Transaction(func(tx *gorm.DB) error {
		expired := tx.Model(&model.VelaNotice{}).Select("id").Where("created_at < ?", older)
		if err := tx.Where("notice_id IN (?)", expired).Delete(&model.VelaNoticeDelivery{}).Error; err != nil {
			return err
		}
		if err := tx.Where("notice_id IN (?)", expired).Delete(&model.VelaNoticeRead{}).Error; err != nil {
			return err
		}
		return tx.Where("created_at < ?", older).Delete(&model.VelaNotice{}).Error
	})
	if err != nil && s.ctx.Err() == nil {
		logger.Warning("Vela notifications retention cleanup failed")
	}
}

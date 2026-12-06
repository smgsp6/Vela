package session

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gin-contrib/sessions"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
)

const telegramSessionKey = "TELEGRAM_SESSION"
const telegramSessionTTL = 8 * time.Hour

func TelegramSettings() (token, adminIDs string) {
	return strings.TrimSpace(os.Getenv("VELA_TELEGRAM_BOT_TOKEN")),
		strings.TrimSpace(os.Getenv("VELA_TELEGRAM_ADMIN_IDS"))
}

func TelegramAdminAllowed(id int64) bool {
	token, admins := TelegramSettings()
	return token != "" && id > 0 && slices.ContainsFunc(strings.Split(admins, ","), func(entry string) bool {
		return strings.TrimSpace(entry) == strconv.FormatInt(id, 10)
	})
}

func telegramSessionDigest(token string) string {
	botToken, _ := TelegramSettings()
	mac := hmac.New(sha256.New, []byte(botToken))
	mac.Write([]byte("admin-session:" + token))
	return hex.EncodeToString(mac.Sum(nil))
}

func SetTelegramLoginUser(c *gin.Context, user *model.User, telegramID int64, launch [sha256.Size]byte, expires, now time.Time) (bool, error) {
	db := database.GetDB()
	if db == nil {
		return false, http.ErrServerClosed
	}
	var random [32]byte
	if _, err := rand.Read(random[:]); err != nil {
		return false, err
	}
	token := base64.RawURLEncoding.EncodeToString(random[:])
	record := model.TelegramAdminSession{
		Digest: telegramSessionDigest(token), TelegramID: telegramID,
		PanelID: user.Id, ExpiresAt: now.Add(telegramSessionTTL).Unix(),
	}
	accepted, err := persistTelegramLogin(db.WithContext(c.Request.Context()), record, hex.EncodeToString(launch[:]), expires, now)
	if err != nil || !accepted {
		return false, err
	}

	s := sessions.Default(c)
	s.Set(telegramSessionKey, token)
	path := c.GetString("base_path")
	if path == "" {
		path = "/"
	}
	s.Options(sessions.Options{
		Path: path, MaxAge: int(telegramSessionTTL / time.Second),
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode,
	})
	return true, SetLoginUser(c, user)
}

func persistTelegramLogin(db *gorm.DB, record model.TelegramAdminSession, digest string, expires, now time.Time) (bool, error) {
	var accepted bool
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("expires_at <= ?", now.Unix()).Delete(&model.TelegramLaunch{}).Error; err != nil {
			return err
		}
		if err := tx.Where("expires_at <= ?", now.Unix()).Delete(&model.TelegramAdminSession{}).Error; err != nil {
			return err
		}
		insert := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&model.TelegramLaunch{
			Digest: digest, ExpiresAt: expires.Unix(),
		})
		if insert.Error != nil || insert.RowsAffected == 0 {
			return insert.Error
		}
		accepted = true
		return tx.Create(&record).Error
	})
	return accepted && err == nil, err
}

func loginSourceAllowed(db *gorm.DB, token string, panelID int, now time.Time) bool {
	if len(token) != 43 || db == nil {
		return false
	}
	var record model.TelegramAdminSession
	err := db.Where("digest = ? AND panel_id = ? AND expires_at > ?", telegramSessionDigest(token), panelID, now.Unix()).Take(&record).Error
	return err == nil && TelegramAdminAllowed(record.TelegramID)
}

func revokeTelegramSession(db *gorm.DB, token string) error {
	if token == "" {
		return nil
	}
	if db == nil {
		return http.ErrServerClosed
	}
	return db.Delete(&model.TelegramAdminSession{}, "digest = ?", telegramSessionDigest(token)).Error
}

// NotificationViewerID is available after the panel session middleware authenticates.
func NotificationViewerID(c *gin.Context) int64 {
	user := GetLoginUser(c)
	if user == nil {
		return 0
	}
	if token, _ := sessions.Default(c).Get(telegramSessionKey).(string); token != "" {
		var record model.TelegramAdminSession
		if database.GetDB().WithContext(c.Request.Context()).Where("digest = ? AND panel_id = ? AND expires_at > ?",
			telegramSessionDigest(token), user.Id, time.Now().Unix()).Take(&record).Error == nil &&
			TelegramAdminAllowed(record.TelegramID) {
			return record.TelegramID
		}
		return 0
	}
	return -int64(user.Id)
}

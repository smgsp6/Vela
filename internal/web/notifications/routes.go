package notifications

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/session"
	"gorm.io/gorm"
)

type entry struct {
	ID        uint64    `json:"id"`
	Kind      string    `json:"kind"`
	Subject   string    `json:"subject"`
	Detail    string    `json:"detail"`
	CreatedAt time.Time `json:"createdAt"`
	Read      bool      `json:"read"`
}

func loginDetail(kind, detail string, preview bool) string {
	if kind != loginSuccess && kind != loginFailed {
		return detail
	}
	// App 35/36 may already have recorded a masked loopback address.
	if strings.HasPrefix(detail, "127.") || detail == "0:0::/32" {
		return ""
	}
	if preview {
		if masked := maskIP(detail); masked != "" {
			return masked
		}
	}
	return detail
}

func write(c *gin.Context, obj any, err error) {
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "obj": obj})
}

func (s *Service) Routes(api *gin.RouterGroup) {
	g := api.Group("/vela-notifications", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		if _, isToken := c.Get("api_token_scope"); isToken {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
		viewer := session.NotificationViewerID(c)
		if viewer == 0 {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
		c.Set("vela_notice_viewer", viewer)
		c.Next()
	})
	g.GET("/preferences", s.getPreferences)
	g.POST("/preferences", s.savePreferences)
	g.GET("/inbox", s.inbox)
	g.GET("/inbox/:id", s.detail)
	g.POST("/inbox/read-all", s.readAll)
	g.POST("/inbox/delete-all", s.deleteAllInbox)
	g.POST("/inbox/:id/read", s.markRead)
	g.POST("/inbox/:id/delete", s.deleteInboxItem)
}

func (s *Service) getPreferences(c *gin.Context) {
	p, err := s.Preferences(c.Request.Context())
	write(c, gin.H{"preferences": p, "configured": s.sender.configured()}, err)
}

func (s *Service) savePreferences(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
	var p Preferences
	if c.ShouldBindJSON(&p) != nil || !validPrefs(p) {
		c.JSON(http.StatusBadRequest, gin.H{"success": false})
		return
	}
	err := s.SavePreferences(c.Request.Context(), p)
	if err == nil && s.onChange != nil {
		s.onChange()
	}
	write(c, p, err)
}

func (s *Service) inbox(c *gin.Context) {
	viewer := c.GetInt64("vela_notice_viewer")
	db := s.db().WithContext(c.Request.Context())
	q := db.Model(&model.VelaNotice{}).Where("in_inbox = ?", true).Where("NOT EXISTS (?)",
		db.Model(&model.VelaNoticeRead{}).Select("1").Where("notice_id = vela_notices.id AND viewer_id = ? AND deleted = ?", viewer, true))
	var unread int64
	if err := q.Session(&gorm.Session{}).Where("NOT EXISTS (?)", db.Model(&model.VelaNoticeRead{}).Select("1").
		Where("notice_id = vela_notices.id AND viewer_id = ?", viewer)).Count(&unread).Error; err != nil {
		write(c, nil, err)
		return
	}
	if c.Query("count") == "1" {
		write(c, gin.H{"unread": unread}, nil)
		return
	}
	if cursor, err := strconv.ParseUint(c.Query("before"), 10, 63); err == nil && cursor != 0 {
		q = q.Where("id < ?", cursor)
	}
	rows := []entry{}
	err := q.Select(`vela_notices.id, kind, subject, CASE WHEN kind = 'report.daily' THEN '' ELSE detail END AS detail, created_at,
		CASE WHEN seen.notice_id IS NULL THEN FALSE ELSE TRUE END AS read`).
		Joins("LEFT JOIN vela_notice_reads AS seen ON seen.notice_id = vela_notices.id AND seen.viewer_id = ?", viewer).
		Order("vela_notices.id DESC").Limit(41).Scan(&rows).Error
	hasMore := len(rows) > 40
	if hasMore {
		rows = rows[:40]
	}
	for i := range rows {
		rows[i].Detail = loginDetail(rows[i].Kind, rows[i].Detail, true)
	}
	write(c, gin.H{"unread": unread, "items": rows, "hasMore": hasMore}, err)
}

func (s *Service) detail(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 63)
	if err != nil || id == 0 {
		c.Status(http.StatusNotFound)
		return
	}
	db := s.db().WithContext(c.Request.Context())
	var row model.VelaNotice
	hidden := db.Model(&model.VelaNoticeRead{}).Select("1").
		Where("notice_id = vela_notices.id AND viewer_id = ? AND deleted = ?", c.GetInt64("vela_notice_viewer"), true)
	if err := db.Where("NOT EXISTS (?)", hidden).First(&row, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.Status(http.StatusNotFound)
			return
		}
		write(c, nil, err)
		return
	}
	write(c, entry{ID: row.ID, Kind: row.Kind, Subject: row.Subject, Detail: loginDetail(row.Kind, row.Detail, false), CreatedAt: row.CreatedAt}, nil)
}

func (s *Service) deleteInboxItem(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 63)
	if err != nil || id == 0 {
		c.Status(http.StatusNotFound)
		return
	}
	db := s.db().WithContext(c.Request.Context())
	result := db.Exec(`INSERT INTO vela_notice_reads (notice_id, viewer_id, deleted)
		SELECT id, ?, ? FROM vela_notices WHERE id = ? AND in_inbox = ?
		ON CONFLICT (notice_id, viewer_id) DO UPDATE SET deleted = excluded.deleted`,
		c.GetInt64("vela_notice_viewer"), true, id, true)
	if result.Error == nil && result.RowsAffected == 0 {
		c.Status(http.StatusNotFound)
		return
	}
	if result.Error == nil {
		select {
		case s.inboxWake <- struct{}{}:
		default:
		}
	}
	write(c, nil, result.Error)
}

func (s *Service) deleteAllInbox(c *gin.Context) {
	cursor, err := strconv.ParseUint(c.Query("through"), 10, 63)
	if err != nil || cursor == 0 {
		c.Status(http.StatusBadRequest)
		return
	}
	db := s.db().WithContext(c.Request.Context())
	err = db.Exec(`INSERT INTO vela_notice_reads (notice_id, viewer_id, deleted)
		SELECT id, ?, ? FROM vela_notices WHERE in_inbox = ? AND id <= ?
		ON CONFLICT (notice_id, viewer_id) DO UPDATE SET deleted = excluded.deleted`,
		c.GetInt64("vela_notice_viewer"), true, true, cursor).Error
	if err == nil {
		select {
		case s.inboxWake <- struct{}{}:
		default:
		}
	}
	write(c, nil, err)
}

func (s *Service) markRead(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 63)
	if err != nil || id == 0 {
		c.Status(http.StatusNotFound)
		return
	}
	db := s.db().WithContext(c.Request.Context())
	err = db.Exec("INSERT INTO vela_notice_reads (notice_id, viewer_id) SELECT id, ? FROM vela_notices WHERE id = ? ON CONFLICT (notice_id, viewer_id) DO NOTHING",
		c.GetInt64("vela_notice_viewer"), id).Error
	write(c, nil, err)
}

func (s *Service) readAll(c *gin.Context) {
	cursor, err := strconv.ParseUint(c.Query("through"), 10, 63)
	if err != nil || cursor == 0 {
		c.Status(http.StatusBadRequest)
		return
	}
	db := s.db().WithContext(c.Request.Context())
	err = db.Exec("INSERT INTO vela_notice_reads (notice_id, viewer_id) SELECT id, ? FROM vela_notices WHERE in_inbox = ? AND id <= ? ON CONFLICT (notice_id, viewer_id) DO NOTHING",
		c.GetInt64("vela_notice_viewer"), true, cursor).Error
	write(c, nil, err)
}

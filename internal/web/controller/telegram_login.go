package controller

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/mhsanaei/3x-ui/v3/internal/util/clientip"
	"github.com/mhsanaei/3x-ui/v3/internal/web/session"
)

const telegramLoginMaxAge = 5 * time.Minute

var notificationStart = regexp.MustCompile(`^vela_notice_[1-9][0-9]{0,15}$`)

func loginNoticeIP(c *gin.Context) string {
	return telegramClientIP(c, trustedProxyCIDRs(), os.Getenv("VELA_TRUST_CLOUDFLARE_TUNNEL") == "1")
}

func telegramClientIP(c *gin.Context, trusted string, trustTunnel bool) string {
	peer, ok := clientip.Parse(c.Request.RemoteAddr)
	// Only the installer-selected loopback Tunnel may vouch for this header.
	if trustTunnel && ok && peer.IsLoopback() && clientip.Trusted(peer, trusted) {
		if values := c.Request.Header.Values("CF-Connecting-IP"); len(values) == 1 {
			if ip, err := netip.ParseAddr(strings.TrimSpace(values[0])); err == nil && ip.Zone() == "" &&
				ip.Unmap().IsGlobalUnicast() && !clientip.Trusted(ip, trusted) {
				return ip.Unmap().String()
			}
		}
	}
	address := clientip.Resolve(c.Request.RemoteAddr, c.GetHeader("X-Real-IP"), c.GetHeader("X-Forwarded-For"), trusted)
	if ip, ok := clientip.Parse(address); ok && ip.Zone() == "" && ip.IsGlobalUnicast() && !clientip.Trusted(ip, trusted) {
		return ip.String()
	}
	return ""
}

func verifyTelegramLaunch(raw, botToken string, now time.Time) (id int64, digest [sha256.Size]byte, expires time.Time, ok bool) {
	if raw == "" || len(raw) > 8192 {
		return
	}
	values, err := url.ParseQuery(raw)
	if err != nil || botToken == "" {
		return
	}
	hash, err := hex.DecodeString(values.Get("hash"))
	if err != nil || len(hash) != sha256.Size {
		return
	}
	fields := make([]string, 0, len(values))
	for key, entries := range values {
		if len(entries) != 1 || strings.ContainsAny(key, "\r\n=") || strings.ContainsAny(entries[0], "\r\n") {
			return
		}
		if key != "hash" {
			fields = append(fields, key+"="+entries[0])
		}
	}
	slices.Sort(fields)
	secret := hmac.New(sha256.New, []byte("WebAppData"))
	secret.Write([]byte(botToken))
	check := hmac.New(sha256.New, secret.Sum(nil))
	check.Write([]byte(strings.Join(fields, "\n")))
	if !hmac.Equal(hash, check.Sum(nil)) {
		return
	}
	date, err := strconv.ParseInt(values.Get("auth_date"), 10, 64)
	if err != nil {
		return
	}
	issued := time.Unix(date, 0)
	expires = issued.Add(telegramLoginMaxAge)
	if issued.After(now.Add(time.Minute)) || !now.Before(expires) {
		return
	}
	var user struct {
		ID int64 `json:"id"`
	}
	if err := json.Unmarshal([]byte(values.Get("user")), &user); err != nil || user.ID <= 0 {
		return
	}
	return user.ID, [sha256.Size]byte(hash), expires, true
}

func (a *IndexController) telegramLogin(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	refuse := func() { c.JSON(http.StatusUnauthorized, gin.H{"success": false}) }
	notice := func(ok bool) uint64 {
		if a.NoticeLogin != nil {
			return a.NoticeLogin(loginNoticeIP(c), ok)
		}
		return 0
	}
	token, adminIDs := session.TelegramSettings()
	if token == "" || adminIDs == "" {
		refuse()
		return
	}
	var form struct {
		InitData string `json:"initData"`
	}
	if err := c.ShouldBindJSON(&form); err != nil || form.InitData == "" {
		refuse()
		return
	}
	now := time.Now()
	id, digest, expires, ok := verifyTelegramLaunch(form.InitData, token, now)
	if !ok {
		notice(false)
		refuse()
		return
	}
	if !session.TelegramAdminAllowed(id) {
		notice(false)
		refuse()
		return
	}
	user, err := a.userService.GetFirstUser()
	if err != nil {
		refuse()
		return
	}
	accepted, err := session.SetTelegramLoginUser(c, user, id, digest, expires, now)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false})
		return
	}
	if !accepted {
		notice(false)
		refuse()
		return
	}
	// Following a notification must not create another login notification.
	fields, _ := url.ParseQuery(form.InitData)
	result := gin.H{"success": true}
	if !notificationStart.MatchString(fields.Get("start_param")) {
		if id := notice(true); id != 0 {
			result["loginNoticeId"] = id
		}
	}
	c.JSON(http.StatusOK, result)
}

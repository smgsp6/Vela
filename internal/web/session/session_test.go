package session

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"

	"github.com/gin-contrib/sessions"
	"github.com/gin-contrib/sessions/cookie"
	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func TestSetLoginUserStoresOnlyUserID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(sessions.Sessions(sessionCookieName, cookie.NewStore([]byte("01234567890123456789012345678901"))))
	router.GET("/", func(c *gin.Context) {
		if err := SetLoginUser(c, &model.User{Id: 7, Username: "admin", Password: "hash"}); err != nil {
			t.Fatal(err)
		}
		got := sessions.Default(c).Get(loginUserKey)
		if got != 7 {
			t.Fatalf("stored session payload = %#v, want user id only", got)
		}
		c.Status(http.StatusNoContent)
	})

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusNoContent)
	}
}

func TestSessionUserIDSupportsLegacyUserPayload(t *testing.T) {
	id, ok := sessionUserID(model.User{Id: 11, Username: "admin", Password: "hash"})
	if !ok || id != 11 {
		t.Fatalf("legacy session payload resolved to (%d, %v), want (11, true)", id, ok)
	}
	id, ok = sessionUserID(&model.User{Id: 12, Username: "admin", Password: "hash"})
	if !ok || id != 12 {
		t.Fatalf("legacy pointer session payload resolved to (%d, %v), want (12, true)", id, ok)
	}
}

// Anyone can fetch an anonymous session with its CSRF token and plant that cookie in a
// browser from a sibling host; the token must not survive the login it was planted for.
func TestSetLoginUserReplacesThePreLoginCSRFToken(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(sessions.Sessions(sessionCookieName, cookie.NewStore([]byte("01234567890123456789012345678901"))))
	var planted, afterLogin string
	router.GET("/csrf", func(c *gin.Context) {
		planted, _ = EnsureCSRFToken(c)
		c.Status(http.StatusNoContent)
	})
	router.GET("/login", func(c *gin.Context) {
		if err := SetLoginUser(c, &model.User{Id: 7}); err != nil {
			t.Fatal(err)
		}
		afterLogin, _ = EnsureCSRFToken(c)
		c.Status(http.StatusNoContent)
	})
	first := httptest.NewRecorder()
	router.ServeHTTP(first, httptest.NewRequest(http.MethodGet, "/csrf", nil))
	req := httptest.NewRequest(http.MethodGet, "/login", nil)
	for _, cookie := range first.Result().Cookies() {
		req.AddCookie(cookie)
	}
	router.ServeHTTP(httptest.NewRecorder(), req)
	if planted == "" || afterLogin == "" || afterLogin == planted {
		t.Fatalf("CSRF token before login %q, after login %q; want a fresh token", planted, afterLogin)
	}
}

func TestTelegramLoginReplayExpiryAndRevocation(t *testing.T) {
	t.Setenv("VELA_TELEGRAM_BOT_TOKEN", "synthetic-test-token")
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "4242, 4243")
	path := t.TempDir() + "/telegram.db"
	db, err := gorm.Open(sqlite.Open(path))
	if err != nil {
		t.Fatal(err)
	}
	if err := db.AutoMigrate(&model.TelegramLaunch{}, &model.TelegramAdminSession{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	token := "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	session := model.TelegramAdminSession{
		Digest: telegramSessionDigest(token), TelegramID: 4242, PanelID: 7,
		ExpiresAt: now.Add(telegramSessionTTL).Unix(),
	}
	expires := now.Add(time.Minute)
	if accepted, err := persistTelegramLogin(db, session, "signed-launch", expires, now); !accepted || err != nil {
		t.Fatalf("first login = %v, %v", accepted, err)
	}

	connection, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	if err := connection.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = gorm.Open(sqlite.Open(path))
	if err != nil {
		t.Fatal(err)
	}
	if accepted, err := persistTelegramLogin(db, session, "signed-launch", expires, now); accepted || err != nil {
		t.Fatalf("replayed login after reopening database = %v, %v", accepted, err)
	}
	if loginSourceAllowed(db, "", 7, now) || loginSourceAllowed(db, token, 8, now) {
		t.Fatal("accepted a password session or mismatched panel account")
	}
	if !loginSourceAllowed(db, token, 7, now.Add(8*time.Hour-time.Second)) || loginSourceAllowed(db, token, 7, now.Add(8*time.Hour)) {
		t.Fatal("Telegram session did not expire at the eight-hour deadline")
	}
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "4243")
	if loginSourceAllowed(db, token, 7, now) {
		t.Fatal("Telegram session survived administrator removal")
	}
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "4242")
	if err := revokeTelegramSession(db, token); err != nil {
		t.Fatal(err)
	}
	if loginSourceAllowed(db, token, 7, now) {
		t.Fatal("Telegram session survived logout")
	}
	if accepted, err := persistTelegramLogin(db, session, "signed-launch", expires, now); accepted || err != nil {
		t.Fatalf("replayed login after logout = %v, %v", accepted, err)
	}
}

func TestPasswordSessionIsRejectedEvenWithoutTelegramConfiguration(t *testing.T) {
	t.Setenv("VELA_TELEGRAM_BOT_TOKEN", "")
	t.Setenv("VELA_TELEGRAM_ADMIN_IDS", "")
	if loginSourceAllowed(nil, "", 7, time.Now()) {
		t.Fatal("a session without a verified Telegram token was accepted")
	}
}

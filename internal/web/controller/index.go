package controller

import (
	"net/http"

	"github.com/mhsanaei/3x-ui/v3/internal/logger"
	"github.com/mhsanaei/3x-ui/v3/internal/web/middleware"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service/panel"
	"github.com/mhsanaei/3x-ui/v3/internal/web/session"

	"github.com/gin-gonic/gin"
)

// IndexController handles the main index and login-related routes.
type IndexController struct {
	BaseController

	userService panel.UserService
	NoticeLogin func(address string, accepted bool) uint64
}

// NewIndexController creates a new IndexController and initializes its routes.
func NewIndexController(g *gin.RouterGroup) *IndexController {
	a := &IndexController{}
	a.initRouter(g)
	return a
}

// initRouter sets up the routes for the Telegram entry, login and logout.
func (a *IndexController) initRouter(g *gin.RouterGroup) {
	g.GET("/", a.index)
	g.GET("/csrf-token", a.csrfToken)

	g.POST("/telegram-login", telegramLoginRateLimit(), middleware.MaxBodyBytes(16<<10), middleware.CSRFMiddleware(getRemoteIp), a.telegramLogin)
	g.POST("/logout", middleware.CSRFMiddleware(getRemoteIp), a.logout)
}

// Every launch starts a new Telegram authentication flow.
func (a *IndexController) index(c *gin.Context) {
	serveDistPage(c, "login.html")
}

func (a *IndexController) logout(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	user := session.GetLoginUser(c)
	if user != nil {
		logger.Infof("logged out successfully: username=%q", user.Username)
	}
	if err := session.ClearSession(c); err != nil {
		logger.Warning("Unable to clear session on logout:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"success": false})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true})
}

// csrfToken returns the session CSRF token. Public — the login page
// needs a token before authenticating.
func (a *IndexController) csrfToken(c *gin.Context) {
	token, err := session.EnsureCSRFToken(c)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "msg": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "obj": token})
}

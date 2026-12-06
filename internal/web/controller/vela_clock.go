package controller

import (
	"net"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

func velaLocalSession(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	peer, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
	if _, token := c.Get("api_token_scope"); token || (c.Request.TLS == nil && !net.ParseIP(peer).IsLoopback()) {
		c.AbortWithStatus(http.StatusForbidden)
	}
}

func registerLocalClock(server *gin.RouterGroup) {
	server.GET("/velaClock", velaLocalSession, func(c *gin.Context) {
		jsonObj(c, service.LocalClockStatus(c.Request.Context()), nil)
	})
	server.POST("/velaClock", velaLocalSession, func(c *gin.Context) {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512)
		var action service.ClockAction
		if err := c.ShouldBindJSON(&action); err != nil {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		if err := service.ChangeLocalClock(c.Request.Context(), action); err != nil {
			jsonObj(c, nil, err)
			return
		}
		jsonObj(c, service.LocalClockStatus(c.Request.Context()), nil)
	})
}

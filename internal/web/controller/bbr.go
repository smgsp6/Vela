package controller

import (
	"errors"
	"net"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

func registerBBR(server *gin.RouterGroup) {
	sessionOnly := func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		peer, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
		if c.GetString("api_token_scope") != "" || (c.Request.TLS == nil && !net.ParseIP(peer).IsLoopback()) {
			c.AbortWithStatus(403)
		}
	}
	server.GET("/velaBbr", sessionOnly, func(c *gin.Context) {
		state, err := service.LocalBBRStatus()
		jsonObj(c, state, err)
	})
	server.POST("/velaBbr", sessionOnly, func(c *gin.Context) {
		if c.Request.URL.RawQuery != "" {
			jsonObj(c, nil, errors.New("BBR 只支持管理当前 VPS"))
			return
		}
		state, err := service.EnableLocalBBR()
		jsonObj(c, state, err)
	})
}

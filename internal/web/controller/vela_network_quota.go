package controller

import (
	"net/http"
	"net/url"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

func registerNetworkQuota(server *gin.RouterGroup) {
	server.GET("/velaNetworkQuota", handleNetworkQuota)
	server.POST("/velaNetworkQuota", handleNetworkQuota)
}

func handleNetworkQuota(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	params, err := url.ParseQuery(c.Request.URL.RawQuery)
	if err != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	values, scoped := params["nodeId"]
	if _, token := c.Get("api_token_scope"); token {
		// A peer can administer this meter only. It cannot forward to another node.
		if scoped || c.Request.TLS == nil || c.GetString("api_token_scope") != model.ApiScopeNodeAdmin {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
	} else {
		velaLocalSession(c)
		if c.IsAborted() {
			return
		}
	}

	var change *entity.NetworkQuotaChange
	if c.Request.Method == http.MethodPost {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512)
		change = &entity.NetworkQuotaChange{}
		if err := c.ShouldBindJSON(change); err != nil {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		switch change.Action {
		case "configure", "reset", "resume":
		default:
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
	}

	ctx := c.Request.Context()
	if scoped {
		if len(values) != 1 {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		id, err := strconv.Atoi(values[0])
		if err != nil || id < 1 {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		node, err := (&service.NodeService{}).GetById(id)
		if err != nil || !node.Enable {
			c.JSON(http.StatusNotFound, gin.H{"success": false, "msg": I18nWeb(c, "velaQuota.nodeUnavailable")})
			return
		}
		manager := runtime.GetManager()
		if manager != nil {
			if remote, err := manager.RemoteFor(node); err == nil {
				if status, err := remote.NetworkQuota(ctx, change); err == nil {
					jsonObj(c, status, nil)
					return
				}
			}
		}
		c.JSON(http.StatusBadGateway, gin.H{"success": false, "msg": I18nWeb(c, "velaQuota.remoteUnavailable")})
		return
	}
	if change == nil {
		status, err := service.LocalNetworkQuota.Get(ctx)
		jsonObj(c, status, err)
		return
	}
	status, err := service.LocalNetworkQuota.Change(ctx, change.Action, change.Settings)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"success": false, "msg": err.Error(), "obj": status})
		return
	}
	jsonObj(c, status, nil)
}

package controller

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/nodecert"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

func registerNodeCertificates(g *gin.RouterGroup, ctx context.Context, store *nodecert.Store) {
	var nodes service.NodeService

	target := func(c *gin.Context) (*runtime.Remote, error) {
		raw := c.Query("nodeId")
		if raw == "" {
			return nil, nil
		}
		scope := c.GetString("api_token_scope")
		if scope != "" && scope != model.ApiScopeAdmin {
			return nil, errors.New("该令牌仅允许访问本机证书")
		}
		id, err := strconv.Atoi(raw)
		if err != nil || id <= 0 {
			return nil, errors.New("无效的节点")
		}
		node, err := nodes.GetById(id)
		if err != nil || node == nil || !node.Enable {
			return nil, errors.New("节点不存在或未启用")
		}
		if node.Scheme != "https" || node.TlsVerifyMode == "skip" {
			return nil, errors.New("证书管理要求使用验证身份的 HTTPS 节点")
		}
		manager := runtime.GetManager()
		if manager == nil {
			return nil, errors.New("节点服务尚未就绪")
		}
		return manager.RemoteFor(node)
	}

	g.GET("/nodeCertificates", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		remote, err := target(c)
		if err != nil {
			jsonObj(c, nil, err)
			return
		}
		if remote == nil {
			list, err := store.Inventory(c.Request.Context())
			jsonObj(c, list, err)
			return
		}
		list, err := remote.ListNodeCertificates(c.Request.Context())
		if err != nil {
			err = errors.New("无法读取远端证书，请确认节点已升级至支持证书管理的 Vela")
		}
		jsonObj(c, list, err)
	})
	g.POST("/nodeCertificates", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		remote, err := target(c)
		if err != nil {
			jsonMsg(c, "", err)
			return
		}
		peer, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
		if c.Request.TLS == nil && !net.ParseIP(peer).IsLoopback() {
			jsonMsg(c, "", errors.New("请通过 HTTPS 或本机 Tunnel 申请证书"))
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
		var req nodecert.Request
		if err := c.ShouldBindJSON(&req); err != nil {
			jsonMsg(c, "", errors.New("证书申请参数无效"))
			return
		}
		switch req.Action {
		case "verify":
			scope := c.GetString("api_token_scope")
			if (scope != "" && (scope != model.ApiScopeNodeAdmin || c.Request.TLS == nil)) ||
				req.Method != "" || req.ZoneID != "" || req.Token != "" {
				jsonObj(c, nil, errors.New("核对入站证书需要管理员权限及有效的 HTTPS"))
				return
			}
			if remote != nil {
				result, err := remote.VerifyNodeCertificate(c.Request.Context(), req.Domain, req.Source)
				if err != nil {
					err = errors.New("无法核对远端入站证书，请检查节点版本及连接")
				}
				jsonObj(c, result, err)
				return
			}
			result, err := store.CheckLoaded(c.Request.Context(), req.Domain, req.Source)
			jsonObj(c, result, err)
		case "renew":
			if req.Source != "" || req.Method != "" || req.ZoneID != "" || req.Token != "" {
				jsonObj(c, nil, errors.New("续签使用已保存的验证方式"))
				return
			}
			if remote == nil {
				result, err := store.CheckRenewal(ctx, req.Domain)
				jsonObj(c, result, err)
				return
			}
			result, err := remote.RenewNodeCertificate(c.Request.Context(), req.Domain)
			if err != nil {
				err = errors.New("远端未接受续签，请检查节点版本和证书状态")
			}
			jsonObj(c, result, err)
		case "":
			if remote == nil {
				jsonMsg(c, "已提交证书申请", store.Start(ctx, req))
				return
			}
			// Older nodes ignore the optional method but reject empty DNS credentials.
			if err := remote.RequestNodeCertificate(c.Request.Context(), req); err != nil {
				jsonMsg(c, "", errors.New("远端未接受申请，请检查域名或公网 IP、验证方式、远端版本和证书状态"))
				return
			}
			jsonMsg(c, "已提交证书申请", nil)
		default:
			jsonObj(c, nil, errors.New("证书操作无效"))
		}
	})
}

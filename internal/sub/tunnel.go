package sub

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// TunnelSubscriptionFallback forwards only routes registered by the live
// subscription router. Panel routes are resolved before this fallback.
func (s *Server) TunnelSubscriptionFallback() func(http.ResponseWriter, *http.Request) bool {
	if s.httpServer == nil {
		return func(http.ResponseWriter, *http.Request) bool { return false }
	}
	engine := s.httpServer.Handler.(*gin.Engine)
	return tunnelSubscriptionFallback(engine)
}

func tunnelSubscriptionFallback(engine *gin.Engine) func(http.ResponseWriter, *http.Request) bool {
	type route struct {
		method, prefix, suffix string
		asset                  bool
	}
	var routes []route
	for _, registered := range engine.Routes() {
		if registered.Method != http.MethodGet && registered.Method != http.MethodHead {
			continue
		}
		if prefix, suffix, ok := strings.Cut(registered.Path, ":subid"); ok {
			routes = append(routes, route{registered.Method, prefix, suffix, false})
		} else if prefix, ok := strings.CutSuffix(registered.Path, "/*filepath"); ok {
			routes = append(routes, route{registered.Method, prefix + "/", "", true})
		}
	}
	return func(w http.ResponseWriter, r *http.Request) bool {
		for _, route := range routes {
			if r.Method != route.method {
				continue
			}
			rest, ok := strings.CutPrefix(r.URL.Path, route.prefix)
			if !ok || rest == "" {
				continue
			}
			if !route.asset {
				id, ok := strings.CutSuffix(rest, route.suffix)
				if !ok || id == "" || strings.Contains(id, "/") {
					continue
				}
			}
			engine.ServeHTTP(w, r)
			return true
		}
		return false
	}
}

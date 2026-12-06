package controller

import (
	"net/http"
	"net/netip"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/mhsanaei/3x-ui/v3/internal/util/clientip"
)

const (
	telegramLoginRequests   = 16
	telegramLoginWindow     = time.Minute
	telegramLoginMaxSources = 4096
)

type telegramLoginLimiter struct {
	mu        sync.Mutex
	hits      map[netip.Addr][]time.Time
	nextSweep time.Time
}

// retryAfter records a request when its source is under the rolling limit.
func (l *telegramLoginLimiter) retryAfter(source netip.Addr, now time.Time) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()

	cutoff := now.Add(-telegramLoginWindow)
	if !now.Before(l.nextSweep) {
		for key, hits := range l.hits {
			if !hits[len(hits)-1].After(cutoff) {
				delete(l.hits, key)
			}
		}
		l.nextSweep = now.Add(telegramLoginWindow)
	}

	hits := l.hits[source]
	// A flood of new addresses must not evict active counters.
	if len(hits) == 0 && len(l.hits) >= telegramLoginMaxSources {
		return l.nextSweep.Sub(now)
	}
	for len(hits) > 0 && !hits[0].After(cutoff) {
		hits = hits[1:]
	}
	if len(hits) >= telegramLoginRequests {
		return hits[0].Add(telegramLoginWindow).Sub(now)
	}
	l.hits[source] = append(hits, now)
	return 0
}

func telegramLoginRateLimit() gin.HandlerFunc {
	limiter := telegramLoginLimiter{hits: make(map[netip.Addr][]time.Time)}
	// Load the proxy configuration at router startup, before handling requests.
	trusted := trustedProxyCIDRs()
	trustTunnel := os.Getenv("VELA_TRUST_CLOUDFLARE_TUNNEL") == "1"
	return func(c *gin.Context) {
		ip, ok := clientip.Parse(telegramClientIP(c, trusted, trustTunnel))
		if !ok {
			ip, _ = clientip.Parse(c.Request.RemoteAddr)
		}
		if ip.Is6() {
			ip = netip.PrefixFrom(ip.WithZone(""), 64).Masked().Addr()
		}
		if retry := limiter.retryAfter(ip, time.Now()); retry > 0 {
			seconds := (retry + time.Second - 1) / time.Second
			c.Header("Cache-Control", "no-store")
			c.Header("Retry-After", strconv.FormatInt(int64(seconds), 10))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"success": false})
			return
		}
		c.Next()
	}
}

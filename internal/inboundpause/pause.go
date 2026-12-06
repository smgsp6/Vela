package inboundpause

import (
	"errors"
	"sync"
	"sync/atomic"
)

var ErrPaused = errors.New("本机入站已因 VPS 总流量限制暂停")
var active atomic.Bool
var mutation sync.RWMutex

func Active() bool { return active.Load() }
func Set(paused bool) {
	mutation.Lock()
	defer mutation.Unlock()
	active.Store(paused)
}

func WithEnabled(apply func() error) error {
	mutation.RLock()
	defer mutation.RUnlock()
	if Active() {
		return ErrPaused
	}
	return apply()
}

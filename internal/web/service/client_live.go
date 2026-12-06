package service

import (
	"sync/atomic"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

const clientLiveLease = 3 * time.Second

type NodeClientPresence struct {
	Reachable bool     `json:"reachable"`
	Online    []string `json:"online,omitempty"`
	Active    []string `json:"active"`
}

type NodeClientLiveView struct {
	Nodes  map[int]NodeClientPresence `json:"nodes"`
	Speeds []runtime.ClientLiveRate   `json:"speeds"`
}

type clientLiveValue[T any] struct {
	value T
	at    time.Time
}

type clientLiveFeed[T any] struct {
	requestedUntil atomic.Int64
	latest         atomic.Pointer[clientLiveValue[T]]
}

func (f *clientLiveFeed[T]) requested() bool {
	return time.Now().UnixNano() < f.requestedUntil.Load()
}

func (f *clientLiveFeed[T]) publish(value T) {
	f.latest.Store(&clientLiveValue[T]{value: value, at: time.Now()})
}

func (f *clientLiveFeed[T]) read() *clientLiveValue[T] {
	f.requestedUntil.Store(time.Now().Add(clientLiveLease).UnixNano())
	if current := f.latest.Load(); current != nil && time.Since(current.at) < clientLiveLease {
		return current
	}
	return nil
}

var localClientLive clientLiveFeed[runtime.ClientLiveSample]
var nodesClientLive clientLiveFeed[NodeClientLiveView]

func LocalClientLiveRequested() bool { return localClientLive.requested() }
func NodesClientLiveRequested() bool { return nodesClientLive.requested() }

func ReadLocalClientLive() runtime.ClientLiveSample {
	if current := localClientLive.read(); current != nil {
		return current.value
	}
	return runtime.NewClientLiveSample()
}

func ReadNodesClientLive() *NodeClientLiveView {
	if current := nodesClientLive.read(); current != nil {
		return &current.value
	}
	return nil
}

func PublishNodesClientLive(view NodeClientLiveView) { nodesClientLive.publish(view) }

func PublishLocalClientLive(clients []*xray.ClientTraffic, elapsed time.Duration) {
	sample := runtime.NewClientLiveSample()
	sample.Ready = true
	if p := currentXrayProcess(); p != nil && p.IsRunning() {
		sample.Online = p.GetLocalOnlineClients()
		sample.Active = p.GetLocalActiveInbounds()
		if elapsed > 0 {
			for _, client := range clients {
				if client == nil || client.Up+client.Down <= 0 {
					continue
				}
				sample.Speeds = append(sample.Speeds, runtime.ClientLiveRate{
					Email: client.Email, Up: int64(float64(client.Up) / elapsed.Seconds()),
					Down: int64(float64(client.Down) / elapsed.Seconds()),
				})
			}
		}
	}
	localClientLive.publish(sample)
}

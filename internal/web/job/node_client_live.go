package job

import (
	"context"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

type slowClientSample struct {
	deltas    []*xray.ClientTraffic
	sampled   time.Time
	supported bool
	tags      map[string]string
}

type clientLiveSupport struct {
	retryAt time.Time
	latest  *runtime.ClientLiveSample
	misses  int
}

// Sidecar protocols retain the accounting job's speed data. The fast sampler
// uses the local Xray counters and covers nodes whose synced inbounds use them.
func isXrayClientSnapshot(snapshot *runtime.TrafficSnapshot) bool {
	if snapshot == nil || len(snapshot.Inbounds) == 0 {
		return false
	}
	for _, inbound := range snapshot.Inbounds {
		if inbound == nil {
			continue
		}
		switch inbound.Protocol {
		case model.VLESS, model.VMESS, model.Trojan, model.Shadowsocks:
		default:
			return false
		}
	}
	return true
}

// RunClientLive is read-only and only runs while the users page renews its
// lease. The accounting job owns the node list and supplies legacy rates.
func (j *NodeTrafficSyncJob) RunClientLive() {
	if !service.NodesClientLiveRequested() || !j.liveRunning.TryLock() {
		return
	}
	defer j.liveRunning.Unlock()
	nodes := j.liveNodes.Load()
	manager := runtime.GetManager()
	if nodes == nil || manager == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 850*time.Millisecond)
	defer cancel()
	now := time.Now()
	next := make(map[int]clientLiveSupport)
	var mu sync.Mutex
	var wg sync.WaitGroup
	workers := make(chan struct{}, 8)
	for _, node := range *nodes {
		if !node.Enable {
			continue
		}
		prior := j.liveNodeSupport[node.Id]
		j.clientSpeedMu.Lock()
		eligible := j.slowClientSpeeds[node.Id].supported
		j.clientSpeedMu.Unlock()
		if !eligible || now.Before(prior.retryAt) {
			mu.Lock()
			next[node.Id] = prior
			mu.Unlock()
			continue
		}
		wg.Go(func() {
			select {
			case workers <- struct{}{}:
				defer func() { <-workers }()
			case <-ctx.Done():
				return
			}
			remote, err := manager.RemoteFor(node)
			var sample *runtime.ClientLiveSample
			if err == nil {
				sample, err = remote.FetchClientLive(ctx)
			}
			state := updateClientLiveSupport(prior, sample, err, now)
			mu.Lock()
			next[node.Id] = state
			mu.Unlock()
		})
	}
	wg.Wait()
	j.liveNodeSupport = next
	service.PublishNodesClientLive(j.clientLiveView(*nodes, next, now))
}

func updateClientLiveSupport(prior clientLiveSupport, sample *runtime.ClientLiveSample, err error, now time.Time) clientLiveSupport {
	if err != nil {
		prior.misses++
		if prior.latest == nil {
			prior.retryAt = now.Add(5 * time.Second)
		}
		return prior
	}
	if sample == nil {
		return clientLiveSupport{retryAt: now.Add(time.Minute)}
	}
	return clientLiveSupport{latest: sample}
}

func (j *NodeTrafficSyncJob) clientLiveView(nodes []*model.Node, states map[int]clientLiveSupport, now time.Time) service.NodeClientLiveView {
	j.clientSpeedMu.Lock()
	defer j.clientSpeedMu.Unlock()

	view := service.NodeClientLiveView{
		Nodes: make(map[int]service.NodeClientPresence), Speeds: []runtime.ClientLiveRate{},
	}
	for _, node := range nodes {
		if !node.Enable {
			continue
		}
		live := states[node.Id]
		slow := j.slowClientSpeeds[node.Id]
		if slow.supported && live.latest != nil && live.misses >= 2 {
			view.Nodes[node.Id] = service.NodeClientPresence{Reachable: false}
			continue
		}
		if slow.supported && live.latest != nil && live.latest.Ready {
			sample := live.latest
			presence := service.NodeClientPresence{Reachable: true}
			managed := j.prevClientTotals[node.Id]
			for _, email := range sample.Online {
				if _, ok := managed[email]; ok {
					presence.Online = append(presence.Online, email)
				}
			}
			if len(sample.Active) != 0 {
				presence.Active = make([]string, 0, len(sample.Active))
				for _, tag := range sample.Active {
					if central := slow.tags[tag]; central != "" {
						presence.Active = append(presence.Active, central)
					}
				}
			}
			view.Nodes[node.Id] = presence
			for _, rate := range sample.Speeds {
				// The normal sync already filtered the node's managed users.
				if _, ok := managed[rate.Email]; ok && rate.Up >= 0 && rate.Down >= 0 {
					view.Speeds = append(view.Speeds, rate)
				}
			}
		} else if node.Status == "online" && now.Sub(slow.sampled) < 10*time.Second {
			for _, delta := range slow.deltas {
				view.Speeds = append(view.Speeds, runtime.ClientLiveRate{
					Email: delta.Email, Up: delta.Up / (nodeInboundSpeedWindowMs / 1000),
					Down: delta.Down / (nodeInboundSpeedWindowMs / 1000),
				})
			}
		}
	}
	return view
}

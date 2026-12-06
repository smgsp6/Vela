package notifications

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/inboundpause"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
	"github.com/xtls/xray-core/app/proxyman/command"
)

type inboundObservation struct {
	misses uint8
	down   bool
}

// ScanInbounds compares the desired local configuration with tags reported by
// the live Xray process. It never sends traffic to an inbound or a remote host.
func (s *Service) ScanInbounds() {
	if inboundpause.Active() {
		s.inboundMu.Lock()
		s.inbounds = nil
		s.inboundMu.Unlock()
		return
	}
	p, err := s.Preferences(s.ctx)
	if err != nil || (!enabled(p, inboundDown) && !enabled(p, inboundUp)) {
		return
	}
	process := service.XrayProcess()
	if process == nil || !process.IsRunning() {
		return
	}
	ctx, cancel := context.WithTimeout(s.ctx, 2*time.Second)
	defer cancel()
	var configured []model.Inbound
	if err := s.db().WithContext(ctx).Select("id", "tag", "remark", "protocol", "port").
		Where("enable = ? AND node_id IS NULL AND protocol NOT IN ?", true, []model.Protocol{model.MTProto, model.TUIC, model.AmneziaWG}).
		Find(&configured).Error; err != nil {
		return
	}
	active := make(map[string]bool, len(configured))
	if len(configured) > 0 {
		var api xray.XrayAPI
		if err := api.Init(process.GetAPIPort()); err != nil {
			return
		}
		defer api.Close()
		response, err := (*api.HandlerServiceClient).ListInbounds(ctx, &command.ListInboundsRequest{IsOnlyTags: true})
		if err != nil || process != service.XrayProcess() || !process.IsRunning() {
			return
		}
		for _, handler := range response.GetInbounds() {
			active[handler.GetTag()] = true
		}
	}
	s.observeInbounds(configured, active, p, time.Now())
}

func (s *Service) observeInbounds(configured []model.Inbound, active map[string]bool, p Preferences, now time.Time) {
	s.inboundMu.Lock()
	defer s.inboundMu.Unlock()
	updated := make(map[int]inboundObservation, len(configured))
	for _, inbound := range configured {
		state := s.inbounds[inbound.Id]
		kind := ""
		if active[inbound.Tag] {
			state.misses = 0
			if state.down {
				kind = inboundUp
			}
		} else if !state.down {
			state.misses++
			if state.misses >= 2 {
				kind = inboundDown
			}
		}
		if kind != "" {
			name := strings.TrimSpace(inbound.Remark)
			if name == "" {
				name = "入站 " + strconv.Itoa(inbound.Id)
			}
			detail := strings.ToUpper(string(inbound.Protocol)) + " · " + strconv.Itoa(inbound.Port)
			key := strconv.Itoa(inbound.Id) + "|" + strconv.FormatInt(now.UnixNano(), 10)
			if err := s.record(kind, name, detail, key, now, p); err == nil {
				state.down = kind == inboundDown
			} else if kind == inboundDown {
				state.misses = 1
			}
		}
		updated[inbound.Id] = state
	}
	s.inbounds = updated
}

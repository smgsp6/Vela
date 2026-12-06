package runtime

import (
	"context"
	"encoding/json"
	"net/http"
)

const clientLiveVersion = 1

// ClientLiveSample carries only in-memory presence and bytes per second.
type ClientLiveSample struct {
	Version int              `json:"version"`
	Ready   bool             `json:"ready"`
	Online  []string         `json:"online,omitempty"`
	Active  []string         `json:"active,omitempty"`
	Speeds  []ClientLiveRate `json:"speeds,omitempty"`
}

type ClientLiveRate struct {
	Email string `json:"email"`
	Up    int64  `json:"up"`
	Down  int64  `json:"down"`
}

func NewClientLiveSample() ClientLiveSample {
	return ClientLiveSample{Version: clientLiveVersion}
}

// FetchClientLive uses the existing node-sync route so upgraded nodes behind
// older restricted gateways can serve it, too.
func (r *Remote) FetchClientLive(ctx context.Context) (*ClientLiveSample, error) {
	env, err := r.do(ctx, http.MethodPost, "panel/api/clients/onlinesByGuid?live=1", nil)
	if err != nil {
		return nil, err
	}
	if len(env.Obj) > 1<<20 {
		return nil, errRemoteResponseTooLarge
	}
	var sample ClientLiveSample
	if json.Unmarshal(env.Obj, &sample) != nil || sample.Version != clientLiveVersion {
		return nil, nil // Older nodes return the regular GUID map.
	}
	return &sample, nil
}

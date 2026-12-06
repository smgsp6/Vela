package runtime

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
)

const networkQuotaPath = "panel/api/server/velaNetworkQuota"

func (r *Remote) NetworkQuota(ctx context.Context, change *entity.NetworkQuotaChange) (*entity.NetworkQuotaStatus, error) {
	verified := false
	switch r.node.TlsVerifyMode {
	case "", "verify", "pin", "mtls":
		verified = true
	}
	if r.node.Scheme != "https" || !verified || r.node.ApiToken == "" {
		return nil, errors.New("VPS traffic quota requires verified HTTPS and a node administrator token")
	}
	var env *envelope
	var err error
	if change == nil {
		env, err = r.do(ctx, http.MethodGet, networkQuotaPath, nil)
	} else {
		env, err = r.do(ctx, http.MethodPost, networkQuotaPath, change)
	}
	if err != nil {
		return nil, err
	}
	var status *entity.NetworkQuotaStatus
	if err := json.Unmarshal(env.Obj, &status); err != nil {
		return nil, err
	}
	if status == nil {
		return nil, errors.New("missing node network quota status")
	}
	return status, nil
}

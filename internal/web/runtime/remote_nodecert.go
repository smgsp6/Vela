package runtime

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/mhsanaei/3x-ui/v3/internal/web/nodecert"
)

const nodeCertificatesPath = "panel/api/server/nodeCertificates"

func (r *Remote) ListNodeCertificates(ctx context.Context) ([]nodecert.Certificate, error) {
	env, err := r.do(ctx, http.MethodGet, nodeCertificatesPath, nil)
	if err != nil {
		return nil, err
	}
	var list []nodecert.Certificate
	err = json.Unmarshal(env.Obj, &list)
	return list, err
}

func (r *Remote) RequestNodeCertificate(ctx context.Context, req nodecert.Request) error {
	_, err := r.do(ctx, http.MethodPost, nodeCertificatesPath, req)
	return err
}

func (r *Remote) RenewNodeCertificate(ctx context.Context, domain string) (nodecert.Renewal, error) {
	env, err := r.do(ctx, http.MethodPost, nodeCertificatesPath, nodecert.Request{Domain: domain, Action: "renew"})
	var result nodecert.Renewal
	if err != nil {
		return result, err
	}
	err = json.Unmarshal(env.Obj, &result)
	return result, err
}

func (r *Remote) VerifyNodeCertificate(ctx context.Context, domain, source string) ([]nodecert.LoadedInbound, error) {
	env, err := r.do(ctx, http.MethodPost, nodeCertificatesPath, nodecert.Request{Domain: domain, Action: "verify", Source: source})
	if err != nil {
		return nil, err
	}
	var result []nodecert.LoadedInbound
	err = json.Unmarshal(env.Obj, &result)
	return result, err
}

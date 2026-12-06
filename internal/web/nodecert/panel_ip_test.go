package nodecert

import (
	"path/filepath"
	"testing"
)

func TestPanelIPCertificateScope(t *testing.T) {
	const address = "1.1.1.1"
	parent := t.TempDir()
	root := filepath.Join(parent, "node-certificates")
	for _, mode := range []struct {
		name      string
		panelName string
		enabled   bool
	}{
		{name: "Cloudflare Tunnel"},
		{name: "domain reverse proxy", panelName: "panel.example.org"},
		{name: "public IP reverse proxy", panelName: address, enabled: true},
	} {
		t.Run(mode.name, func(t *testing.T) {
			store := NewWithPanelIP(root, mode.panelName)
			list, err := store.List()
			if err != nil {
				t.Fatal(err)
			}
			shared := store.certificatePath(address, PanelIPSource)
			independent := store.certificatePath(address, "")
			if independent != filepath.Join(root, address, "tls.pem") {
				t.Fatalf("independent certificate path changed: %q", independent)
			}
			if !mode.enabled {
				if shared != "" || len(list) != 0 {
					t.Fatal("login certificate visible in this mode")
				}
				return
			}
			if shared != filepath.Join(parent, "panel-ip", "node-certificates", address, "tls.pem") ||
				shared == independent || len(list) != 1 || list[0].Source != PanelIPSource ||
				list[0].Domain != address || !list[0].IP {
				t.Fatal("public IP login certificate was not listed separately")
			}
			if store.certificatePath("example.org", PanelIPSource) != "" {
				t.Fatal("an unrelated domain inherited the IP login certificate")
			}
		})
	}
}

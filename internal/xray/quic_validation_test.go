package xray

import (
	"os"
	"strings"
	"testing"
)

func TestCheckStreamBuildCostValidatesQUIC(t *testing.T) {
	t.Setenv("HYSTERIA_BRUTAL_DEBUG", "fixture")
	for _, tc := range []struct{ name, params, want string }{
		{"bare number", `{"congestion":"force-brutal","brutalUp":"200","brutalDown":"50"}`, "BrutalUp must"},
		{"numeric JSON value", `{"congestion":"force-brutal","brutalUp":200}`, "QUIC Params"},
		{"missing send rate", `{"congestion":"force-brutal"}`, "force-brutal requires up"},
		{"bad receive rate", `{"congestion":"brutal","brutalUp":"200 mbps","brutalDown":"50"}`, "BrutalDown must"},
		{"valid old rate", `{"congestion":"force-brutal","brutalUp":"200000000"}`, ""},
		{"valid explicit rates", `{"congestion":"force-brutal","brutalUp":"200 mbps","brutalDown":"50 mbps","debug":true}`, ""},
		{"bbr defaults", `{"congestion":"bbr"}`, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, stream := range []string{
				`{"network":"hysteria","finalmask":{"quicParams":` + tc.params + `}}`,
				`{"network":"xhttp","xhttpSettings":{"downloadSettings":{"network":"xhttp","finalmask":{"quicParams":` + tc.params + `}}}}`,
			} {
				err := CheckStreamBuildCost([]byte(stream))
				if tc.want == "" && err != nil || tc.want != "" && (err == nil || !strings.Contains(err.Error(), tc.want)) {
					t.Fatalf("validation error = %v, want %q", err, tc.want)
				}
			}
		})
	}
	if got := os.Getenv("HYSTERIA_BRUTAL_DEBUG"); got != "fixture" {
		t.Fatalf("validation changed debug environment to %q", got)
	}
}

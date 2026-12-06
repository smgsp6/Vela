package job

import (
	"slices"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

func TestXrayTrafficAccumulatesLiveSamplesOnce(t *testing.T) {
	var job XrayTrafficJob
	first := &xray.Traffic{Tag: "trojan", IsInbound: true, Up: 12, Down: 120}
	client := &xray.ClientTraffic{Email: "fixture", Up: 9, Down: 90}
	job.accumulate([]*xray.Traffic{first}, []*xray.ClientTraffic{client})
	job.accumulate([]*xray.Traffic{
		{Tag: "trojan", IsInbound: true, Up: 5, Down: 50},
		{Tag: "trojan", IsOutbound: true, Up: 3},
	}, []*xray.ClientTraffic{{Email: "fixture", Up: 3, Down: 30}, {Email: "idle"}})

	if got := job.pendingTraffic[trafficKey{tag: "trojan", inbound: true}]; got.Up != 17 || got.Down != 170 {
		t.Fatalf("persisted inbound sample = %+v", got)
	}
	if got := job.pendingTraffic[trafficKey{tag: "trojan", outbound: true}]; got.Up != 3 {
		t.Fatalf("persisted outbound sample = %+v", got)
	}
	if got := job.pendingClients["fixture"]; got.Up != 12 || got.Down != 120 {
		t.Fatalf("persisted client sample = %+v", got)
	}
	if first.Up != 12 || first.Down != 120 || client.Up != 9 || client.Down != 90 || len(job.pendingClients) != 1 {
		t.Fatal("accumulation mutated the live sample or retained idle counters")
	}
}

func TestSplitMovedClientTraffics(t *testing.T) {
	rows := []*xray.ClientTraffic{
		{Email: "idle@x", Up: 0, Down: 0},
		{Email: "up@x", Up: 1024, Down: 0},
		{Email: "down@x", Up: 0, Down: 2048},
		nil,
		{Email: "both@x", Up: 512, Down: 512},
		{Email: "alsoidle@x", Up: 0, Down: 0},
	}

	moved, emails, active := splitMovedClientTraffics(rows)

	t.Run("only the rows that moved bytes are broadcast", func(t *testing.T) {
		got := make([]string, 0, len(moved))
		for _, ct := range moved {
			got = append(got, ct.Email)
		}
		want := []string{"up@x", "down@x", "both@x"}
		if !slices.Equal(got, want) {
			t.Fatalf("moved = %v, want %v", got, want)
		}
	})

	t.Run("the active list and set agree with the broadcast rows", func(t *testing.T) {
		want := []string{"up@x", "down@x", "both@x"}
		if !slices.Equal(emails, want) {
			t.Fatalf("activeEmails = %v, want %v", emails, want)
		}
		if len(active) != len(want) {
			t.Fatalf("deltaActive has %d entries, want %d", len(active), len(want))
		}
		for _, e := range want {
			if !active[e] {
				t.Fatalf("deltaActive missing %q", e)
			}
		}
		if active["idle@x"] {
			t.Fatal("an idle client must not count as active")
		}
	})

	t.Run("an all-idle poll broadcasts nothing", func(t *testing.T) {
		moved, emails, active := splitMovedClientTraffics([]*xray.ClientTraffic{
			{Email: "a@x"}, {Email: "b@x"},
		})
		if len(moved) != 0 || len(emails) != 0 || len(active) != 0 {
			t.Fatalf("expected an empty split, got %d/%d/%d", len(moved), len(emails), len(active))
		}
	})
}

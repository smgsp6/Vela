package notifications

import (
	"context"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"time"
)

func pendingHostShutdown(output string) bool {
	for line := range strings.SplitSeq(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 3 || fields[2] != "start" {
			continue
		}
		switch fields[1] {
		case "shutdown.target", "reboot.target", "poweroff.target", "halt.target", "kexec.target":
			return true
		}
	}
	return false
}

// Shutdown records an orderly stop before the panel's database and network
// close. An unexpected loss of the host is only observable from another host.
func (s *Service) Shutdown() {
	p, err := s.Preferences(s.ctx)
	if err != nil || (!enabled(p, hostShutdown) && !enabled(p, velaStop)) {
		return
	}
	ctx, cancel := context.WithTimeout(s.ctx, 900*time.Millisecond)
	output, _ := exec.CommandContext(ctx, "/usr/bin/systemctl", "list-jobs", "--no-legend", "--no-pager").Output()
	cancel()
	kind := velaStop
	if pendingHostShutdown(string(output)) {
		kind = hostShutdown
	}
	now := time.Now()
	id, err := s.storeNotice(kind, "", "", strconv.FormatInt(now.UnixNano(), 10), now, p, false)
	if err == nil && id != 0 && s.sender.configured() && slices.Contains(p.Telegram, kind) {
		ctx, cancel := context.WithTimeout(s.ctx, 4*time.Second)
		defer cancel()
		s.deliverNotices(ctx, id)
	}
}

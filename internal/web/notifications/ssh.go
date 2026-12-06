package notifications

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/logger"
)

const sshNoticeSocket = "/run/vela-ssh-notices.sock"
const sshNoticeWindow = 2 * time.Minute

type sshNotice struct {
	ID      string    `json:"id"`
	At      time.Time `json:"at"`
	Account string    `json:"account"`
	Address string    `json:"address,omitempty"`
	Failed  bool      `json:"failed,omitempty"`
}

func sshJournalNotice(line []byte, now time.Time) (sshNotice, bool) {
	var row struct {
		ID         string `json:"__CURSOR"`
		At         string `json:"__REALTIME_TIMESTAMP"`
		UID        string `json:"_UID"`
		Identifier string `json:"SYSLOG_IDENTIFIER"`
		Message    string `json:"MESSAGE"`
	}
	if json.Unmarshal(line, &row) != nil || row.ID == "" || row.UID != "0" ||
		!slices.Contains([]string{"sshd", "sshd-session", "sshd-auth"}, row.Identifier) {
		return sshNotice{}, false
	}
	fields := strings.Fields(row.Message)
	if len(fields) < 8 || fields[2] != "for" || (fields[0] != "Accepted" && fields[0] != "Failed") {
		return sshNotice{}, false
	}
	failed := fields[0] == "Failed"
	if failed && len(fields) >= 10 && fields[3] == "invalid" && fields[4] == "user" {
		fields = fields[2:]
	}
	if fields[4] != "from" || fields[6] != "port" {
		return sshNotice{}, false
	}
	stamp, err := strconv.ParseInt(row.At, 10, 64)
	at := time.UnixMicro(stamp).UTC()
	if err != nil || at.Before(now.Add(-sshNoticeWindow)) || at.After(now.Add(10*time.Second)) {
		return sshNotice{}, false
	}
	digest := sha256.Sum256([]byte(row.ID))
	return sshNotice{ID: hex.EncodeToString(digest[:]), At: at, Account: clean(fields[3], 36), Address: maskIP(fields[5]), Failed: failed}, true
}

func followSSHJournal(ctx context.Context, emit func(sshNotice) error) error {
	cmd := exec.CommandContext(ctx, "/usr/bin/journalctl", "--quiet", "--no-pager", "--output=json", "--boot",
		"--follow", "--lines=150", "--since", "2 minutes ago", "SYSLOG_IDENTIFIER=sshd", "+",
		"SYSLOG_IDENTIFIER=sshd-session", "+", "SYSLOG_IDENTIFIER=sshd-auth")
	pipe, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	scanner := bufio.NewScanner(pipe)
	for scanner.Scan() {
		if event, ok := sshJournalNotice(scanner.Bytes(), time.Now()); ok {
			if err := emit(event); err != nil {
				_ = cmd.Process.Kill()
				_ = cmd.Wait()
				return err
			}
		}
	}
	if err := scanner.Err(); err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		return err
	}
	return cmd.Wait()
}

// ServeSSHNotices emits recognized SSH authentication results with a masked address. It
// does not process requests from the socket client or expose raw journal lines.
func ServeSSHNotices(ctx context.Context, output io.Writer) error {
	encoder := json.NewEncoder(output)
	return followSSHJournal(ctx, func(event sshNotice) error { return encoder.Encode(event) })
}

func (s *Service) acceptSSHNotice(event sshNotice) error {
	if decoded, err := hex.DecodeString(event.ID); err != nil || len(decoded) != sha256.Size || event.Account == "" {
		return nil
	}
	if now := time.Now(); event.At.Before(now.Add(-sshNoticeWindow)) || event.At.After(now.Add(10*time.Second)) {
		return nil
	}
	p, err := s.Preferences(s.ctx)
	if err != nil {
		return err
	}
	if event.Failed {
		_, err := s.recordLoginFailure(sshFailed, event.Address, event.ID, event.At, p)
		return err
	}
	if !enabled(p, sshLogin) {
		return nil
	}
	detail := "账号 " + clean(event.Account, 36)
	if event.Address != "" {
		detail += " · " + clean(event.Address, 48)
	}
	return s.record(sshLogin, "", detail, event.ID, event.At, p)
}

func (s *Service) readSSHNotices() error {
	client, err := (&net.Dialer{Timeout: time.Second}).DialContext(s.ctx, "unix", sshNoticeSocket)
	if err != nil {
		if os.Geteuid() == 0 {
			return followSSHJournal(s.ctx, s.acceptSSHNotice)
		}
		return err
	}
	defer client.Close()
	stop := context.AfterFunc(s.ctx, func() { _ = client.Close() })
	defer stop()
	scanner := bufio.NewScanner(client)
	for scanner.Scan() {
		var event sshNotice
		if json.Unmarshal(scanner.Bytes(), &event) != nil {
			continue
		}
		if err := s.acceptSSHNotice(event); err != nil {
			return fmt.Errorf("record SSH notice: %w", err)
		}
	}
	return scanner.Err()
}

func (s *Service) watchSSHNotices() {
	if runtime.GOOS != "linux" {
		return
	}
	warned := false
	for s.ctx.Err() == nil {
		p, err := s.Preferences(s.ctx)
		if err == nil && (enabled(p, sshLogin) || enabled(p, sshFailed)) {
			if err := s.readSSHNotices(); err != nil && !warned && s.ctx.Err() == nil {
				logger.Warning("Vela could not read the SSH login notification stream")
				warned = true
			}
		}
		select {
		case <-s.ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

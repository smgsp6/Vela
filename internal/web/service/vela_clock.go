package service

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"
)

const timedatectlPath = "/usr/bin/timedatectl"
const clockSocket = "/run/vela-system-clock.sock"

var timezoneName = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_+/-]{0,95}$`)

type LocalClock struct {
	ServerTime    time.Time `json:"serverTime"`
	Timezone      string    `json:"timezone"`
	NTP           bool      `json:"ntp"`
	Synchronized  bool      `json:"synchronized"`
	CanNTP        bool      `json:"canNtp"`
	Available     bool      `json:"available"`
	CanChange     bool      `json:"canChange"`
	VelaAutostart string    `json:"velaAutostart"`
}

type ClockAction struct {
	Action   string `json:"action"`
	Timezone string `json:"timezone"`
}

func LocalClockStatus(ctx context.Context) LocalClock {
	status := LocalClock{Timezone: time.Now().Location().String()}
	deadline, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if output, err := exec.CommandContext(deadline, timedatectlPath, "show", "-p", "Timezone", "-p", "NTP", "-p", "NTPSynchronized", "-p", "CanNTP").Output(); err == nil {
		status.Available = true
		for line := range strings.SplitSeq(string(output), "\n") {
			key, value, _ := strings.Cut(line, "=")
			switch key {
			case "Timezone":
				status.Timezone = value
			case "NTP":
				status.NTP = value == "yes"
			case "NTPSynchronized":
				status.Synchronized = value == "yes"
			case "CanNTP":
				status.CanNTP = value == "yes"
			}
		}
	}
	if output, _ := exec.CommandContext(deadline, "/usr/bin/systemctl", "is-enabled", "x-ui.service").Output(); len(output) > 0 {
		status.VelaAutostart = strings.TrimSpace(string(output))
	}
	if info, err := os.Lstat(clockSocket); err == nil && info.Mode()&os.ModeSocket != 0 {
		status.CanChange = true
	}
	status.CanChange = status.Available && (status.CanChange || os.Geteuid() == 0)
	status.ServerTime = time.Now().UTC()
	return status
}

func clockCommand(action ClockAction) ([]string, error) {
	switch action.Action {
	case "enable_ntp":
		if action.Timezone == "" {
			return []string{"set-ntp", "true"}, nil
		}
	case "set_timezone":
		if timezoneName.MatchString(action.Timezone) && action.Timezone != "Local" {
			if _, err := time.LoadLocation(action.Timezone); err == nil {
				return []string{"set-timezone", action.Timezone}, nil
			}
		}
	}
	return nil, errors.New("无法识别的对时操作或时区")
}

func applyClockAction(ctx context.Context, action ClockAction) error {
	args, err := clockCommand(action)
	if err != nil {
		return err
	}
	if err := exec.CommandContext(ctx, timedatectlPath, args...).Run(); err != nil {
		return errors.New("系统对时服务未接受这次操作")
	}
	return nil
}

// ServeClockAction is the fixed-purpose socket helper. It reads exactly one bounded
// request, validates it again and never runs a command provided by the caller.
func ServeClockAction(ctx context.Context, input io.Reader, output io.Writer) error {
	line, err := bufio.NewReader(io.LimitReader(input, 512)).ReadBytes('\n')
	if err != nil {
		return err
	}
	var action ClockAction
	if json.Unmarshal(line, &action) != nil {
		return errors.New("invalid clock request")
	}
	deadline, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return json.NewEncoder(output).Encode(applyClockAction(deadline, action) == nil)
}

func ChangeLocalClock(ctx context.Context, action ClockAction) error {
	if _, err := clockCommand(action); err != nil {
		return err
	}
	deadline, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	if os.Geteuid() == 0 {
		return applyClockAction(deadline, action)
	}
	conn, err := (&net.Dialer{}).DialContext(deadline, "unix", clockSocket)
	if err != nil {
		return errors.New("Vela 对时服务不可用")
	}
	defer conn.Close()
	until, _ := deadline.Deadline()
	_ = conn.SetDeadline(until)
	if err := json.NewEncoder(conn).Encode(action); err != nil {
		return errors.New("Vela 对时服务未收到操作")
	}
	var accepted bool
	if json.NewDecoder(io.LimitReader(conn, 32)).Decode(&accepted) != nil || !accepted {
		return errors.New("系统对时服务未接受这次操作")
	}
	return nil
}

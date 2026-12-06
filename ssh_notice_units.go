package main

import (
	"context"
	_ "embed"
	"os"
	"os/signal"
	"syscall"

	"github.com/mhsanaei/3x-ui/v3/internal/web/notifications"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
)

//go:embed scripts/vela-ssh-notices.socket
var sshNoticeSocketUnit []byte

//go:embed scripts/vela-ssh-notices@.service
var sshNoticeServiceUnit []byte

//go:embed scripts/vela-system-clock.socket
var clockSocketUnit []byte

//go:embed scripts/vela-system-clock@.service
var clockServiceUnit []byte

func handleSSHNoticeCommand(args []string) bool {
	if len(args) != 1 {
		return false
	}
	var err error
	switch args[0] {
	case "vela-ssh-notice-socket-unit":
		_, err = os.Stdout.Write(sshNoticeSocketUnit)
	case "vela-ssh-notice-service-unit":
		_, err = os.Stdout.Write(sshNoticeServiceUnit)
	case "vela-clock-socket-unit":
		_, err = os.Stdout.Write(clockSocketUnit)
	case "vela-clock-service-unit":
		_, err = os.Stdout.Write(clockServiceUnit)
	case "vela-system-clock-control":
		if os.Geteuid() != 0 {
			os.Exit(1)
		}
		err = service.ServeClockAction(context.Background(), os.Stdin, os.Stdout)
	case "vela-ssh-notice-relay":
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		err = notifications.ServeSSHNotices(ctx, os.Stdout)
		if ctx.Err() != nil {
			err = nil
		}
	default:
		return false
	}
	if err != nil {
		os.Exit(1)
	}
	return true
}

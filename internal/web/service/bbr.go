package service

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"
)

const bbrSetting = "net.ipv4.tcp_congestion_control = bbr\n"
const bbrFilename = "90-vela-bbr.conf"
const bbrSocketPath = "/run/vela-bbr.sock"

type bbrReply struct {
	Status BBRStatus `json:"status"`
	Error  string    `json:"error,omitempty"`
}

type BBRStatus struct {
	Algorithm string `json:"algorithm"`
	Available bool   `json:"available"`
	Enabled   bool   `json:"enabled"`
	Persisted bool   `json:"persisted"`
}

type bbrSystem struct {
	proc, config string
}

var bbrLock sync.Mutex
var systemBBR = bbrSystem{"/proc/sys/net/ipv4", "/etc/sysctl.d"}

func LocalBBRStatus() (BBRStatus, error) {
	bbrLock.Lock()
	defer bbrLock.Unlock()
	if runtime.GOOS != "linux" {
		return BBRStatus{}, nil
	}
	state, err := systemBBR.status()
	if err == nil && state.Algorithm != "" && !state.Available {
		state.Available = bbrModuleCommand("modinfo", "-F", "filename", "tcp_bbr") == nil
	}
	return state, err
}

func EnableLocalBBR() (BBRStatus, error) {
	if os.Geteuid() != 0 {
		if _, err := os.Lstat(bbrSocketPath); err == nil {
			return enableBBRUsingHelper()
		}
	}
	bbrLock.Lock()
	defer bbrLock.Unlock()
	if runtime.GOOS != "linux" {
		return BBRStatus{}, errors.New("当前系统不支持 BBR")
	}
	state, err := systemBBR.status()
	if err != nil {
		return state, err
	}
	if state.Algorithm != "" && !state.Available &&
		bbrModuleCommand("modinfo", "-F", "filename", "tcp_bbr") == nil {
		if bbrModuleCommand("modprobe", "tcp_bbr") != nil {
			return state, errors.New("无法加载内核 BBR 模块，请检查 VPS 的系统权限")
		}
	}
	return systemBBR.enable()
}

// ServeBBREnable is the single operation exposed by the fresh-install socket.
// systemd restricts the socket to the dedicated Vela service group.
func ServeBBREnable(output io.Writer) error {
	state, err := EnableLocalBBR()
	reply := bbrReply{Status: state}
	if err != nil {
		reply.Error = err.Error()
	}
	return json.NewEncoder(output).Encode(reply)
}

func enableBBRUsingHelper() (BBRStatus, error) {
	conn, err := net.DialTimeout("unix", bbrSocketPath, 2*time.Second)
	if err != nil {
		return BBRStatus{}, errors.New("无法连接本机 BBR 服务")
	}
	defer conn.Close()
	if err := conn.SetReadDeadline(time.Now().Add(8 * time.Second)); err != nil {
		return BBRStatus{}, err
	}
	var reply bbrReply
	if err := json.NewDecoder(io.LimitReader(conn, 4096)).Decode(&reply); err != nil {
		return BBRStatus{}, errors.New("本机 BBR 服务未返回有效结果")
	}
	if reply.Error != "" {
		return reply.Status, errors.New(reply.Error)
	}
	return reply.Status, nil
}

func bbrModuleCommand(name string, args ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, filepath.Join("/usr/sbin", name), args...).Run()
}

func (s bbrSystem) status() (BBRStatus, error) {
	active, err := os.ReadFile(filepath.Join(s.proc, "tcp_congestion_control"))
	if errors.Is(err, os.ErrNotExist) {
		return BBRStatus{}, nil
	}
	if err != nil {
		return BBRStatus{}, errors.New("无法读取当前 TCP 拥塞控制状态")
	}
	available, err := os.ReadFile(filepath.Join(s.proc, "tcp_available_congestion_control"))
	if err != nil {
		return BBRStatus{}, errors.New("无法读取内核支持的 TCP 算法")
	}
	algorithm := strings.TrimSpace(string(active))
	config, _ := os.ReadFile(filepath.Join(s.config, bbrFilename))
	return BBRStatus{
		Algorithm: algorithm, Enabled: algorithm == "bbr",
		Available: algorithm == "bbr" || slices.Contains(strings.Fields(string(available)), "bbr"),
		Persisted: string(config) == bbrSetting,
	}, nil
}

func (s bbrSystem) enable() (BBRStatus, error) {
	state, err := s.status()
	if err != nil {
		return state, err
	}
	if !state.Available {
		return state, errors.New("当前内核尚未提供 BBR，请检查 VPS 内核及模块")
	}
	if state.Enabled && state.Persisted {
		return state, nil
	}
	root, err := os.OpenRoot(s.config)
	if err != nil {
		return state, errors.New("无法打开系统配置目录")
	}
	defer root.Close()

	config, err := root.Lstat(bbrFilename)
	if err == nil && (!config.Mode().IsRegular() || !state.Persisted) {
		return state, errors.New("检测到同名系统配置，已保留现有设置")
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return state, errors.New("无法检查系统配置")
	}
	created := false
	if !state.Persisted {
		filename, err := os.CreateTemp(s.config, ".vela-bbr-*")
		if err != nil {
			return state, errors.New("Vela 没有保存系统 BBR 配置的权限")
		}
		name := filepath.Base(filename.Name())
		defer root.Remove(name)
		_, writeErr := filename.WriteString(bbrSetting)
		// The unprivileged Vela web process reads this public kernel setting.
		modeErr := filename.Chmod(0o644)
		syncErr := filename.Sync()
		closeErr := filename.Close()
		if errors.Join(writeErr, modeErr, syncErr, closeErr) != nil || root.Link(name, bbrFilename) != nil {
			return state, errors.New("无法原子保存系统 BBR 配置")
		}
		created = true
	}
	if !state.Enabled {
		if err := s.apply(); err != nil {
			if created && root.Remove(bbrFilename) != nil {
				return state, errors.New("无法开启 BBR，且系统配置回滚失败")
			}
			return state, errors.New("Vela 没有修改 VPS TCP 参数的权限")
		}
	}
	return s.status()
}

func (s bbrSystem) apply() error {
	file, err := os.OpenFile(filepath.Join(s.proc, "tcp_congestion_control"), os.O_WRONLY|os.O_TRUNC, 0)
	if err != nil {
		return err
	}
	_, err = file.WriteString("bbr\n")
	return errors.Join(err, file.Close())
}

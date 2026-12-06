package service

import (
	"os"
	"path/filepath"
	"testing"
)

func TestBBREnableAndPersistence(t *testing.T) {
	proc := t.TempDir()
	config := t.TempDir()
	system := bbrSystem{proc, config}
	active := filepath.Join(proc, "tcp_congestion_control")
	available := filepath.Join(proc, "tcp_available_congestion_control")
	for path, value := range map[string]string{active: "cubic\n", available: "cubic reno bbr\n"} {
		if err := os.WriteFile(path, []byte(value), 0600); err != nil {
			t.Fatal(err)
		}
	}
	cfg := filepath.Join(config, bbrFilename)
	if err := os.WriteFile(cfg, []byte("# owner settings\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := system.enable(); err == nil {
		t.Fatal("overwrote existing config")
	}
	if before, err := system.status(); err != nil || before.Enabled || !before.Available {
		t.Fatalf("before: %+v %v", before, err)
	}
	if err := os.Remove(cfg); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if state, err := system.enable(); err != nil || !state.Enabled || !state.Persisted || state.Algorithm != "bbr" {
			t.Fatalf("after: %+v %v", state, err)
		}
	}
	info, err := os.Stat(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o644 {
		t.Fatalf("BBR setting must be readable by the Vela service account, mode = %v", info.Mode())
	}
}

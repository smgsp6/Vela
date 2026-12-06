package network

import "testing"

func TestLoopbackHost(t *testing.T) {
	for host, expected := range map[string]string{
		"": "127.0.0.1", "0.0.0.0": "127.0.0.1", "::": "127.0.0.1",
		"192.0.2.15": "127.0.0.1", "panel.example.test": "127.0.0.1",
		"127.0.0.2": "127.0.0.2", "::1": "::1",
	} {
		if actual := LoopbackHost(host); actual != expected {
			t.Errorf("LoopbackHost(%q) = %q, want %q", host, actual, expected)
		}
	}
}

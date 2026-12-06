package network

import "net"

// LoopbackHost restricts Vela's web servers to local connections. Keep an
// explicitly configured IPv4 or IPv6 loopback address for existing proxies.
func LoopbackHost(configured string) string {
	if ip := net.ParseIP(configured); ip != nil && ip.IsLoopback() {
		return ip.String()
	}
	return "127.0.0.1"
}

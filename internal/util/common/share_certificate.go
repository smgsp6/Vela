package common

import (
	"net/netip"
	"regexp"
	"strings"
)

var managedShareBundle = regexp.MustCompile(`^/(?:[^/]+/)*node-certificates/([^/]+)/tls\.pem$`)
var managedShareHostname = regexp.MustCompile(`^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$`)

var nonPublicCertificateRanges = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"), netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"), netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"), netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("2001:db8::/32"), netip.MustParsePrefix("3fff::/20"),
}

func PublicCertificateIP(value string) (netip.Addr, bool) {
	ip, err := netip.ParseAddr(value)
	if err != nil || ip.Zone() != "" || ip.Is4In6() || !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return netip.Addr{}, false
	}
	for _, reserved := range nonPublicCertificateRanges {
		if reserved.Contains(ip) {
			return netip.Addr{}, false
		}
	}
	return ip, true
}

// ManagedCertificateShareHost returns the hostname of a Vela-managed TLS
// bundle for a wildcard listener, provided its configured SNI agrees.
func ManagedCertificateShareHost(listen, certFile, keyFile, serverName string) string {
	switch strings.TrimSpace(listen) {
	case "", "0.0.0.0", "::", "::0", "[::]", "[::0]":
	default:
		return ""
	}
	if certFile != keyFile {
		return ""
	}
	match := managedShareBundle.FindStringSubmatch(certFile)
	if len(match) == 0 {
		return ""
	}
	if ip, err := netip.ParseAddr(match[1]); err == nil {
		if public, ok := PublicCertificateIP(match[1]); !ok || public != ip {
			return ""
		}
		if sni := strings.TrimSpace(serverName); sni != "" && sni != ip.String() {
			return ""
		}
		return ip.String()
	}
	if !managedShareHostname.MatchString(match[1]) {
		return ""
	}
	if sni := strings.TrimSpace(serverName); sni != "" && !strings.EqualFold(sni, match[1]) {
		return ""
	}
	return match[1]
}

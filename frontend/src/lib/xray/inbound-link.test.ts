import { describe, expect, it } from 'vitest';
import { inboundFromDb } from './inbound-from-db';
import { genAllLinks, resolveAddr, resolveShareHost } from './inbound-link';

const certHost = 'paris.example.test';
const panelHost = 'miniapp.example.test';
const bundle = `/var/lib/vela/node-certificates/${certHost}/tls.pem`;

function trojanLink({
  listen = '', shareAddr = '', hostOverride = '', certificateFile = bundle,
  serverName = certHost, remark = '🇫🇷 巴黎', externalHost = '',
} = {}) {
  const inbound = inboundFromDb({
    port: 443, listen, protocol: 'trojan', remark,
    shareAddrStrategy: shareAddr ? 'custom' : 'listen', shareAddr,
    settings: {}, sniffing: {},
    streamSettings: {
      network: 'tcp', security: 'tls',
      tlsSettings: { serverName, certificates: [{ certificateFile, keyFile: certificateFile }] },
      externalProxy: externalHost ? [{ dest: externalHost, port: 8443, remark: 'Relay', forceTls: 'same' }] : [],
    },
  });
  return new URL(genAllLinks({
    inbound, hostOverride, fallbackHostname: panelHost,
    client: { password: 'fixture' }, remark: 'fixture-client',
  })[0].link);
}

describe('managed Trojan share links', () => {
  it.each(['8.8.4.4', '2606:4700:4700::1111'])('publishes managed IP %s in place of the node management host', (address) => {
    const link = trojanLink({ hostOverride: '10.20.30.40', serverName: address,
      certificateFile: `/var/lib/vela/node-certificates/${address}/tls.pem` });
    expect(link.hostname.replace(/^\[|\]$/g, '')).toBe(address);
    expect(link.searchParams.get('sni')).toBe(address);
  });

  it('uses the certificate hostname and preserves the inbound flag in the exported name', () => {
    const link = trojanLink();
    expect(link.host).toBe(`${certHost}:443`);
    expect(link.searchParams.get('sni')).toBe(certHost);
    expect(decodeURIComponent(link.hash)).toBe('#🇫🇷 fixture-client');
  });

  it('gives configured endpoints priority over the certificate', () => {
    expect(trojanLink({ listen: '203.0.113.10' }).hostname).toBe('203.0.113.10');
    expect(trojanLink({ hostOverride: 'node.example.test' }).hostname).toBe('node.example.test');
    expect(trojanLink({ shareAddr: 'custom.example.test' }).hostname).toBe('custom.example.test');
    expect(trojanLink({ externalHost: 'edge.example.test' }).host).toBe('edge.example.test:8443');
  });

  it('replaces a private management address with the configured TLS SNI in copied Trojan links', () => {
    const link = trojanLink({ hostOverride: '10.20.30.40', serverName: 'kr.example.test', certificateFile: '/etc/tls/test.pem' });
    expect(link.host).toBe('kr.example.test:443');
    expect(link.searchParams.get('sni')).toBe('kr.example.test');
    expect(trojanLink({ hostOverride: '[fd12::2]' }).hostname).toBe(certHost);
    expect(trojanLink({ hostOverride: '10.20.30.40', shareAddr: 'override.example.test' }).hostname).toBe('override.example.test');
    expect(trojanLink({ hostOverride: '10.20.30.40', externalHost: 'relay.example.test' }).host).toBe('relay.example.test:8443');
  });

  it('keeps the panel fallback for unmanaged certificates, conflicting SNI, and internal binds', () => {
    expect(trojanLink({ certificateFile: '/etc/tls/tls.pem' }).hostname).toBe(panelHost);
    expect(trojanLink({ serverName: 'other.example.test' }).hostname).toBe(panelHost);
    expect(trojanLink({ listen: '127.0.0.1' }).hostname).toBe(panelHost);
    expect(decodeURIComponent(trojanLink({ remark: 'fixture' }).hash)).toBe('#fixture-client');
  });
});

describe('managed certificate endpoints across inbound protocols', () => {
  function directInbound(protocol: string, network: string) {
    return inboundFromDb({
      port: 8443, protocol, listen: '', settings: {
        ...(protocol === 'tuic' ? { server: { certificate: bundle, private_key: bundle, sni: certHost } } : {}),
      }, sniffing: {}, streamSettings: {
        network, security: 'tls',
        tlsSettings: { serverName: certHost, certificates: [{ certificateFile: bundle, keyFile: bundle }] },
      },
    });
  }

  it.each([
    ['trojan', 'tcp'], ['vless', 'tcp'], ['vmess', 'tcp'], ['shadowsocks', 'tcp'],
    ['hysteria', 'hysteria'], ['masque', 'masque'], ['tuic', 'tcp'],
  ])('uses the managed certificate for %s / %s', (protocol, network) => {
    expect(resolveAddr(directInbound(protocol, network), '', panelHost)).toBe(certHost);
  });

  it.each(['ws', 'grpc', 'httpupgrade', 'xhttp'])('keeps the existing fallback for TLS over %s', (network) => {
    expect(resolveAddr(directInbound('vless', network), '', panelHost)).toBe(panelHost);
  });

  it('exports HY2 with its own address, UDP port and TLS name and preserves explicit endpoints', () => {
    const inbound = directInbound('hysteria', 'hysteria');
    const input = { inbound, client: { auth: 'fixture' }, fallbackHostname: panelHost };
    const link = new URL(genAllLinks(input)[0].link);
    expect(link.protocol).toBe('hysteria2:');
    expect(link.host).toBe(`${certHost}:8443`);
    expect(link.searchParams.get('sni')).toBe(certHost);
    expect(new URL(genAllLinks({ ...input, hostOverride: 'node.example.test' })[0].link).hostname).toBe('node.example.test');
    expect(resolveAddr({ ...inbound, listen: '127.0.0.1' }, '', panelHost)).toBe(panelHost);
  });

  it('uses the same certificate address for the lightweight client settings', () => {
    expect(resolveShareHost({ certificateShareHost: certHost }, '', panelHost)).toBe(certHost);
    expect(resolveShareHost({ certificateShareHost: certHost, shareAddrStrategy: 'custom', shareAddr: 'custom.example.test' }, '', panelHost))
      .toBe('custom.example.test');
  });
});

import { describe, expect, it } from 'vitest';
import { inboundFromDb } from './inbound-from-db';
import { genAllLinks } from './inbound-link';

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

  it('keeps the panel fallback for unmanaged certificates, conflicting SNI, and internal binds', () => {
    expect(trojanLink({ certificateFile: '/etc/tls/tls.pem' }).hostname).toBe(panelHost);
    expect(trojanLink({ serverName: 'other.example.test' }).hostname).toBe(panelHost);
    expect(trojanLink({ listen: '127.0.0.1' }).hostname).toBe(panelHost);
    expect(decodeURIComponent(trojanLink({ remark: 'fixture' }).hash)).toBe('#fixture-client');
  });
});

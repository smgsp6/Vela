import type { ComponentProps, ReactNode } from 'react';
import type { TFunction } from 'i18next';
import {
  ApiOutlined,
  ApartmentOutlined,
  ControlOutlined,
  KeyOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Protocols } from '@/schemas/primitives';
import { SSInboundMethodSchema } from '@/schemas/protocols/shared/shadowsocks';
import InboundSettingField, { type SettingFieldProps } from '../InboundSettingField';
import { ProtocolAccounts, ProtocolPortMap, ProtocolStringList } from './MobileProtocolLists';
import { AmneziawgKernelField, MtprotoRoutingFields } from './MobileProtocolOptions';
import { ProtocolKeyPair, ShadowsocksMobilePassword, TuicMobileCertificate, VlessMobileKeys } from './MobileProtocolSecurity';

export interface ProtocolGroup {
  key: string;
  title: string;
  description: string;
  icon: ReactNode;
  content: ReactNode;
}

interface ProtocolGroupOptions {
  protocol: string;
  network: string;
  security: string;
  mixedUdpOn: boolean;
  isSSWith2022: boolean;
  accountCount: number;
  vless: ComponentProps<typeof VlessMobileKeys>;
  wireguard: { publicKey: string; regenerate: () => void };
  amneziawg: { publicKey: string; regenerate: () => void; regenerateParameters: () => void };
  onShadowsocksMethodChange: (value: string) => void;
}

type FieldOptions<K extends SettingFieldProps['kind']> = Omit<
  Extract<SettingFieldProps, { kind: K }>, 'kind'
>;

const values = (...items: string[]) => items.map((value) => ({ value, label: value }));
const IP_NETWORKS = [
  { value: 'tcp,udp', label: 'TCP, UDP' },
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
];
const mobileKey = 'pages.inbounds.protocolMobile';
const formKey = 'pages.inbounds.form';

export function mobileProtocolGroups(t: TFunction, options: ProtocolGroupOptions): ProtocolGroup[] {
  const { protocol, network, security, mixedUdpOn, isSSWith2022, accountCount, vless, wireguard, amneziawg } = options;
  const title = (key: string) => t(`${mobileKey}.${key}`);
  const group = (key: string, heading: string, description: string, icon: ReactNode, content: ReactNode): ProtocolGroup => ({
    key, title: heading, description, icon, content,
  });
  const fields = (...children: ReactNode[]) => <div className="vela-basic-fields">
    {children.map((child, index) => child && <div className="vela-protocol-field" key={index}>{child}</div>)}
  </div>;
  const text = (name: `settings.${string}`, label: string, props: Partial<FieldOptions<'text'>> = {}) =>
    <InboundSettingField kind="text" name={name} label={label} technical {...props} />;
  const number = (name: `settings.${string}`, label: string, props: Partial<FieldOptions<'number'>> = {}) =>
    <InboundSettingField kind="number" name={name} label={label} constrainOnBlur {...props} />;
  const toggle = (name: `settings.${string}`, label: string, note?: string) =>
    <InboundSettingField kind="toggle" name={name} label={label} note={note} />;
  const select = (name: `settings.${string}`, label: string, choices: FieldOptions<'select'>['options'], note?: string) =>
    <InboundSettingField kind="select" name={name} label={label} options={choices} note={note} />;

  switch (protocol) {
    case Protocols.VLESS:
      return [
        group('keys', title('encryption'), title('encryptionHint'), <KeyOutlined />, <VlessMobileKeys {...vless} />),
        ...(network === 'tcp' && (security === 'tls' || security === 'reality') ? [
          group('vision', t(`${formKey}.visionTestseed`), title('visionHint'), <ControlOutlined />,
            fields(...[900, 500, 900, 256].map((initial, index) => number(
              `settings.testseed.${index}`, `${t(`${formKey}.visionTestseed`)} ${index + 1}`, { min: 1, initial },
            )))),
        ] : []),
      ];
    case Protocols.SHADOWSOCKS:
      return [
        group('keys', title('encryption'), title('shadowsocksHint'), <KeyOutlined />,
          <div className="vela-protocol-list">
            {fields(<InboundSettingField
              kind="select" name="settings.method" label={t(`${formKey}.encryptionMethod`)}
              options={values(...SSInboundMethodSchema.options)} onSelect={options.onShadowsocksMethodChange}
            />)}
            {isSSWith2022 && <ShadowsocksMobilePassword />}
          </div>),
        group('connection', title('connection'), title('networkHint'), <ApiOutlined />, fields(
          select('settings.network', t('pages.inbounds.network'), IP_NETWORKS),
          toggle('settings.ivCheck', 'ivCheck'),
        )),
      ];
    case Protocols.HTTP:
    case Protocols.MIXED:
      return [
        group('accounts', t(`${formKey}.accounts`), t(`${mobileKey}.accountCount`, { count: accountCount }),
          <UserOutlined />, <ProtocolAccounts />),
        group('connection', title('connection'), title(protocol === Protocols.HTTP ? 'httpHint' : 'mixedHint'),
          <ApiOutlined />, protocol === Protocols.HTTP
            ? fields(toggle('settings.allowTransparent', t(`${formKey}.allowTransparent`)))
            : fields(
              select('settings.auth', t('pages.inbounds.info.auth'), values('noauth', 'password')),
              toggle('settings.udp', 'UDP'),
              mixedUdpOn && text('settings.ip', 'UDP IP'),
            )),
      ];
    case Protocols.TUNNEL:
      return [
        group('connection', title('destination'), title('destinationHint'), <ApiOutlined />, fields(
          text('settings.rewriteAddress', t(`${formKey}.rewriteAddress`)),
          number('settings.rewritePort', t(`${formKey}.rewritePort`), { min: 0, max: 65535 }),
          select('settings.allowedNetwork', t(`${formKey}.allowedNetwork`), IP_NETWORKS),
          toggle('settings.followRedirect', t(`${formKey}.followRedirect`)),
        )),
        group('ports', t('pages.inbounds.portMap'), title('portMapHint'), <ApartmentOutlined />, <ProtocolPortMap />),
      ];
    case Protocols.TUN:
      return [
        group('interface', title('interface'), title('interfaceHint'), <ApiOutlined />, fields(
          text('settings.name', t('pages.inbounds.info.interfaceName'), { placeholder: 'xray0' }),
          text('settings.desc', t(`${formKey}.tunDesc`), { placeholder: 'Wintun', note: t(`${formKey}.tunDescTooltip`) }),
          number('settings.mtu', 'MTU', { min: 0 }),
          number('settings.userLevel', t('pages.xray.tun.userLevel'), { min: 0 }),
        )),
        group('addresses', title('addresses'), title('tunAddressesHint'), <ApartmentOutlined />,
          <div className="vela-protocol-list">
            <ProtocolStringList name="settings.gateway" label={t('pages.inbounds.info.gateway')}
              placeholder={(index) => index === 0 ? '10.0.0.1/16' : 'fc00::1/64'} />
            <ProtocolStringList name="settings.dns" label="DNS" placeholder={(index) => index === 0 ? '1.1.1.1' : '8.8.8.8'} />
            {fields(toggle('settings.autoSystemDnsToGateway', t(`${formKey}.autoSystemDnsToGateway`),
              t(`${formKey}.autoSystemDnsToGatewayTooltip`)))}
          </div>),
        group('routing', title('routing'), title('tunRoutingHint'), <ControlOutlined />,
          <div className="vela-protocol-list">
            <ProtocolStringList name="settings.autoSystemRoutingTable" label={t('pages.inbounds.info.autoSystemRoutes')}
              hint={t(`${formKey}.autoSystemRoutesTooltip`)} placeholder={(index) => index === 0 ? '0.0.0.0/0' : '::/0'} />
            {fields(text('settings.autoOutboundsInterface', t(`${formKey}.autoOutboundsInterface`), {
              placeholder: 'auto', note: t(`${formKey}.autoOutboundsInterfaceTooltip`),
            }))}
            <ProtocolStringList name="settings.autoSystemWfpBlockLeak" label={t(`${formKey}.autoSystemWfpBlockLeak`)}
              hint={t(`${formKey}.autoSystemWfpBlockLeakTooltip`)} separator={/[,\s]+/}
              suggestions={['all', 'allexceptlan', 'dns', 'windnsclient', 'misconfigtun', 'tcp', 'udp', 'icmp']} />
          </div>),
      ];
    case Protocols.WIREGUARD:
      return [
        group('keys', title('keyPair'), title('keyPairHint'), <KeyOutlined />,
          <ProtocolKeyPair privateName="settings.secretKey" privateLabel={t('pages.xray.wireguard.secretKey')}
            publicLabel={t('pages.xray.wireguard.publicKey')} {...wireguard} />),
        group('addresses', title('addresses'), title('wireguardHint'), <ApartmentOutlined />, fields(
          text('settings.subnetIp', t('pages.xray.wireguard.subnetIp')),
          number('settings.subnetCidr', t('pages.xray.wireguard.subnetCidr'), { min: 1, max: 32 }),
          number('settings.mtu', 'MTU'),
          text('settings.dns', t('pages.inbounds.info.dns')),
          toggle('settings.noKernelTun', t('pages.inbounds.info.noKernelTun')),
        )),
      ];
    case Protocols.MTPROTO:
      return [
        group('connection', title('connection'), title('mtprotoHint'), <ApiOutlined />, fields(
          text('settings.fakeTlsDomain', t(`${formKey}.fakeTlsDomain`), { note: t(`${formKey}.mtprotoFakeTlsDomainHint`) }),
          toggle('settings.proxyProtocolListener', t(`${formKey}.mtgProxyProtocolListener`)),
          <InboundSettingField kind="select" name="settings.preferIp" label={t(`${formKey}.mtgPreferIp`)}
            clearOnEmpty options={[
              { value: '', label: title('automaticIp') },
              ...values('prefer-ipv6', 'prefer-ipv4', 'only-ipv6', 'only-ipv4'),
            ]} />,
          text('settings.publicIpv4', t(`${formKey}.mtgPublicIpv4`), { note: t(`${formKey}.mtgPublicIpHint`) }),
          text('settings.publicIpv6', t(`${formKey}.mtgPublicIpv6`), { note: t(`${formKey}.mtgPublicIpHint`) }),
        )),
        group('routing', title('routing'), title('mtprotoRoutingHint'), <ApartmentOutlined />, fields(
          text('settings.domainFronting.ip', t(`${formKey}.mtgDomainFrontingIp`), { note: t(`${formKey}.mtgDomainFrontingHint`) }),
          number('settings.domainFronting.port', t(`${formKey}.mtgDomainFrontingPort`), { min: 0, max: 65535, placeholder: '443' }),
          toggle('settings.domainFronting.proxyProtocol', t(`${formKey}.mtgDomainFrontingProxyProtocol`)),
          <MtprotoRoutingFields />,
        )),
        group('limits', title('limits'), title('mtprotoLimitsHint'), <ControlOutlined />, fields(
          number('settings.throttleMaxConnections', t(`${formKey}.mtgThrottleMaxConnections`),
            { min: 0, placeholder: '0', note: t(`${formKey}.mtgThrottleMaxConnectionsHint`) }),
          number('settings.pendingHandshakesMaxPerIp', t(`${formKey}.mtgPendingHandshakesMaxPerIp`),
            { min: 0, placeholder: '0', note: t(`${formKey}.mtgPendingHandshakesMaxPerIpHint`) }),
          toggle('settings.debug', t(`${formKey}.mtgDebug`)),
        )),
      ];
    case Protocols.AMNEZIAWG: {
      const awg = (key: string) => t(`pages.xray.amneziawg.${key}`);
      const awgText = (name: string, placeholder?: string, hint?: string) =>
        text(`settings.server.${name}`, awg(name), { placeholder, note: hint && awg(hint) });
      const awgNumber = (name: string, min: number, max?: number) =>
        number(`settings.server.${name}`, awg(name), { min, max });
      return [
        group('keys', title('keyPair'), title('keyPairHint'), <KeyOutlined />,
          <ProtocolKeyPair privateName="settings.server.privateKey" privateLabel={awg('privateKey')}
            publicLabel={awg('publicKey')} publicKey={amneziawg.publicKey} regenerate={amneziawg.regenerate} />),
        group('addresses', title('addresses'), title('amneziawgAddressesHint'), <ApartmentOutlined />, fields(
          awgText('subnetIp', '10.8.1.0'), awgNumber('subnetCidr', 1, 32), awgNumber('mtu', 1),
          awgText('primaryDns'), awgText('secondaryDns'), awgText('externalInterface', 'eth0', 'externalInterfaceHint'),
          toggle('settings.server.ipv6Enabled', awg('ipv6Enabled')),
          awgText('ipv6Subnet', undefined, 'ipv6SubnetHint'),
          awgText('ipv6ExternalInterface', 'eth0', 'ipv6ExternalInterfaceHint'),
        )),
        group('obfuscation', awg('obfuscation'), title('parametersHint'), <ControlOutlined />, fields(
          <div className="vela-protocol-actions"><button type="button" className="vela-protocol-action"
            onClick={amneziawg.regenerateParameters}>{awg('regenerateObfuscation')}</button></div>,
          ...['jc', 'jmin', 'jmax'].map((key) => awgNumber(key, 0)),
          ...[1552, 1608, 1636, 32].map((max, i) => awgNumber(`s${i + 1}`, 0, max)),
          ...[1, 2, 3, 4].map((i) => awgText(`h${i}`, undefined, i === 1 ? 'hHint' : undefined)),
          ...[1, 2, 3, 4, 5].map((i) => awgText(`i${i}`, undefined, i === 1 ? 'i1Hint' : undefined)),
          awgText('headerProtectionKey', undefined, 'headerProtectionKeyHint'),
          awgText('contentPaddingAddition', '8-64', 'contentPaddingAdditionHint'),
        )),
        group('advanced', t('pages.inbounds.advancedTitle'), title('amneziawgAdvancedHint'), <SafetyCertificateOutlined />,
          fields(
            awgText('rekeyAfterTime', '100-160', 'timingRangeHint'),
            awgText('rekeyTimeout', '3-10'), awgText('rejectAfterTime', '190-250'),
            awgText('keepaliveTimeout', '8-20'), awgText('maxHandshakeAttempts', '15-50', 'maxHandshakeAttemptsHint'),
            toggle('settings.server.randomTrailers', awg('randomTrailers'), awg('randomTrailersHint')),
            toggle('settings.server.disableCookies', awg('disableCookies'), awg('disableCookiesHint')),
            <AmneziawgKernelField />,
          )),
      ];
    }
    case Protocols.TUIC: {
      const tuic = (name: string) => t(`pages.xray.tuic.${name}`);
      return [
        group('certificate', title('certificate'), title('certificateHint'), <SafetyCertificateOutlined />,
          <TuicMobileCertificate />),
        group('connection', title('connection'), title('tuicHint'), <ApiOutlined />,
          <div className="vela-protocol-list">
            {fields(select('settings.server.congestion_control', tuic('congestionControl'), [
              { value: 'bbr', label: 'BBR' },
              { value: 'cubic', label: 'CUBIC' },
              { value: 'new_reno', label: 'New Reno' },
            ], tuic('congestionControlHint')),
            select('settings.server.udp_relay_mode', tuic('udpRelayMode'), [
              { value: 'native', label: 'Native (Recommended)' }, { value: 'quic', label: 'QUIC' },
            ], tuic('udpRelayModeHint')))}
            <ProtocolStringList name="settings.server.alpn" label={tuic('alpn')} separator={/,/}
              suggestions={['h3', 'spdy/3.1']} />
          </div>),
        group('advanced', t('pages.inbounds.advancedTitle'), title('tuicAdvancedHint'), <ControlOutlined />, fields(
          toggle('settings.server.zero_rtt_handshake', tuic('zeroRttHandshake')),
          select('settings.server.log_level', tuic('logLevel'), [
            { value: 'info', label: 'Info' }, { value: 'warn', label: 'Warn' },
            { value: 'error', label: 'Error' }, { value: 'debug', label: 'Debug' },
          ], tuic('logLevelHint')),
          number('settings.server.max_idle_time', tuic('maxIdleTime'), { min: 1 }),
          number('settings.server.authentication_timeout', tuic('authTimeout'), { min: 1 }),
          number('settings.server.max_udp_relay_packet_size', tuic('maxUdpRelayPacketSize'), { min: 1, max: 65245 }),
        )),
      ];
    }
    case Protocols.MASQUE:
      return [
        group('addresses', title('addresses'), title('masqueHint'), <ApartmentOutlined />,
          <div className="vela-protocol-list">
            <ProtocolStringList name="settings.address" label={t(`${formKey}.masque.addressPool`)}
              hint={t(`${formKey}.masque.addressPoolDesc`)} separator={/[,\s]+/} />
            {fields(number('settings.mtu', t('pages.inbounds.info.mtu'), { min: 1280, max: 65535, placeholder: '1280' }))}
          </div>),
      ];
    default:
      return [];
  }
}

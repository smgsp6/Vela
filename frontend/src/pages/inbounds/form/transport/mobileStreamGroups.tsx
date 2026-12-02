import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ApartmentOutlined, ApiOutlined, ControlOutlined, FileTextOutlined } from '@ant-design/icons';
import { Protocols } from '@/schemas/primitives';
import { MASQUE_DEFAULT_PATH } from '@/schemas/protocols/stream/masque';
import MobileXDrive from './MobileXDrive';
import MobileXhttp, { XhttpDownloadFields } from './MobileXhttp';
import { HysteriaPage, RawStreamFields, StreamFieldCard, StreamHeaders, streamNumber, streamText, streamToggle } from './MobileStreamFields';

export interface StreamGroup {
  key: string;
  title: string;
  description: string;
  icon: ReactNode;
  content?: ReactNode;
  inlineFields?: ReactNode;
}

export function mobileStreamGroups(t: TFunction, {
  network, protocol, rawHttp, onInvalidTemplate,
}: { network: string; protocol: string; rawHttp: boolean; onInvalidTemplate: (invalid: boolean) => void }): StreamGroup[] {
  const label = (key: string) => t(`pages.inbounds.form.${key}`);
  const heading = (key: string) => label(`mobileStream.${key}`);
  const connection = (description: string, content: ReactNode) => ({
    key: 'connection', title: heading('connection'), description, icon: <ApiOutlined />, content,
  });
  const group = (key: string, title: string, description: string, icon: ReactNode, content: ReactNode) =>
    ({ key, title, description, icon, content });
  const prefix = (transport: string) => `streamSettings.${transport}Settings` as const;

  if (protocol === Protocols.HYSTERIA) {
    return [
      connection(heading('hysteriaHint'), <StreamFieldCard>
        {streamNumber('streamSettings.hysteriaSettings.version', label('version'), { min: 2, max: 2, disabled: true })}
        {streamNumber('streamSettings.hysteriaSettings.udpIdleTimeout', label('udpIdleTimeout'), { min: 2, max: 600 })}
      </StreamFieldCard>),
      group('hysteria-page', label('masquerade'), heading('hysteriaPageHint'), <FileTextOutlined />, <HysteriaPage />),
    ];
  }
  if (protocol === Protocols.MASQUE) {
    return [connection(heading('masqueHint'), <StreamFieldCard>
      {streamText('streamSettings.masqueSettings.path', t('path'), { placeholder: MASQUE_DEFAULT_PATH })}
    </StreamFieldCard>)];
  }
  if (protocol === Protocols.WIREGUARD || protocol === Protocols.TUNNEL || protocol === Protocols.TUIC) return [];

  switch (network) {
    case 'tcp':
    case 'raw':
      return [
        connection(heading('rawHint'), <RawStreamFields section="connection" />),
        ...(rawHttp ? [
          group('http-request', heading('httpRequest'), heading('httpRequestHint'), <FileTextOutlined />,
            <RawStreamFields section="request" />),
          group('http-response', heading('httpResponse'), heading('httpResponseHint'), <FileTextOutlined />,
            <RawStreamFields section="response" />),
        ] : []),
      ];
    case 'ws':
    case 'httpupgrade':
      return [
        {
          ...connection(heading(network === 'ws' ? 'wsHint' : 'httpUpgradeHint'), <StreamFieldCard>
            {network === 'ws' && streamNumber('streamSettings.wsSettings.heartbeatPeriod', label('heartbeatPeriod'), { min: 0 })}
            {streamToggle(`${prefix(network)}.acceptProxyProtocol`, label('proxyProtocol'))}
          </StreamFieldCard>),
          title: heading('connectionOptions'),
          inlineFields: <StreamFieldCard>
            {streamText(`${prefix(network)}.host`, t('host'))}
            {streamText(`${prefix(network)}.path`, t('path'))}
          </StreamFieldCard>,
        },
        group('headers', label('headers'), heading('headersHint'), <FileTextOutlined />,
          <StreamHeaders name={`${prefix(network)}.headers`} />),
      ];
    case 'grpc':
      return [connection(heading('grpcHint'), <StreamFieldCard>
        {streamText('streamSettings.grpcSettings.serviceName', label('serviceName'))}
        {streamText('streamSettings.grpcSettings.authority', label('authority'))}
        {streamToggle('streamSettings.grpcSettings.multiMode', label('multiMode'))}
      </StreamFieldCard>)];
    case 'kcp':
      return [connection(heading('kcpHint'), <StreamFieldCard>
        {streamNumber('streamSettings.kcpSettings.mtu', 'MTU', { min: 21, max: 1460 })}
        {streamNumber('streamSettings.kcpSettings.tti', label('ttiMs'), { min: 10, max: 100 })}
        {streamNumber('streamSettings.kcpSettings.downlinkCapacity', label('downlinkMbps'), { min: 0 })}
        {streamNumber('streamSettings.kcpSettings.uplinkCapacity', label('uplinkMbps'), { min: 0 })}
        {streamNumber('streamSettings.kcpSettings.cwndMultiplier', label('cwndMultiplier'), { min: 1 })}
        {streamNumber('streamSettings.kcpSettings.maxSendingWindow', label('maxSendingWindow'), { min: 0 })}
      </StreamFieldCard>)];
    case 'xhttp':
      return [
        connection(heading('xhttpHint'), <MobileXhttp section="connection" />),
        group('download', label('separateDownload'), heading('downloadHint'), <ApartmentOutlined />, <XhttpDownloadFields />),
        group('headers', label('headers'), heading('xhttpHeadersHint'), <FileTextOutlined />, <MobileXhttp section="headers" />),
        group('session', heading('session'), heading('sessionHint'), <ControlOutlined />, <MobileXhttp section="session" />),
        group('xmux', 'XMUX', heading('xmuxHint'), <ControlOutlined />, <MobileXhttp section="xmux" />),
      ];
    case 'xdrive':
      return [
        connection(heading('xdriveHint'), <MobileXDrive section="connection" onInvalidTemplate={onInvalidTemplate} />),
        group('tuning', heading('tuning'), heading('xdriveTuningHint'), <ControlOutlined />,
          <MobileXDrive section="tuning" onInvalidTemplate={onInvalidTemplate} />),
      ];
    default:
      return [];
  }
}

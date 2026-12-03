import { TrafficInlinePair } from '@/components/utility/TrafficAmount';
import TrafficBreakdown from '@/components/utility/TrafficBreakdown';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Table, Tag, Tooltip } from 'antd';
import { ExportOutlined, ThunderboltOutlined, LoadingOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';

import { SizeFormatter } from '@/utils';
import { OutboundProtocols as Protocols } from '@/schemas/primitives';
import type {
  OutboundTestMode,
  OutboundTestState,
  OutboundTrafficRow,
} from '@/hooks/useXraySetting';

import type { OutboundRow } from './outbounds-tab-types';
import TestResultPopover from './TestResultPopover';
import {
  effectiveTestMode,
  isTesting,
  isUntestable,
  outboundAddresses,
  showSecurity,
  testModeLabel,
  testResult,
  trafficFor,
} from './outbounds-tab-helpers';

interface SubscriptionOutboundsProps {
  subscriptionOutbounds: unknown[];
  outboundsTraffic: OutboundTrafficRow[];
  subscriptionTestStates: Record<string, OutboundTestState>;
  testMode: OutboundTestMode;
  isMobile: boolean;
  onTestSubscription: (outbound: Record<string, unknown>, mode: string) => void;
}

// Read-only view of outbounds imported from active subscriptions. They are not
// part of the editable template (so no edit/delete/move), but traffic is matched
// by tag and they can be latency-tested via the same backend endpoint.
export default function SubscriptionOutbounds({
  subscriptionOutbounds,
  outboundsTraffic,
  subscriptionTestStates,
  testMode,
  isMobile,
  onTestSubscription,
}: SubscriptionOutboundsProps) {
  const { t } = useTranslation();
  const [mobileKey, setMobileKey] = useState<number | null>(null);

  const rows = useMemo<OutboundRow[]>(
    () =>
      (subscriptionOutbounds || []).map((o, i) => ({ ...(o as object), key: i }) as OutboundRow),
    [subscriptionOutbounds],
  );

  if (rows.length === 0) return null;

  const identityCell = (record: OutboundRow) => (
    <div className="identity-cell">
      <Tooltip title={record.tag}>
        <span className="tag-name">{record.tag || '—'}</span>
      </Tooltip>
      <div className="protocol-line">
        <Tag color="green">{record.protocol}</Tag>
        {[Protocols.VMess, Protocols.VLESS, Protocols.Trojan, Protocols.Shadowsocks].includes(
          record.protocol as never,
        ) && (
          <>
            <Tag>{record.streamSettings?.network}</Tag>
            {showSecurity(record.streamSettings?.security) && (
              <Tag color="purple">{record.streamSettings?.security}</Tag>
            )}
          </>
        )}
      </div>
    </div>
  );

  const addressCell = (record: OutboundRow) => {
    const addrs = outboundAddresses(record);
    return (
      <div className="address-list">
        {addrs.length === 0 ? (
          <span className="empty">—</span>
        ) : (
          addrs.map((addr) => (
            <Tooltip key={addr} title={addr}>
              <span className="address-pill">{addr}</span>
            </Tooltip>
          ))
        )}
      </div>
    );
  };

  const trafficCell = (record: OutboundRow) => {
    const tr = trafficFor(outboundsTraffic, record);
    return (
      <TrafficInlinePair download={SizeFormatter.sizeFormat(tr.down)}
        upload={SizeFormatter.sizeFormat(tr.up)} />
    );
  };

  const latencyCell = (record: OutboundRow) => {
    const key = record.tag || '';
    const r = testResult(subscriptionTestStates, key);
    if (!r)
      return isTesting(subscriptionTestStates, key) ? (
        <LoadingOutlined aria-label={t('loading')} />
      ) : (
        <span className="empty">—</span>
      );
    return <TestResultPopover result={r} />;
  };

  const testButton = (record: OutboundRow) => {
    const key = record.tag || '';
    return (
      <Tooltip title={`${t('check')} (${testModeLabel(effectiveTestMode(record, testMode), t)})`}>
        <Button
          aria-label={t('check')}
          type="primary"
          shape="circle"
          size={isMobile ? 'small' : undefined}
          loading={isTesting(subscriptionTestStates, key)}
          disabled={!record.tag || isUntestable(record) || isTesting(subscriptionTestStates, key)}
          icon={<ThunderboltOutlined aria-hidden />}
          onClick={() => onTestSubscription(record as unknown as Record<string, unknown>, testMode)}
        />
      </Tooltip>
    );
  };

  const header = (
    <div className="subscription-outbounds-head">
      <div className="subscription-outbounds-title">
        {t('pages.xray.outboundSub.fromSubsTitle')}
      </div>
      <div className="subscription-outbounds-desc">{t('pages.xray.outboundSub.fromSubsDesc')}</div>
    </div>
  );

  if (isMobile) {
    const selected = rows.find((row) => row.key === mobileKey);
    const key = selected?.tag || '';
    const result = testResult(subscriptionTestStates, key);
    const traffic = selected && trafficFor(outboundsTraffic, selected);
    return (
      <>
        <ClientMobileGroup title={t('pages.xray.outboundSub.title')}>
          {rows.map((record) => (
            <ClientMobileEntry key={record.key} icon={<ExportOutlined />} detail={record.protocol} onClick={() => setMobileKey(record.key)}>
              {record.tag || '—'}
            </ClientMobileEntry>
          ))}
        </ClientMobileGroup>
        {selected && traffic && (
          <MobilePanelSurface mode="screen" title={key || '—'} className="vela-management-task" bottomBack
            onClose={() => setMobileKey(null)}>
            <div className="vela-client-mobile-stack">
              <ClientMobileGroup>
                <TrafficBreakdown download={traffic.down} upload={traffic.up} />
                {outboundAddresses(selected).map((address) => <ClientMobileValue key={address} label={t('pages.inbounds.address')}>{address}</ClientMobileValue>)}
                <ClientMobileEntry icon={<ThunderboltOutlined />} next={false}
                  disabled={!key || isUntestable(selected) || isTesting(subscriptionTestStates, key)}
                  onClick={() => onTestSubscription(selected as unknown as Record<string, unknown>, testMode)}>{t('check')}</ClientMobileEntry>
              </ClientMobileGroup>
              {result && (
                <ClientMobileGroup>
                  <ClientMobileValue label={testModeLabel(String(result.mode ?? testMode), t)}>
                    {result.success ? result.delay + ' ms' : result.error || t('somethingWentWrong')}
                  </ClientMobileValue>
                  {result.endpoints?.map((endpoint) => (
                    <ClientMobileValue key={endpoint.address} label={endpoint.address}>
                      {endpoint.success ? endpoint.delay + ' ms' : endpoint.error || t('somethingWentWrong')}
                    </ClientMobileValue>
                  ))}
                  {typeof result.httpStatus === 'number' && (
                    <ClientMobileValue label={t('pages.xray.outbound.httpStatus')}>{result.httpStatus}</ClientMobileValue>
                  )}
                  {([
                    ['breakdownConnect', result.connectMs], ['breakdownTls', result.tlsMs], ['breakdownTtfb', result.ttfbMs],
                  ] as const).map(([label, value]) => typeof value === 'number' && (
                    <ClientMobileValue key={label} label={t('pages.xray.outbound.' + label)}>{value} ms</ClientMobileValue>
                  ))}
                </ClientMobileGroup>
              )}
            </div>
          </MobilePanelSurface>
        )}
      </>
    );
  }

  const columns: ColumnsType<OutboundRow> = [
    {
      title: '#',
      key: 'num',
      align: 'center',
      width: 60,
      render: (_v, _record, index) => <span className="row-index">{index + 1}</span>,
    },
    {
      title: t('pages.xray.outbound.tag'),
      key: 'identity',
      align: 'left',
      render: (_v, record) => identityCell(record),
    },
    {
      title: t('pages.inbounds.address'),
      key: 'address',
      align: 'left',
      render: (_v, record) => addressCell(record),
    },
    {
      title: t('pages.inbounds.traffic'),
      key: 'traffic',
      align: 'left',
      width: 200,
      render: (_v, record) => trafficCell(record),
    },
    {
      title: t('pages.nodes.latency'),
      key: 'testResult',
      align: 'left',
      width: 140,
      render: (_v, record) => latencyCell(record),
    },
    {
      title: t('check'),
      key: 'test',
      align: 'center',
      width: 80,
      render: (_v, record) => testButton(record),
    },
  ];

  return (
    <div className="subscription-outbounds" style={{ marginTop: 16 }}>
      {header}
      <Table
        columns={columns}
        dataSource={rows}
        rowKey={(r) => r.key}
        pagination={false}
        size="small"
      />
    </div>
  );
}

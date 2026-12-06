import TrafficBreakdown from '@/components/utility/TrafficBreakdown';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DeleteOutlined, EditOutlined, ExportOutlined, EyeOutlined, EyeInvisibleOutlined,
  RetweetOutlined, ThunderboltOutlined, VerticalAlignTopOutlined,
} from '@ant-design/icons';

import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import type { OutboundTestMode, OutboundTestState, OutboundTrafficRow } from '@/hooks/useXraySetting';
import type { OutboundRow } from './outbounds-tab-types';
import { countryFlag, countryName, isTesting, isUntestable, outboundAddresses, showSecurity, testModeLabel, testResult, trafficFor } from './outbounds-tab-helpers';

interface OutboundCardListProps {
  rows: OutboundRow[];
  testMode: OutboundTestMode;
  outboundsTraffic: OutboundTrafficRow[];
  outboundTestStates: Record<number, OutboundTestState>;
  setFirst: (idx: number) => void;
  openEdit: (idx: number) => void;
  onResetTraffic: (tag: string) => void;
  confirmDelete: (idx: number) => void;
  onTest: (index: number, mode: string) => void;
}

export default function OutboundCardList({
  rows, testMode, outboundsTraffic, outboundTestStates, setFirst, openEdit, onResetTraffic, confirmDelete, onTest,
}: OutboundCardListProps) {
  const { t, i18n } = useTranslation();
  const [activeKey, setActiveKey] = useState<number | null>(null);
  const [showIp, setShowIp] = useState(false);
  const index = rows.findIndex((record) => record.key === activeKey);
  const active = rows[index];
  const title = (record: OutboundRow) => record.tag || '#' + (record.key + 1);
  const traffic = active && trafficFor(outboundsTraffic, active);
  const result = active && testResult(outboundTestStates, active.key);
  const egress = result?.egress;
  const breakdown = [
    [t('pages.xray.outbound.httpStatus'), result?.httpStatus],
    [t('pages.xray.outbound.breakdownConnect'), result?.connectMs],
    [t('pages.xray.outbound.breakdownTls'), result?.tlsMs],
    [t('pages.xray.outbound.breakdownTtfb'), result?.ttfbMs],
  ] as const;

  if (!rows.length) return <p className="vela-management-note">{t('noData')}</p>;
  return (
    <>
      <ClientMobileGroup>
        {rows.map((record) => (
          <ClientMobileEntry key={record.key} icon={<ExportOutlined />}
            detail={[record.protocol, record.streamSettings?.network, showSecurity(record.streamSettings?.security) && record.streamSettings?.security].filter(Boolean).join(' · ')}
            onClick={() => { setActiveKey(record.key); setShowIp(false); }}>{title(record)}</ClientMobileEntry>
        ))}
      </ClientMobileGroup>
      {active && traffic && (
        <MobilePanelSurface mode="screen" className="vela-management-task" bottomBack title={title(active)}
          onClose={() => setActiveKey(null)}>
          <div className="vela-client-mobile-stack">
            <ClientMobileGroup>
              <TrafficBreakdown download={traffic.down} upload={traffic.up} />
              {outboundAddresses(active).map((address) => <ClientMobileValue key={address} label={t('address')}>{address}</ClientMobileValue>)}
              {egress && (
                <ClientMobileEntry next={false} icon={showIp ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                  detail={[countryFlag(egress.country), countryName(egress.country, i18n.language), showIp && egress.ipv4, showIp && egress.ipv6].filter(Boolean).join(' ')}
                  onClick={() => setShowIp((value) => !value)}>{t('pages.xray.outbound.egress')}</ClientMobileEntry>
              )}
            </ClientMobileGroup>
            <ClientMobileGroup>
              <ClientMobileEntry icon={<ThunderboltOutlined />} next={false}
                disabled={isUntestable(active) || isTesting(outboundTestStates, active.key)}
                onClick={() => onTest(active.key, testMode)}>{t('check')}</ClientMobileEntry>
              {result && (
                <>
                  <ClientMobileValue label={testModeLabel(String(result.mode ?? testMode), t)}>
                    {result.success ? result.delay + ' ms' : result.error || t('somethingWentWrong')}
                  </ClientMobileValue>
                  {result.endpoints?.map((endpoint) => (
                    <ClientMobileValue key={endpoint.address} label={endpoint.address}>
                      {endpoint.success ? endpoint.delay + ' ms' : endpoint.error || t('somethingWentWrong')}
                    </ClientMobileValue>
                  ))}
                  {breakdown.map(([label, value], i) => typeof value === 'number' &&
                    <ClientMobileValue key={label} label={label}>{value}{i > 0 ? ' ms' : ''}</ClientMobileValue>)}
                </>
              )}
            </ClientMobileGroup>
            <ClientMobileGroup>
              <ClientMobileEntry icon={<EditOutlined />} onClick={() => openEdit(index)}>{t('edit')}</ClientMobileEntry>
              <ClientMobileEntry icon={<VerticalAlignTopOutlined />} next={false} disabled={index < 1}
                onClick={() => { setFirst(index); setActiveKey(rows[0]?.key ?? null); }}>{t('pages.xray.outbound.moveToTop')}</ClientMobileEntry>
              <ClientMobileEntry icon={<RetweetOutlined />} next={false}
                onClick={() => onResetTraffic(active.tag || '')}>{t('pages.inbounds.resetTraffic')}</ClientMobileEntry>
            </ClientMobileGroup>
            <ClientMobileGroup>
              <ClientMobileEntry icon={<DeleteOutlined />} danger next={false}
                onClick={() => { confirmDelete(index); setActiveKey(null); }}>{t('delete')}</ClientMobileEntry>
            </ClientMobileGroup>
          </div>
        </MobilePanelSurface>
      )}
    </>
  );
}

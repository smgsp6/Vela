import InboundEditorDialog from '@/pages/inbounds/InboundEditorDialog';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'antd';

import { SizeFormatter, IntlUtil, ColorUtils } from '@/utils';
import { InfinityIcon } from '@/components/ui';
import type { NodeRecord } from '@/api/queries/useNodesQuery';
import { InboundTrafficPair } from '../InboundMobileSummary';

import {
  readStreamHints,
  networkLabel,
  networkL4,
  shadowsocksNetworkLabel,
  tunnelNetworkLabel,
  mixedNetworkLabel,
} from './helpers';
import { InboundSpeedTag, isActiveSpeed } from './InboundSpeedTag';
import type { ClientCountEntry, DBInboundRecord, InboundSpeedEntry } from './types';

interface InboundStatsModalProps {
  open: boolean;
  record: DBInboundRecord | null;
  hasActiveNode: boolean;
  nodesById: Map<number, NodeRecord>;
  clientCount: Record<number, ClientCountEntry>;
  inboundSpeed: Record<number, InboundSpeedEntry>;
  trafficDiff: number;
  expireDiff: number;
  onClose: () => void;
  onReset?: () => void;
}

function StatValue({ children, tone }: { children: ReactNode; tone?: string }) {
  const emphasis = tone === 'error' || tone === 'warning' || tone === 'offline' ? tone : undefined;
  return <span className="vela-inbound-stat-value" data-tone={emphasis}>{children}</span>;
}

export default function InboundStatsModal({
  open,
  record,
  hasActiveNode,
  nodesById,
  clientCount,
  inboundSpeed,
  trafficDiff,
  expireDiff,
  onClose,
  onReset,
}: InboundStatsModalProps) {
  const { t } = useTranslation();
  // The expiry tag colours against the current time; a state-backed clock keeps
  // render pure and still refreshes the tag while the modal stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [open]);

  return (
    <InboundEditorDialog
      open={open}
      footer={onReset ? <Button onClick={onReset}>{t('pages.inbounds.resetTraffic')}</Button> : null}
      width={360}
      centered
      title={record ? `#${record.id} ${record.remark || ''}`.trim() : ''}
      onCancel={onClose}
      destroyOnHidden
    >
      {record && (
        <div className="vela-inbound-summary vela-inbound-stats">
          <InboundTrafficPair down={record.down} up={record.up} />
          <div className="stat-row">
            <span className="stat-label">{t('pages.inbounds.protocol')}</span>
            <StatValue>{record.protocol}</StatValue>
            {(record.isWireguard || record.isHysteria) && <StatValue>UDP</StatValue>}
            {record.isSS &&
              (() => {
                const stream = readStreamHints(record.streamSettings);
                return (
                  <>
                    <StatValue>{shadowsocksNetworkLabel(record.settings)}</StatValue>
                    {stream.isTls && <StatValue>TLS</StatValue>}
                  </>
                );
              })()}
            {record.isTunnel && <StatValue>{tunnelNetworkLabel(record.settings)}</StatValue>}
            {record.isMixed && <StatValue>{mixedNetworkLabel(record.settings)}</StatValue>}
            {(record.isVMess || record.isVLess || record.isTrojan) &&
              (() => {
                const stream = readStreamHints(record.streamSettings);
                const l4 = networkL4(stream.network);
                return (
                  <>
                    <StatValue>{networkLabel(stream.network)}</StatValue>
                    {l4 && <StatValue>{l4}</StatValue>}
                    {stream.isTls && <StatValue>TLS</StatValue>}
                    {stream.isReality && <StatValue>Reality</StatValue>}
                  </>
                );
              })()}
          </div>
          <div className="stat-row">
            <span className="stat-label">{t('pages.inbounds.port')}</span>
            <StatValue>{record.port}</StatValue>
          </div>
          {hasActiveNode && (
            <div className="stat-row">
              <span className="stat-label">{t('pages.inbounds.node')}</span>
              {record.nodeId == null ? (
                <StatValue>{t('pages.inbounds.localPanel')}</StatValue>
              ) : nodesById.get(record.nodeId) ? (
                <StatValue tone={nodesById.get(record.nodeId)!.status === 'online' ? undefined : 'offline'}>
                  {nodesById.get(record.nodeId)!.name}
                </StatValue>
              ) : (
                <StatValue tone="warning">#{record.nodeId}</StatValue>
              )}
            </div>
          )}
          <div className="stat-row">
            <span className="stat-label">{t('pages.inbounds.traffic')}</span>
            <StatValue tone={ColorUtils.usageColor(record.up + record.down, trafficDiff, record.total)}>
              {SizeFormatter.sizeFormat(record.up + record.down)} /{' '}
              {record.total > 0 ? SizeFormatter.sizeFormat(record.total) : <InfinityIcon />}
            </StatValue>
          </div>
          {(() => {
            const speed = inboundSpeed[record.id];
            if (!isActiveSpeed(speed)) return null;
            return (
              <div className="stat-row">
                <span className="stat-label">{t('pages.inbounds.speed')}</span>
                <InboundSpeedTag speed={speed} />
              </div>
            );
          })()}
          {clientCount[record.id] && (
            <div className="stat-row">
              <span className="stat-label">{t('clients')}</span>
              <StatValue>
                {clientCount[record.id].clients}
              </StatValue>
              {clientCount[record.id].online.length > 0 && (
                <StatValue>
                  {clientCount[record.id].online.length} {t('online')}
                </StatValue>
              )}
              {clientCount[record.id].depleted.length > 0 && (
                <StatValue tone="error">
                  {clientCount[record.id].depleted.length} {t('depleted')}
                </StatValue>
              )}
              {clientCount[record.id].expiring.length > 0 && (
                <StatValue tone="warning">
                  {clientCount[record.id].expiring.length} {t('depletingSoon')}
                </StatValue>
              )}
            </div>
          )}
          <div className="stat-row">
            <span className="stat-label">{t('pages.inbounds.expireDate')}</span>
            {record.expiryTime > 0 ? (
              <StatValue tone={ColorUtils.usageColor(now, expireDiff, record._expiryTime)}>
                {IntlUtil.formatRelativeTime(record.expiryTime)}
              </StatValue>
            ) : (
              <StatValue>
                <InfinityIcon />
              </StatValue>
            )}
          </div>
        </div>
      )}
    </InboundEditorDialog>
  );
}

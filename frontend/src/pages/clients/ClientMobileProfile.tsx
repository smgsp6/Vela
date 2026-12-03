import TrafficBreakdown from '@/components/utility/TrafficBreakdown';
import type { ReactNode } from 'react';
import {
  ApiOutlined,
  ClockCircleOutlined,
  IdcardOutlined,
  LinkOutlined,
  ProfileOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
  ClientMobileEntry,
  ClientMobileGroup,
  ClientMobileValue,
} from '@/components/clients/ClientMobileCards';
import { QrPanel } from '@/pages/inbounds/qr';
import PanelLink from '@/components/utility/PanelLink';
import { IntlUtil, SizeFormatter } from '@/utils';
import type { ClientRecord, InboundOption } from '@/hooks/useClients';
import { formatInboundLabel } from '@/lib/inbounds/label';
import { isPostQuantumLink } from '@/lib/xray/inbound-link';
import { linkMetaText, parseLinkParts } from '@/lib/xray/link-label';

export const clientProfileTitles: Record<string, string> = {
  basic: 'pages.clients.tabBasics',
  credentials: 'pages.clients.tabCredentials',
  limits: 'pages.inbounds.expireDate',
  links: 'pages.clients.tabLinks',
};

type SubscriptionFormat = 'standard' | 'json' | 'clash';

export interface ClientMobileSubscription {
  format: SubscriptionFormat;
  label: string;
  url: string;
}

interface ClientMobileProfileProps {
  client: ClientRecord;
  online: boolean;
  speed?: { down: number; up: number };
  section: string | null;
  qrKey: string | null;
  onSection: (section: string) => void;
  onQr: (key: string, label: string) => void;
  expiryLabel: (timestamp?: number) => string;
  dateLabel: (timestamp?: number) => string;
  inboundsById: Record<number, InboundOption>;
  remaining: number;
  subscriptions: ClientMobileSubscription[];
  downloadingFormat: SubscriptionFormat | null;
  onDownload: (url: string, format: SubscriptionFormat) => void;
  links: string[];
  devices: ReactNode;
  onCopy: (value: string) => void;
  onIps: () => void;
  onHwids: () => void;
}

export default function ClientMobileProfile({
  client,
  online,
  speed,
  section,
  qrKey,
  onSection,
  onQr,
  expiryLabel,
  dateLabel,
  inboundsById,
  remaining,
  subscriptions,
  downloadingFormat,
  onDownload,
  links,
  devices,
  onCopy,
  onIps,
  onHwids,
}: ClientMobileProfileProps) {
  const { t } = useTranslation();
  const traffic = client.traffic;
  const credentials = [
    { label: t('pages.clients.subId'), value: client.subId },
    ...(client.uuid ? [{ label: t('pages.clients.uuid'), value: client.uuid }] : []),
    ...(client.password ? [{ label: t('password'), value: client.password }] : []),
    ...(client.auth ? [{ label: t('pages.clients.auth'), value: client.auth }] : []),
  ];

  if (section === 'basic') {
    return (
      <div className="vela-client-mobile-stack" data-client-profile="basic">
        <ClientMobileGroup>
          <ClientMobileValue label={t('pages.clients.email')}>
            {client.email || t('none')}
          </ClientMobileValue>
          {client.group && (
            <ClientMobileValue label={t('pages.clients.group')}>{client.group}</ClientMobileValue>
          )}
          {client.comment && (
            <ClientMobileValue label={t('pages.clients.comment')}>
              {client.comment}
            </ClientMobileValue>
          )}
          <ClientMobileValue label={t('pages.inbounds.createdAt')}>
            {dateLabel(client.createdAt)}
          </ClientMobileValue>
          <ClientMobileValue label={t('pages.inbounds.updatedAt')}>
            {dateLabel(client.updatedAt)}
          </ClientMobileValue>
        </ClientMobileGroup>
        <ClientMobileGroup title={t('pages.clients.attachedInbounds')}>
          {client.inboundIds?.length ? (
            client.inboundIds.map((id) => {
              const inbound = inboundsById[id];
              return (
                <ClientMobileValue
                  key={id}
                  label={formatInboundLabel(inbound?.tag, inbound?.remark)}
                >
                  {inbound?.protocol?.toUpperCase() || `#${id}`}
                </ClientMobileValue>
              );
            })
          ) : (
            <p className="vela-client-mobile-hint">{t('noData')}</p>
          )}
        </ClientMobileGroup>
      </div>
    );
  }

  if (section === 'credentials') {
    return (
      <div data-client-profile="credentials">
        <ClientMobileGroup>
          {credentials.map(({ label, value }) => (
            <ClientMobileValue
              key={label}
              label={label}
              onCopy={value ? () => onCopy(value) : undefined}
            >
              {value || '—'}
            </ClientMobileValue>
          ))}
          <ClientMobileValue label={t('pages.clients.flow')}>
            {client.flow || t('none')}
          </ClientMobileValue>
        </ClientMobileGroup>
      </div>
    );
  }

  if (section === 'limits') {
    return (
      <div className="vela-client-mobile-stack" data-client-profile="limits">
        <ClientMobileGroup>
          <ClientMobileValue label={t('pages.inbounds.expireDate')}>
            {expiryLabel(client.expiryTime)}
          </ClientMobileValue>
          {(client.expiryTime ?? 0) > 0 && (
            <p className="vela-client-mobile-hint">
              {IntlUtil.formatRelativeTime(client.expiryTime!)}
            </p>
          )}
          {(traffic?.resetMax ?? 0) > 0 && (
            <ClientMobileValue label={t('pages.clients.renewsUsed')}>
              {traffic?.resetCount ?? 0} / {traffic?.resetMax}
            </ClientMobileValue>
          )}
          <ClientMobileValue label={t('pages.clients.ipLimit')}>
            {client.limitIp || '∞'}
          </ClientMobileValue>
          <ClientMobileValue label={t('pages.clients.limitHwid')}>
            {client.limitHwid || '∞'}
          </ClientMobileValue>
        </ClientMobileGroup>
        <ClientMobileGroup>
          <ClientMobileEntry icon={<ProfileOutlined />} onClick={onIps}>
            {t('pages.clients.ipLog')}
          </ClientMobileEntry>
          <ClientMobileEntry icon={<IdcardOutlined />} onClick={onHwids}>
            {t('pages.clients.hwidLog')}
          </ClientMobileEntry>
        </ClientMobileGroup>
      </div>
    );
  }

  if (section === 'links') {
    const connectionLinks = links.map((url, index) => {
      const parts = parseLinkParts(url);
      const label = (parts && linkMetaText(parts)) || `${t('pages.clients.link')} ${index + 1}`;
      return { key: `link-${index}`, url, label, showQr: !isPostQuantumLink(url) };
    });
    const subscriptionLinks = subscriptions.map(({ format, label, url }) => ({
      key: format,
      url,
      label,
      showQr: true,
    }));
    const activeQr = [...subscriptionLinks, ...connectionLinks].find(
      ({ key, showQr }) => key === qrKey && showQr,
    );
    if (qrKey) {
      return activeQr ? (
        <ClientMobileGroup>
          <QrPanel value={activeQr.url} remark={activeQr.label} mobilePage />
        </ClientMobileGroup>
      ) : (
        <p className="vela-client-mobile-hint">{t('noData')}</p>
      );
    }
    return (
      <div className="vela-client-mobile-stack" data-client-profile="links">
        {subscriptions.length > 0 && (
          <ClientMobileGroup title={t('subscription.title')}>
            {subscriptions.map(({ format, label, url }) => (
              <div key={format} className="vela-client-mobile-link">
                <ClientMobileValue label={label} onCopy={() => onCopy(url)}>
                  <PanelLink href={url}>{client.subId}</PanelLink>
                </ClientMobileValue>
                <div className="vela-client-mobile-link-tools">
                  <button type="button" onClick={() => onQr(format, label)}>
                    {t('qrCode')}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingFormat !== null}
                    onClick={() => onDownload(url, format)}
                  >
                    {downloadingFormat === format ? t('loading') : t('download')}
                  </button>
                </div>
              </div>
            ))}
          </ClientMobileGroup>
        )}
        {connectionLinks.length > 0 && (
          <ClientMobileGroup title={t('pages.inbounds.copyLink')}>
            {connectionLinks.map(({ key, url, label, showQr }) => (
              <div key={key} className="vela-client-mobile-link">
                <ClientMobileValue label={label} onCopy={() => onCopy(url)}>
                  {' '}
                </ClientMobileValue>
                {showQr && (
                  <div className="vela-client-mobile-link-tools">
                    <button type="button" onClick={() => onQr(key, label)}>
                      {t('qrCode')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </ClientMobileGroup>
        )}
        {devices}
        {!subscriptions.length && !connectionLinks.length && !devices && (
          <p className="vela-client-mobile-hint">{t('pages.clients.noLinks')}</p>
        )}
      </div>
    );
  }

  const used = (traffic?.down ?? 0) + (traffic?.up ?? 0);
  const total = client.totalGB ?? 0;
  const quota = total > 0 ? SizeFormatter.sizeFormat(total) : t('subscription.unlimited');
  return (
    <div className="vela-client-mobile-stack" data-client-profile="overview">
      <ClientMobileGroup>
        <ClientMobileValue label={t('status')}>
          {client.enable ? t('enabled') : t('disabled')}
        </ClientMobileValue>
        <ClientMobileValue label={t('pages.clients.online')}>
          <span className={client.enable && online ? undefined : 'vela-client-profile-offline'}>
            {client.enable && online ? t('pages.clients.online') : t('pages.clients.offline')}
          </span>
        </ClientMobileValue>
        <ClientMobileValue label={t('lastOnline')}>
          {dateLabel(traffic?.lastOnline)}
        </ClientMobileValue>
        <ClientMobileValue label={t('lastSubFetch')}>
          {dateLabel(traffic?.lastSubFetch)}
        </ClientMobileValue>
      </ClientMobileGroup>
      <ClientMobileGroup title={t('pages.inbounds.traffic')}>
        <TrafficBreakdown download={traffic?.down ?? 0} upload={traffic?.up ?? 0}
          speed={client.enable && online ? speed ?? { down: 0, up: 0 } : undefined} />
        <ClientMobileValue label={t('pages.clients.trafficUsedDetail')}>
          {SizeFormatter.sizeFormat(used)}
        </ClientMobileValue>
        <ClientMobileValue label={t('pages.clients.fieldDataLimit')}>
          {quota}
        </ClientMobileValue>
        <ClientMobileValue label={t('remained')}>
          {remaining < 0 ? '∞' : SizeFormatter.sizeFormat(remaining)}
        </ClientMobileValue>
      </ClientMobileGroup>
      <ClientMobileGroup>
        <ClientMobileEntry icon={<ProfileOutlined />} onClick={() => onSection('basic')}>
          {t(clientProfileTitles.basic)}
        </ClientMobileEntry>
        <ClientMobileEntry
          icon={<SafetyCertificateOutlined />}
          onClick={() => onSection('credentials')}
        >
          {t(clientProfileTitles.credentials)}
        </ClientMobileEntry>
        <ClientMobileEntry icon={<ClockCircleOutlined />} onClick={() => onSection('limits')}>
          {t(clientProfileTitles.limits)}
        </ClientMobileEntry>
        <ClientMobileEntry icon={<LinkOutlined />} onClick={() => onSection('links')}>
          {t(clientProfileTitles.links)}
        </ClientMobileEntry>
      </ClientMobileGroup>
      <ClientMobileGroup>
        <ClientMobileEntry icon={<ApiOutlined />} onClick={onIps}>
          {t('pages.clients.ipLog')}
        </ClientMobileEntry>
        <ClientMobileEntry icon={<IdcardOutlined />} onClick={onHwids}>
          {t('pages.clients.hwidLog')}
        </ClientMobileEntry>
      </ClientMobileGroup>
    </div>
  );
}

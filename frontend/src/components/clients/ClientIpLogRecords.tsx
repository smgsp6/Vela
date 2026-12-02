import { useTranslation } from 'react-i18next';
import { Tag } from 'antd';
import type { ClientIpInfo } from '@/lib/clients/ip-log';
import { ClientMobileGroup, ClientMobileValue } from './ClientMobileCards';

export default function ClientIpLogRecords({
  entries,
  mobile,
}: {
  entries: ClientIpInfo[];
  mobile: boolean;
}) {
  const { t } = useTranslation();
  if (mobile) {
    return (
      <div className="vela-client-mobile-stack" data-client-ip-log>
        {entries.length === 0 && <p className="vela-client-mobile-hint">{t('tgbot.noIpRecord')}</p>}
        {entries.map((entry, index) => (
          <ClientMobileGroup key={index}>
            <ClientMobileValue label="IP">{entry.ip}</ClientMobileValue>
            {entry.time && (
              <ClientMobileValue label={t('pages.clients.time')}>{entry.time}</ClientMobileValue>
            )}
            {entry.node && (
              <ClientMobileValue label={t('pages.clients.node')}>{entry.node}</ClientMobileValue>
            )}
          </ClientMobileGroup>
        ))}
      </div>
    );
  }
  if (entries.length === 0) return <Tag>{t('tgbot.noIpRecord')}</Tag>;
  return (
    <div style={{ maxHeight: 360, overflowY: 'auto' }}>
      {entries.map((entry, index) => (
        <Tag
          key={index}
          color="blue"
          style={{
            display: 'block',
            width: 'fit-content',
            maxWidth: '100%',
            marginBottom: 6,
            padding: '2px 8px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          }}
        >
          {entry.ip}
          {entry.time ? ` (${entry.time})` : ''}
          {entry.node && (
            <span style={{ marginInlineStart: 6, opacity: 0.85, fontWeight: 600 }}>
              @ {entry.node}
            </span>
          )}
        </Tag>
      ))}
    </div>
  );
}

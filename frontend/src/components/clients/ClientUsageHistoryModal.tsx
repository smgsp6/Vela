import { useContext } from 'react';
import ClientTaskModal, { ClientTaskScope } from './ClientTaskModal';
import {
  ClientMobileEntry,
  ClientMobileGroup,
  ClientMobileTraffic,
  ClientMobileValue,
} from './ClientMobileCards';
import { useClientDetail } from './useClientDetail';
import { useTranslation } from 'react-i18next';
import { Spin, Table, Tag, Typography } from 'antd';

import TrafficAmount from '@/components/utility/TrafficAmount';

import { useClientUsageHistoryQuery } from '@/api/queries/useClientUsageHistoryQuery';
import { useDatepicker } from '@/hooks/useDatepicker';
import { IntlUtil, SizeFormatter } from '@/utils';

interface ClientUsageHistoryModalProps {
  open: boolean;
  email?: string;
  zIndex?: number;
  onClose: () => void;
}

// Reason label for each closed traffic window; unknown reasons stay raw so a
// future reason still renders instead of blanking out.
const REASON_KEYS: Record<string, string> = {
  reset: 'pages.clients.reasonReset',
  renew: 'pages.clients.reasonRenew',
  earlier: 'pages.clients.reasonEarlier',
};

// Human labels for the change-log field names; unknown fields fall back to the
// raw key so a future field still renders instead of blanking out.
const FIELD_KEYS: Record<string, string> = {
  name: 'pages.clients.fieldName',
  subId: 'pages.clients.fieldSubId',
  expiry: 'pages.clients.fieldExpiry',
  dataLimit: 'pages.clients.fieldDataLimit',
  enable: 'pages.clients.fieldEnable',
  renewalPlan: 'pages.clients.fieldRenewalPlan',
  limitIp: 'pages.clients.fieldLimitIp',
  limitHwid: 'pages.clients.fieldLimitHwid',
  adTag: 'pages.clients.fieldAdTag',
  group: 'pages.clients.fieldGroup',
};

function fieldLabel(t: (key: string) => string, field: string): string {
  const key = FIELD_KEYS[field];
  return key ? t(key) : field;
}

function changeValueText(field: string, value: string, formatDate: (ts: number) => string): string {
  if (value === '') return '—';
  if (field === 'expiry') {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return formatDate(n);
  } else if (field === 'dataLimit') {
    const n = Number(value);
    if (Number.isFinite(n)) return SizeFormatter.sizeFormat(n);
  }
  return value;
}

export default function ClientUsageHistoryModal({
  open,
  email,
  zIndex,
  onClose,
}: ClientUsageHistoryModalProps) {
  const { t } = useTranslation();
  const mobile = useContext(ClientTaskScope);
  const section = useClientDetail('usage');
  const { data: history, isFetching, isError } = useClientUsageHistoryQuery(email, open);
  const { datepicker } = useDatepicker();
  const formatDate = (ts: number) => IntlUtil.formatDate(ts, datepicker);

  const bytesCell = (direction: 'download' | 'upload') => (value: number) => (
    <TrafficAmount direction={direction}>{SizeFormatter.sizeFormat(value)}</TrafficAmount>
  );

  const nodeColumns = [
    {
      title: t('pages.clients.node'),
      dataIndex: 'nodeName',
      key: 'nodeName',
      render: (value: string, row: { nodeId: number }) => value || `#${row.nodeId}`,
    },
    {
      title: t('pages.clients.download'),
      dataIndex: 'down',
      key: 'down',
      width: 140,
      align: 'right' as const,
      render: bytesCell('download'),
    },
    {
      title: t('pages.clients.upload'),
      dataIndex: 'up',
      key: 'up',
      width: 140,
      align: 'right' as const,
      render: bytesCell('upload'),
    },
  ];

  const windowColumns = [
    {
      title: t('pages.clients.time'),
      dataIndex: 'at',
      key: 'at',
      width: 160,
      render: formatDate,
    },
    {
      title: t('pages.clients.download'),
      dataIndex: 'down',
      key: 'down',
      width: 110,
      align: 'right' as const,
      render: bytesCell('download'),
    },
    {
      title: t('pages.clients.upload'),
      dataIndex: 'up',
      key: 'up',
      width: 110,
      align: 'right' as const,
      render: bytesCell('upload'),
    },
    {
      title: t('pages.clients.reason'),
      dataIndex: 'reason',
      key: 'reason',
      width: 90,
      render: (value: string) => <Tag>{REASON_KEYS[value] ? t(REASON_KEYS[value]) : value}</Tag>,
    },
  ];

  const changeColumns = [
    {
      title: t('pages.clients.time'),
      dataIndex: 'at',
      key: 'at',
      width: 160,
      render: formatDate,
    },
    {
      title: t('pages.clients.field'),
      dataIndex: 'field',
      key: 'field',
      width: 100,
      render: (value: string) => fieldLabel(t, value),
    },
    {
      title: t('pages.clients.oldValue'),
      dataIndex: 'oldValue',
      key: 'oldValue',
      render: (value: string, row: { field: string }) =>
        changeValueText(row.field, value, formatDate),
    },
    {
      title: t('pages.clients.newValue'),
      dataIndex: 'newValue',
      key: 'newValue',
      render: (value: string, row: { field: string }) =>
        changeValueText(row.field, value, formatDate),
    },
    {
      title: t('pages.clients.source'),
      dataIndex: 'source',
      key: 'source',
      width: 90,
      render: (value: string) => <Tag>{value}</Tag>,
    },
  ];

  const hasContent =
    history !== undefined &&
    (history.lifetimeUp > 0 ||
      history.lifetimeDown > 0 ||
      history.windows.length > 0 ||
      history.nodes.length > 0 ||
      history.changes.length > 0);

  const sections = [
    { key: 'nodes', label: t('pages.clients.usageByNode'), count: history?.nodes.length },
    { key: 'windows', label: t('pages.clients.pastCycles'), count: history?.windows.length },
    { key: 'changes', label: t('pages.clients.changes'), count: history?.changes.length },
  ].filter(({ count }) => count);
  const selectedSection = sections.find(({ key }) => key === section.detail);
  const mobileHistory = history && (
    <div
      className="vela-client-mobile-stack"
      data-client-history={selectedSection?.key ?? 'summary'}
    >
      {!selectedSection && (
        <>
          <ClientMobileGroup title={t('pages.clients.lifetimeTraffic')}>
            <ClientMobileTraffic download={history.lifetimeDown} upload={history.lifetimeUp} />
          </ClientMobileGroup>
          <ClientMobileGroup title={t('pages.clients.currentCycle')}>
            <ClientMobileTraffic download={history.currentDown} upload={history.currentUp} />
          </ClientMobileGroup>
          {sections.length > 0 && (
            <ClientMobileGroup>
              {sections.map(({ key, label, count }) => (
                <ClientMobileEntry key={key} detail={count} onClick={() => section.openDetail(key)}>
                  {label}
                </ClientMobileEntry>
              ))}
            </ClientMobileGroup>
          )}
        </>
      )}
      {selectedSection?.key === 'nodes' &&
        history.nodes.map((row) => (
          <ClientMobileGroup key={row.nodeId} title={row.nodeName || `#${row.nodeId}`}>
            <ClientMobileTraffic download={row.down} upload={row.up} />
          </ClientMobileGroup>
        ))}
      {selectedSection?.key === 'windows' &&
        history.windows.map((row) => (
          <ClientMobileGroup key={row.id} title={formatDate(row.at)}>
            <ClientMobileTraffic download={row.down} upload={row.up} />
            <ClientMobileValue label={t('pages.clients.reason')}>
              {REASON_KEYS[row.reason] ? t(REASON_KEYS[row.reason]) : row.reason}
            </ClientMobileValue>
          </ClientMobileGroup>
        ))}
      {selectedSection?.key === 'changes' &&
        history.changes.map((row) => (
          <ClientMobileGroup key={row.id} title={fieldLabel(t, row.field)}>
            <ClientMobileValue label={t('pages.clients.time')}>
              {formatDate(row.at)}
            </ClientMobileValue>
            <ClientMobileValue label={t('pages.clients.oldValue')}>
              {changeValueText(row.field, row.oldValue, formatDate)}
            </ClientMobileValue>
            <ClientMobileValue label={t('pages.clients.newValue')}>
              {changeValueText(row.field, row.newValue, formatDate)}
            </ClientMobileValue>
            <ClientMobileValue label={t('pages.clients.source')}>{row.source}</ClientMobileValue>
          </ClientMobileGroup>
        ))}
    </div>
  );

  return (
    <ClientTaskModal
      detail
      open={open}
      title={
        mobile && selectedSection
          ? selectedSection.label
          : `${t('pages.clients.usageHistory')}${email ? ` — ${email}` : ''}`
      }
      width={720}
      zIndex={zIndex}
      onCancel={mobile && section.detail !== null ? section.closeDetail : onClose}
      scrollKey={mobile ? (section.detail ?? 'history') : undefined}
      footer={null}
      destroyOnHidden
    >
      {isFetching ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : isError ? (
        <Typography.Text type="secondary">{t('pages.clients.historyError')}</Typography.Text>
      ) : !hasContent ? (
        <Typography.Text type="secondary">{t('pages.clients.noUsageHistory')}</Typography.Text>
      ) : mobile ? (
        mobileHistory
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section>
            <Typography.Title level={5} style={{ marginBottom: 8 }}>
              {t('pages.clients.lifetimeTraffic')}
            </Typography.Title>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ padding: '2px 12px 2px 0' }}>{t('pages.clients.download')}</td>
                  <td style={{ textAlign: 'right' }}>
                    {SizeFormatter.sizeFormat(history!.lifetimeDown)}
                  </td>
                  <td style={{ padding: '2px 12px' }}>{t('pages.clients.upload')}</td>
                  <td style={{ textAlign: 'right' }}>
                    {SizeFormatter.sizeFormat(history!.lifetimeUp)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={4} style={{ color: 'var(--ant-color-text-secondary)' }}>
                    {t('pages.clients.currentCycle')}:{' '}
                    <TrafficAmount direction="download">
                      {SizeFormatter.sizeFormat(history!.currentDown)}
                    </TrafficAmount>
                    {' / '}
                    <TrafficAmount direction="upload">
                      {SizeFormatter.sizeFormat(history!.currentUp)}
                    </TrafficAmount>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
          {history!.nodes.length > 0 && (
            <section>
              <Typography.Title level={5} style={{ marginBottom: 8 }}>
                {t('pages.clients.usageByNode')}
              </Typography.Title>
              <Table
                rowKey="nodeId"
                size="small"
                columns={nodeColumns}
                dataSource={history!.nodes}
                pagination={false}
              />
            </section>
          )}
          {history!.windows.length > 0 && (
            <section>
              <Typography.Title level={5} style={{ marginBottom: 8 }}>
                {t('pages.clients.pastCycles')}
              </Typography.Title>
              <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                <Table
                  rowKey="id"
                  size="small"
                  columns={windowColumns}
                  dataSource={history!.windows}
                  pagination={false}
                />
              </div>
            </section>
          )}
          {history!.changes.length > 0 && (
            <section>
              <Typography.Title level={5} style={{ marginBottom: 8 }}>
                {t('pages.clients.changes')}
              </Typography.Title>
              <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                <Table
                  rowKey="id"
                  size="small"
                  columns={changeColumns}
                  dataSource={history!.changes}
                  pagination={false}
                />
              </div>
            </section>
          )}
        </div>
      )}
    </ClientTaskModal>
  );
}

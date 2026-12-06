import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Dropdown, Space, Switch, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ApartmentOutlined,
  CheckOutlined,
  ClusterOutlined,
  CloudDownloadOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  InfoCircleOutlined,
  MoreOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';

import MobilePanelSurface from '@/components/MobilePanelSurface';
import { ServerTitle } from '@/pages/servers/ServerFlag';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import NodeHistoryPanel from './NodeHistoryPanel';
import type { NodeRecord } from '@/api/queries/useNodesQuery';
import { isPanelUpdateAvailable } from '@/lib/panel-version';
import { activateOnKey } from '@/utils/a11y';
import './NodeList.css';

interface NodeListProps {
  nodes: NodeRecord[];
  loading?: boolean;
  focusId?: number;
  onExitFocus?: () => void;
  isMobile?: boolean;
  latestVersion?: string;
  selectedIds: number[];
  onSelectionChange: (ids: number[]) => void;
  onMtls: () => void;
  onEdit: (node: NodeRecord) => void;
  onDelete: (node: NodeRecord) => void;
  onProbe: (node: NodeRecord) => void;
  onToggleEnable: (node: NodeRecord, next: boolean) => void;
  onUpdateNode: (node: NodeRecord) => void;
  onUpdateSelected: () => void;
  onRestart: (node: NodeRecord, target: 'xray' | 'panel') => void;
  restartingIds?: ReadonlySet<number>;
}

const noRestarts: ReadonlySet<number> = new Set();

function isUpdateEligible(n: NodeRecord): boolean {
  return !!n.enable && n.status === 'online';
}

interface NodeRow extends NodeRecord {
  url: string;
  key: string | number;
}

interface HealthProps {
  status?: string;
  xrayState?: string;
  xrayError?: string;
}

// True when the panel is online but Xray itself reports error/stop.
function hasXrayProblem(status?: string, xrayState?: string): boolean {
  if (status !== 'online') return false;
  const xs = (xrayState || '').toLowerCase().trim();
  return xs === 'error' || xs === 'stop';
}

// Prefer the probe error in the tooltip when both issues are present.
function statusIssue(record: Pick<NodeRecord, 'status' | 'xrayState' | 'xrayError' | 'lastError'>) {
  const tip =
    record.lastError ||
    (hasXrayProblem(record.status, record.xrayState) ? record.xrayError : '') ||
    '';
  const iconColor = record.status === 'offline' ? 'var(--vi-offline-indicator)' : 'var(--vi-warning)';
  return { tip, iconColor };
}

function StatusDot({ status }: Pick<HealthProps, 'status'>) {
  return (
    <span
      className="node-status-dot"
      data-status={status === 'online' || status === 'offline' ? status : 'waiting'}
      data-status-pulse={status === 'online' || undefined}
      aria-hidden
    />
  );
}

function StatusLabel({ status, xrayState }: HealthProps) {
  const { t } = useTranslation();
  if (status === 'online') {
    const xs = (xrayState || '').toLowerCase().trim();
    if (xs === 'error' || xs === 'stop') {
      const detail =
        xs === 'error'
          ? t('pages.nodes.statusValues.xrayError')
          : t('pages.nodes.statusValues.xrayStopped');
      return (
        <span style={{ color: 'var(--vi-text)' }}>
          {t('pages.nodes.statusValues.online')} ({detail})
        </span>
      );
    }
    return <span style={{ color: 'var(--vi-text)' }}>{t('pages.nodes.statusValues.online')}</span>;
  }
  // A sub-node's status is free text from its parent node: show it as unknown, not as a key.
  return (
    <span style={{ color: 'var(--vi-text)' }}>
      {t(`pages.nodes.statusValues.${status || 'unknown'}`, {
        defaultValue: t('pages.nodes.statusValues.unknown'),
      })}
    </span>
  );
}

function formatPct(p?: number, available = true): string {
  if (!available) return '—';
  if (typeof p !== 'number' || Number.isNaN(p)) return '-';
  return `${p.toFixed(1)}%`;
}

function formatUptime(secs?: number, available = true): string {
  if (!available) return '—';
  if (!secs) return '-';
  const days = Math.floor(secs / 86400);
  const hours = Math.floor((secs % 86400) / 3600);
  if (days > 0) return `${days}d ${hours}h`;
  const mins = Math.floor((secs % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

// Stable per language: the columns memo depends on it, and a fresh function each
// render rebuilt every column, re-rendering all rows on each heartbeat push.
function useRelativeTime() {
  const { t } = useTranslation();
  return useMemo(
    () => (unixSeconds?: number) => {
      if (!unixSeconds) return t('pages.nodes.never');
      const diffSec = Math.max(0, Math.floor(Date.now() / 1000 - unixSeconds));
      if (diffSec < 5) return t('pages.nodes.justNow');
      if (diffSec < 60) return `${diffSec}s`;
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
      return `${Math.floor(diffSec / 86400)}d`;
    },
    [t],
  );
}

export default function NodeList({
  nodes,
  loading = false,
  focusId,
  onExitFocus,
  isMobile = false,
  latestVersion = '',
  selectedIds,
  onSelectionChange,
  onMtls,
  onEdit,
  onDelete,
  onProbe,
  onToggleEnable,
  onUpdateNode,
  onUpdateSelected,
  onRestart,
  restartingIds = noRestarts,
}: NodeListProps) {
  const { t } = useTranslation();
  const relativeTime = useRelativeTime();
  const focused = focusId !== undefined;

  const [showAddress, setShowAddress] = useState(false);
  const [mobileKey, setMobileKey] = useState<NodeRow['key'] | null>(null);
  const [mobileHistory, setMobileHistory] = useState(false);
  const [mobileBatch, setMobileBatch] = useState(false);
  const [revealMobileAddress, setRevealMobileAddress] = useState(false);

  const restartItems = useCallback(
    (node: NodeRecord) =>
      (['xray', 'panel'] as const).map((target) => ({
        key: `restart-${target}`,
        icon: <ReloadOutlined aria-hidden />,
        label: t(`pages.nodes.${target === 'xray' ? 'restartXray' : 'restartPanel'}`),
        disabled: !node.enable || !!node.transitive || restartingIds.has(node.id),
        onClick: () => onRestart(node, target),
      })),
    [t, onRestart, restartingIds],
  );

  // Map a direct node's GUID to its display name so a transitive sub-node can show
  // which parent it is reached through (#4983); the master walks one level only.
  const nameByGuid = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of nodes) if (n.guid && !n.transitive) m.set(n.guid, n.name || n.guid);
    return m;
  }, [nodes]);

  // Order direct nodes first, each immediately followed by its transitive
  // sub-nodes, so the table reads as a parent -> child tree without colliding
  // with the per-row history expander (transitive nodes carry id 0).
  const dataSource = useMemo<NodeRow[]>(() => {
    const toRow = (n: NodeRecord): NodeRow => ({
      ...n,
      url: `${n.scheme}://${n.address}:${n.port}${n.basePath || '/'}`,
      key: n.transitive ? `t-${n.guid || ''}` : n.id,
    });
    const childrenByParent = new Map<string, NodeRecord[]>();
    for (const n of nodes) {
      if (n.transitive && n.parentGuid) {
        const arr = childrenByParent.get(n.parentGuid) || [];
        arr.push(n);
        childrenByParent.set(n.parentGuid, arr);
      }
    }
    const ordered: NodeRow[] = [];
    const added = new Set<string>();
    const push = (n: NodeRecord) => {
      const row = toRow(n);
      ordered.push(row);
      added.add(String(row.key));
    };
    for (const n of nodes) {
      if (n.transitive) continue;
      push(n);
      if (n.guid) for (const child of childrenByParent.get(n.guid) || []) push(child);
    }
    // Transitive nodes whose parent isn't in the list still get shown.
    for (const n of nodes) {
      if (n.transitive && !added.has(`t-${n.guid || ''}`)) push(n);
    }
    return ordered;
  }, [nodes]);

  const columns = useMemo<ColumnsType<NodeRow>>(
    () => [
      {
        title: t('pages.nodes.actions'),
        align: 'center',
        width: 190,
        render: (_value, record) =>
          record.transitive ? (
            <Tooltip
              title={t('pages.nodes.subNodeTip', {
                parent: record.parentGuid ? nameByGuid.get(record.parentGuid) || '-' : '-',
              })}
            >
              <Tag icon={<ApartmentOutlined aria-hidden />} style={{ margin: 0 }}>
                {t('pages.nodes.subNode')}
              </Tag>
            </Tooltip>
          ) : (
            <Space>
              <Tooltip title={t('pages.nodes.probe')}>
                <Button
                  type="text"
                  size="small"
                  style={{ fontSize: 16 }}
                  icon={<ThunderboltOutlined aria-hidden />}
                  aria-label={t('pages.nodes.probe')}
                  onClick={() => onProbe(record)}
                />
              </Tooltip>
              {!focused && isUpdateEligible(record) && (
                <Tooltip title={t('pages.nodes.updatePanel')}>
                  <Button
                    type="text"
                    size="small"
                    style={{ fontSize: 16 }}
                    icon={<CloudDownloadOutlined aria-hidden />}
                    aria-label={t('pages.nodes.updatePanel')}
                    onClick={() => onUpdateNode(record)}
                  />
                </Tooltip>
              )}
              <Tooltip title={t('edit')}>
                <Button
                  type="text"
                  size="small"
                  style={{ fontSize: 16 }}
                  icon={<EditOutlined aria-hidden />}
                  aria-label={t('edit')}
                  onClick={() => onEdit(record)}
                />
              </Tooltip>
              <Dropdown trigger={['click']} menu={{ items: restartItems(record) }}>
                <Button
                  type="text"
                  size="small"
                  icon={<MoreOutlined aria-hidden />}
                  aria-label={t('more')}
                />
              </Dropdown>
              <Tooltip title={t('delete')}>
                <Button
                  type="text"
                  size="small"
                  danger
                  style={{ fontSize: 16 }}
                  icon={<DeleteOutlined aria-hidden />}
                  aria-label={t('delete')}
                  onClick={() => onDelete(record)}
                />
              </Tooltip>
            </Space>
          ),
      },
      {
        title: t('pages.nodes.enable'),
        dataIndex: 'enable',
        align: 'center',
        width: 80,
        render: (_value, record) =>
          record.transitive ? (
            <span style={{ opacity: 0.4 }}>—</span>
          ) : (
            <Switch
              checked={!!record.enable}
              size="small"
              aria-label={t('pages.nodes.enable')}
              onChange={(v) => onToggleEnable(record, v)}
            />
          ),
      },
      {
        title: t('pages.nodes.name'),
        dataIndex: 'name',
        ellipsis: true,
        render: (_value, record) => (
          <div
            className="name-cell"
            style={record.transitive ? { paddingInlineStart: 20 } : undefined}
          >
            <span className="name">
              {record.transitive && (
                <ApartmentOutlined aria-hidden style={{ marginInlineEnd: 6, opacity: 0.6 }} />
              )}
              {record.name}
            </span>
            {record.remark && <span className="remark">{record.remark}</span>}
          </div>
        ),
      },
      {
        title: (
          <span className="address-header">
            {t('pages.nodes.address')}
            <Tooltip title={t('pages.index.toggleIpVisibility')}>
              {showAddress ? (
                <EyeOutlined
                  className="ip-toggle-icon"
                  role="button"
                  tabIndex={0}
                  aria-label={t('pages.index.toggleIpVisibility')}
                  onClick={() => setShowAddress(false)}
                  onKeyDown={activateOnKey(() => setShowAddress(false))}
                />
              ) : (
                <EyeInvisibleOutlined
                  className="ip-toggle-icon"
                  role="button"
                  tabIndex={0}
                  aria-label={t('pages.index.toggleIpVisibility')}
                  onClick={() => setShowAddress(true)}
                  onKeyDown={activateOnKey(() => setShowAddress(true))}
                />
              )}
            </Tooltip>
          </span>
        ),
        dataIndex: 'url',
        ellipsis: true,
        render: (_value, record) => (
          <span className={showAddress ? 'address-visible' : 'address-hidden'}>{record.url}</span>
        ),
      },
      {
        title: t('pages.nodes.status'),
        dataIndex: 'status',
        align: 'center',
        render: (_value, record) => {
          const { tip, iconColor } = statusIssue(record);
          return (
            <Space size={4}>
              <StatusDot status={record.status} />
              <StatusLabel status={record.status} xrayState={record.xrayState} />
              {tip && (
                <Tooltip title={tip}>
                  <ExclamationCircleOutlined style={{ color: iconColor }} aria-label={tip} />
                </Tooltip>
              )}
            </Space>
          );
        },
      },
      {
        title: t('pages.nodes.cpu'),
        dataIndex: 'cpuPct',
        align: 'center',
        width: 90,
        render: (_value, record) =>
          formatPct(record.cpuPct, !record.unavailableMetrics?.includes('cpu')),
      },
      {
        title: t('pages.nodes.mem'),
        dataIndex: 'memPct',
        align: 'center',
        width: 90,
        render: (_value, record) => formatPct(record.memPct),
      },
      {
        title: t('pages.nodes.xrayVersion'),
        dataIndex: 'xrayVersion',
        align: 'center',
        render: (_value, record) => record.xrayVersion || '-',
      },
      {
        title: t('pages.nodes.panelVersion') || 'Panel version',
        dataIndex: 'panelVersion',
        align: 'center',
        render: (_value, record) => {
          const canUpdate =
            !focused && isUpdateEligible(record) &&
            isPanelUpdateAvailable(latestVersion, record.panelVersion || '');
          return (
            <Space size={4}>
              <span>{record.panelVersion || '-'}</span>
              {canUpdate && (
                <Tooltip title={`${t('pages.nodes.updateAvailable')}: ${latestVersion}`}>
                  <Tag
                    color="warning"
                    style={{ margin: 0, cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    onClick={() => onUpdateNode(record)}
                    onKeyDown={activateOnKey(() => onUpdateNode(record))}
                  >
                    {t('pages.nodes.updateAvailable')}
                  </Tag>
                </Tooltip>
              )}
            </Space>
          );
        },
      },
      {
        title: t('pages.nodes.uptime'),
        dataIndex: 'uptimeSecs',
        align: 'center',
        render: (_value, record) =>
          formatUptime(record.uptimeSecs, !record.unavailableMetrics?.includes('uptime')),
      },
      {
        title: t('clients'),
        align: 'center',
        width: 180,
        render: (_value, record) => (
          <Space size={2}>
            <Tag className="client-count-tag" style={{ margin: 0, padding: '0 2px' }}>
              <TeamOutlined aria-hidden /> {record.clientCount || 0}
            </Tag>
            {record.activeCount ? (
              <Tooltip title={t('subscription.active')}>
                <Tag
                  color="green"
                  className="client-count-tag"
                  style={{ margin: 0, padding: '0 2px' }}
                >
                  {record.activeCount}
                </Tag>
              </Tooltip>
            ) : null}
            {record.disabledCount ? (
              <Tooltip title={t('disabled')}>
                <Tag className="client-count-tag" style={{ margin: 0, padding: '0 2px' }}>
                  {record.disabledCount}
                </Tag>
              </Tooltip>
            ) : null}
            {record.depletedCount ? (
              <Tooltip title={t('depleted')}>
                <Tag
                  color="error"
                  className="client-count-tag"
                  style={{ margin: 0, padding: '0 2px' }}
                >
                  {record.depletedCount}
                </Tag>
              </Tooltip>
            ) : null}
            {record.onlineCount ? (
              <Tooltip title={t('online')}>
                <Tag
                  color="blue"
                  className="client-count-tag"
                  style={{ margin: 0, padding: '0 2px' }}
                >
                  {record.onlineCount}
                </Tag>
              </Tooltip>
            ) : null}
          </Space>
        ),
      },
      {
        title: t('pages.nodes.latency'),
        dataIndex: 'latencyMs',
        align: 'center',
        width: 100,
        render: (_value, record) =>
          record.latencyMs && record.latencyMs > 0 ? `${record.latencyMs} ms` : '-',
      },
      {
        title: t('pages.nodes.lastHeartbeat'),
        dataIndex: 'lastHeartbeat',
        align: 'center',
        width: 120,
        render: (_value, record) => relativeTime(record.lastHeartbeat),
      },
    ],
    [
      t,
      showAddress,
      focused,
      relativeTime,
      latestVersion,
      onToggleEnable,
      onProbe,
      onEdit,
      onDelete,
      onUpdateNode,
      restartItems,
      nameByGuid,
    ],
  );

  // rc-table re-runs every cell renderer whenever the Table re-renders, so keep the
  // same element until its inputs change rather than re-rendering all rows each time.
  const nodeTable = useMemo(
    () => (
      <Table<NodeRow>
        dataSource={dataSource}
        columns={columns}
        pagination={false}
        loading={loading}
        scroll={{ x: 'max-content' }}
        size="middle"
        rowKey="key"
        rowSelection={
          dataSource.length > 1
            ? {
                selectedRowKeys: selectedIds,
                onChange: (keys) =>
                  onSelectionChange(keys.filter((k) => typeof k === 'number') as number[]),
                getCheckboxProps: (record) => ({
                  disabled: !!record.transitive || !isUpdateEligible(record),
                }),
              }
            : undefined
        }
        locale={{
          emptyText: (
            <div className="card-empty">
              <ClusterOutlined aria-hidden style={{ fontSize: 32, marginBottom: 8 }} />
              <div>{t('noData')}</div>
            </div>
          ),
        }}
        expandable={{
          expandedRowRender: (record) => <NodeHistoryPanel node={record} />,
          rowExpandable: (record) => !record.transitive,
        }}
      />
    ),
    [dataSource, columns, loading, selectedIds, onSelectionChange, t],
  );

  if (isMobile) {
    const record = dataSource.find((node) => node.key === (focusId ?? mobileKey));
    const eligible = dataSource.filter((node) => !node.transitive && isUpdateEligible(node));
    const selected = selectedIds.filter((id) => eligible.some((node) => node.id === id));
    const issue = record && statusIssue(record);
    return (
      <div className="vela-client-mobile-stack">
        {!focused && <><ClientMobileGroup>
          <ClientMobileEntry icon={<SafetyCertificateOutlined />} onClick={onMtls}>{t('pages.nodes.mtls.title')}</ClientMobileEntry>
          {eligible.length > 0 && (
            <ClientMobileEntry icon={<CloudDownloadOutlined />} onClick={() => setMobileBatch(true)}>
              {t('pages.nodes.updatePanel')}
            </ClientMobileEntry>
          )}
        </ClientMobileGroup>
        {dataSource.length ? (
          <ClientMobileGroup>
            {dataSource.map((node) => (
              <ClientMobileEntry key={node.key} icon={node.transitive ? <ApartmentOutlined /> : <StatusDot status={node.status} />}
                detail={node.transitive ? t('pages.nodes.subNode') : <StatusLabel status={node.status} xrayState={node.xrayState} />}
                onClick={() => { setMobileKey(node.key); setRevealMobileAddress(false); }}>
                {node.name || String(node.key)}
              </ClientMobileEntry>
            ))}
          </ClientMobileGroup>
        ) : <p className="vela-management-note">{t('noData')}</p>}
        </>}
        {record && (
          <MobilePanelSurface mode="screen"
            title={mobileHistory ? t('pages.index.systemHistoryTitle') : <ServerTitle label={record.name || String(record.key)} />}
            className="vela-management-task" bottomBack onClose={() => {
              if (mobileHistory) setMobileHistory(false);
              else if (focused) onExitFocus?.();
              else setMobileKey(null);
            }}
            scrollKey={mobileHistory ? 'history' : 'detail'}>
            {mobileHistory ? <NodeHistoryPanel node={record} /> : (
              <div className="vela-client-mobile-stack">
                <ClientMobileGroup>
                  {!record.transitive && (
                    <div className="vela-management-switch-row">
                      <span>{t('pages.nodes.enable')}</span>
                      <Switch checked={!!record.enable} aria-label={t('pages.nodes.enable')}
                        onChange={(next) => onToggleEnable(record, next)} />
                    </div>
                  )}
                  {!focused && (
                    <ClientMobileValue label={t('pages.nodes.status')}>
                      <StatusLabel status={record.status} xrayState={record.xrayState} />
                      {issue?.tip && <p className="vela-management-note">{issue.tip}</p>}
                    </ClientMobileValue>
                  )}
                  {record.remark && <ClientMobileValue label={t('pages.nodes.remark')}>{record.remark}</ClientMobileValue>}
                  <ClientMobileEntry next={false} icon={revealMobileAddress ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                    detail={revealMobileAddress ? record.url : undefined}
                    onClick={() => setRevealMobileAddress((visible) => !visible)}>
                    {t('pages.index.toggleIpVisibility')}
                  </ClientMobileEntry>
                  {!focused && (
                    <>
                      <ClientMobileValue label={t('pages.nodes.cpu')}>{formatPct(record.cpuPct, !record.unavailableMetrics?.includes('cpu'))}</ClientMobileValue>
                      <ClientMobileValue label={t('pages.nodes.mem')}>{formatPct(record.memPct)}</ClientMobileValue>
                      <ClientMobileValue label={t('pages.nodes.xrayVersion')}>{record.xrayVersion || '—'}</ClientMobileValue>
                      <ClientMobileValue label={t('pages.nodes.panelVersion')}>{record.panelVersion || '—'}</ClientMobileValue>
                      <ClientMobileValue label={t('pages.nodes.uptime')}>{formatUptime(record.uptimeSecs, !record.unavailableMetrics?.includes('uptime'))}</ClientMobileValue>
                      <ClientMobileValue label={t('pages.nodes.latency')}>{record.latencyMs ? record.latencyMs + ' ms' : '—'}</ClientMobileValue>
                      <ClientMobileValue label={t('clients')}>
                        {[String(record.clientCount || 0),
                          record.activeCount ? record.activeCount + ' ' + t('subscription.active') : '',
                          record.disabledCount ? record.disabledCount + ' ' + t('disabled') : '',
                          record.depletedCount ? record.depletedCount + ' ' + t('depleted') : '',
                          record.onlineCount ? record.onlineCount + ' ' + t('online') : '',
                        ].filter(Boolean).join(' · ')}
                      </ClientMobileValue>
                    </>
                  )}
                  <ClientMobileValue label={t('pages.nodes.lastHeartbeat')}>{relativeTime(record.lastHeartbeat)}</ClientMobileValue>
                </ClientMobileGroup>
                {!record.transitive && (
                  <>
                    <ClientMobileGroup>
                      <ClientMobileEntry icon={<EditOutlined />} onClick={() => onEdit(record)}>{t('edit')}</ClientMobileEntry>
                      <ClientMobileEntry icon={<InfoCircleOutlined />} onClick={() => setMobileHistory(true)}>
                        {t('pages.index.systemHistoryTitle')}
                      </ClientMobileEntry>
                    </ClientMobileGroup>
                    <ClientMobileGroup>
                      <ClientMobileEntry icon={<ThunderboltOutlined />} next={false} onClick={() => onProbe(record)}>{t('pages.nodes.probe')}</ClientMobileEntry>
                      {!focused && isUpdateEligible(record) && (
                        <ClientMobileEntry icon={<CloudDownloadOutlined />} next={false} onClick={() => onUpdateNode(record)}>
                          {t('pages.nodes.updatePanel')}
                        </ClientMobileEntry>
                      )}
                      {restartItems(record).map((item) => (
                        <ClientMobileEntry key={item.key} icon={item.icon} disabled={item.disabled}
                          onClick={item.onClick} next={false}>{item.label}</ClientMobileEntry>
                      ))}
                    </ClientMobileGroup>
                    <ClientMobileGroup>
                      <ClientMobileEntry icon={<DeleteOutlined />} danger next={false} onClick={() => onDelete(record)}>{t('delete')}</ClientMobileEntry>
                    </ClientMobileGroup>
                  </>
                )}
              </div>
            )}
          </MobilePanelSurface>
        )}
        {mobileBatch && (
          <MobilePanelSurface mode="screen" title={t('pages.nodes.updatePanel')}
            className="vela-management-task" bottomBack onClose={() => { setMobileBatch(false); onSelectionChange([]); }}
            footer={<button type="button" disabled={!selected.length} onClick={onUpdateSelected}>
              {t('pages.nodes.updateSelected', { count: selected.length })}
            </button>}>
            <ClientMobileGroup>
              {eligible.map((node) => {
                const pressed = selected.includes(node.id);
                return (
                  <ClientMobileEntry key={node.id} next={false} pressed={pressed}
                    endIcon={pressed ? <CheckOutlined /> : undefined}
                    onClick={() => onSelectionChange(pressed ? selected.filter((id) => id !== node.id) : [...selected, node.id])}>
                    {node.name || String(node.id)}
                  </ClientMobileEntry>
                );
              })}
            </ClientMobileGroup>
          </MobilePanelSurface>
        )}
      </div>
    );
  }

  return (
    <Card size="small" hoverable>
      {!focused && <div className="toolbar">
        <Button icon={<SafetyCertificateOutlined aria-hidden />} onClick={onMtls}>
          {t('pages.nodes.mtls.title')}
        </Button>
        {selectedIds.length > 0 && (
          <Button icon={<CloudDownloadOutlined aria-hidden />} onClick={onUpdateSelected}>
            {t('pages.nodes.updateSelected', { count: selectedIds.length })}
          </Button>
        )}
      </div>}

      {nodeTable}
    </Card>
  );
}

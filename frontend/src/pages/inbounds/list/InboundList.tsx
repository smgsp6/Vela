import { useCallback, useMemo, useRef, useState, type Key } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Checkbox,
  Dropdown,
  Input,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  type MenuProps,
} from 'antd';
import Select from '@/components/form/FormSelect';
import MobileActionSheet from '@/components/MobileActionSheet';
import { MobileDirectorySearch } from '@/components/MobileDirectory';
import {
  PlusOutlined,
  MenuOutlined,
  MoreOutlined,
  ExportOutlined,
  ImportOutlined,
  ReloadOutlined,
  InfoCircleOutlined,
  DeleteOutlined,
  SearchOutlined,
} from '@ant-design/icons';

import { HttpUtil } from '@/utils';

import { buildRowActionsMenu } from './RowActions';
import { useInboundColumns } from './useInboundColumns';
import { buildHostRemarksByInboundId, formatHostRemarksLabel } from './helpers';
import InboundStatsModal from './InboundStatsModal';
import type { DBInboundRecord, GeneralAction, InboundListProps, RowAction } from './types';
import './InboundList.css';

function HostRemarksSuffix({ remarks }: { remarks: string[] }) {
  if (remarks.length === 0) return null;
  const { display, full } = formatHostRemarksLabel(remarks);
  return (
    <Tooltip title={full}>
      <span className="inbound-host-remarks"> ({display})</span>
    </Tooltip>
  );
}

export default function InboundList({
  dbInbounds,
  clientCount,
  lastOnlineMap: _lastOnlineMap,
  inboundSpeed,
  expireDiff,
  trafficDiff,
  pageSize,
  isMobile,
  subEnable,
  nodesById,
  hasActiveNode,
  hosts,
  onAddInbound,
  onGeneralAction,
  onRowAction,
  onBulkDelete,
}: InboundListProps) {
  const { t } = useTranslation();
  const pendingIds = useRef(new Set<number>());
  const [enablePending, setEnablePending] = useState(() => new Map<number, boolean>());
  const [statsRecord, setStatsRecord] = useState<DBInboundRecord | null>(null);
  const [actionTarget, setActionTarget] = useState<DBInboundRecord | 'general' | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  // Node filter (#4997): 'all' shows everything, 0 is the local-panel
  // sentinel (inbounds without a nodeId), otherwise a node id. Session-only.
  const [nodeFilter, setNodeFilter] = useState<number | 'all'>('all');
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const searchParam = searchParams.get('search');
  const [searchKey, setSearchKey] = useState(() => searchParam || '');
  const [prevLocationKey, setPrevLocationKey] = useState(location.key);

  if (location.key !== prevLocationKey) {
    setPrevLocationKey(location.key);
    if (searchParam !== null) {
      setSearchKey(searchParam);
    }
  }

  const showNodeFilter = useMemo(
    () => nodesById.size > 0 || dbInbounds.some((ib) => ib.nodeId != null),
    [nodesById, dbInbounds],
  );

  const nodeFilterOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('pages.clients.filters.nodes') },
      { value: 0, label: t('pages.clients.filters.localPanel') },
      ...Array.from(nodesById.values()).map((n) => ({ value: n.id, label: n.name || `#${n.id}` })),
    ],
    [nodesById, t],
  );

  const hostRemarksByInboundId = useMemo(() => buildHostRemarksByInboundId(hosts), [hosts]);

  const visibleInbounds = useMemo(() => {
    let list = dbInbounds;
    if (nodeFilter === 0) list = list.filter((ib) => ib.nodeId == null);
    else if (nodeFilter !== 'all') list = list.filter((ib) => ib.nodeId === nodeFilter);
    const q = searchKey.trim().toLowerCase();
    if (!q) return list;
    return list.filter((ib) => {
      if ((ib.remark || '').toLowerCase().includes(q)) return true;
      if (String(ib.port).includes(q)) return true;
      if ((ib.protocol || '').toLowerCase().includes(q)) return true;
      const hostRemarks = hostRemarksByInboundId.get(ib.id) ?? [];
      return hostRemarks.some((remark) => remark.toLowerCase().includes(q));
    });
  }, [dbInbounds, nodeFilter, searchKey, hostRemarksByInboundId]);

  const onSwitchEnable = useCallback(async (dbInbound: DBInboundRecord, next: boolean) => {
    const { id } = dbInbound;
    if (pendingIds.current.has(id)) return;
    pendingIds.current.add(id);
    setEnablePending((pending) => new Map(pending).set(id, next));
    try {
      const formData = new FormData();
      formData.append('enable', String(next));
      const msg = await HttpUtil.post(`/panel/api/inbounds/setEnable/${id}`, formData);
      if (msg?.success) dbInbound.enable = next;
    } catch {
      // Releasing the pending value restores the confirmed switch state.
    } finally {
      pendingIds.current.delete(id);
      setEnablePending((pending) => {
        const remaining = new Map(pending);
        remaining.delete(id);
        return remaining;
      });
    }
  }, []);

  const hasAnyRemark = useMemo(
    () =>
      dbInbounds.some((i) => typeof i.remark === 'string' && i.remark.trim() !== '') ||
      dbInbounds.some((i) => (hostRemarksByInboundId.get(i.id)?.length ?? 0) > 0),
    [dbInbounds, hostRemarksByInboundId],
  );

  const hasAnySubSortIndex = useMemo(
    () => dbInbounds.some((i) => (i.subSortIndex ?? 1) !== 1),
    [dbInbounds],
  );

  const toggleSelect = useCallback((id: number, checked: boolean) => {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return Array.from(next);
    });
  }, []);

  const selectAll = useCallback(
    (checked: boolean) => {
      setSelectedRowKeys(checked ? visibleInbounds.map((i) => i.id) : []);
    },
    [visibleInbounds],
  );

  const visibleSelectionCount = visibleInbounds.filter((record) => selectedRowKeys.includes(record.id)).length;
  const allSelected = visibleInbounds.length > 0 && visibleSelectionCount === visibleInbounds.length;
  const someSelected = visibleSelectionCount > 0 && !allSelected;

  const handleBulkDelete = useCallback(async () => {
    const ok = await onBulkDelete(selectedRowKeys);
    if (ok) setSelectedRowKeys([]);
  }, [onBulkDelete, selectedRowKeys]);

  const columns = useInboundColumns({
    hasAnyRemark,
    hasAnySubSortIndex,
    hasActiveNode,
    nodesById,
    hostRemarksByInboundId,
    clientCount,
    inboundSpeed,
    subEnable,
    expireDiff,
    trafficDiff,
    onRowAction,
    onSwitchEnable,
  });

  const tableScrollX = useMemo(
    () => columns.reduce((sum, c) => sum + (typeof c.width === 'number' ? c.width : 0), 0),
    [columns],
  );

  const paginationFor = (rows: DBInboundRecord[]) => {
    const size = pageSize > 0 ? pageSize : rows.length || 1;
    return { pageSize: size, showSizeChanger: false, hideOnSinglePage: true };
  };

  const generalActionsMenu: MenuProps = {
    items: [
      {
        key: 'import',
        icon: <ImportOutlined aria-hidden />,
        label: t('pages.inbounds.importInbound'),
      },
      { key: 'export', icon: <ExportOutlined aria-hidden />, label: t('pages.inbounds.export') },
      ...(subEnable
        ? [
            {
              key: 'subs',
              icon: <ExportOutlined aria-hidden />,
              label: `${t('pages.inbounds.export')} — ${t('pages.settings.subSettings')}`,
            },
          ]
        : []),
      {
        key: 'resetInbounds',
        icon: <ReloadOutlined aria-hidden />,
        label: t('pages.inbounds.resetAllTraffic'),
      },
    ],
    onClick: ({ key }) => onGeneralAction(key as GeneralAction),
  };

  const filter = (mobile: boolean) => showNodeFilter && (
    <Select
      value={nodeFilter}
      onChange={setNodeFilter}
      options={nodeFilterOptions}
      showSearch={!mobile || nodeFilterOptions.length > 5}
      popupMatchSelectWidth={false}
      style={mobile ? { width: '100%' } : { minWidth: 140 }}
      aria-label={t('pages.clients.filters.nodes')}
    />
  );

  const mobileDirectory = (
    <div className="vela-inbound-phone-list">
      <div className="vela-inbound-phone-searchbar">
        <MobileDirectorySearch value={searchKey} onChange={setSearchKey} placeholder={t('search')} />
        <button
          type="button"
          className="vela-inbound-phone-icon"
          aria-label={t('pages.inbounds.generalActions')}
          onClick={() => setActionTarget('general')}
        >
          <MoreOutlined aria-hidden />
        </button>
      </div>
      {filter(true)}
      <section className="vela-inbound-phone-records" aria-label={t('appearance.allInbounds')}>
        <header className="vela-inbound-phone-section">
          <h2>
            {selecting
              ? t('pages.inbounds.selectedCount', { count: selectedRowKeys.length })
              : t('appearance.allInbounds')}
          </h2>
          <div className="vela-inbound-phone-section-actions">
            {selecting && selectedRowKeys.length > 0 && (
              <button
                type="button"
                className="vela-inbound-phone-icon"
                data-danger
                aria-label={t('delete')}
                onClick={handleBulkDelete}
              >
                <DeleteOutlined aria-hidden />
              </button>
            )}
            <button
              type="button"
              className="vela-inbound-phone-select"
              aria-pressed={selecting}
              disabled={!selecting && visibleInbounds.length === 0}
              onClick={() => {
                if (selecting) setSelectedRowKeys([]);
                setSelecting(!selecting);
              }}
            >
              {t(selecting ? 'done' : 'appearance.select')}
            </button>
          </div>
        </header>
        <ul className="vela-inbound-phone-rows">
          {selecting && visibleInbounds.length > 0 && (
            <li className="vela-inbound-phone-row">
              <Checkbox
                checked={allSelected}
                indeterminate={someSelected}
                onChange={(event) => selectAll(event.target.checked)}
              >
                {t('pages.inbounds.selectAll')}
              </Checkbox>
            </li>
          )}
          {visibleInbounds.length === 0 && <li className="card-empty">{t('noData')}</li>}
          {visibleInbounds.map((record) => {
            const checked = selectedRowKeys.includes(record.id);
            const name = record.remark || `#${record.id}`;
            const remarks = hostRemarksByInboundId.get(record.id) ?? [];
            return (
              <li key={record.id} className="vela-inbound-phone-row" data-inbound-id={record.id}>
                {selecting && (
                  <Checkbox
                    aria-label={name}
                    checked={checked}
                    onChange={(event) => toggleSelect(record.id, event.target.checked)}
                  />
                )}
                <button
                  type="button"
                  className="vela-inbound-phone-name"
                  aria-pressed={selecting ? checked : undefined}
                  onClick={() => {
                    if (selecting) toggleSelect(record.id, !checked);
                    else onRowAction({ key: 'edit', dbInbound: record });
                  }}
                >
                  <strong title={name}>{name}<HostRemarksSuffix remarks={remarks} /></strong>
                  <small>
                    {record.remark && <span>#{record.id} ·</span>}
                    <span className="vela-inbound-phone-protocol" title={record.protocol}>
                      {String(record.protocol).toUpperCase()}
                    </span>
                    <span>· {record.port}</span>
                  </small>
                </button>
                {!selecting && (
                  <>
                    <button
                      type="button"
                      className="vela-inbound-phone-icon"
                      aria-label={t('pages.inbounds.inboundInfo')}
                      onClick={() => setStatsRecord(record)}
                    >
                      <InfoCircleOutlined aria-hidden />
                    </button>
                    <Switch
                      aria-label={t('pages.inbounds.enable')}
                      checked={enablePending.get(record.id) ?? record.enable}
                      loading={enablePending.has(record.id)}
                      size="small"
                      onChange={(next) => void onSwitchEnable(record, next)}
                    />
                    <button
                      type="button"
                      className="vela-inbound-phone-icon"
                      aria-label={t('more')}
                      onClick={() => setActionTarget(record)}
                    >
                      <MoreOutlined aria-hidden />
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );

  const desktopDirectory = (
    <Card
      hoverable
      title={
        <Space className="inbound-list-toolbar">
          <Button type="primary" onClick={onAddInbound} icon={<PlusOutlined aria-hidden />}>
            {t('pages.inbounds.addInbound')}
          </Button>
          <Dropdown trigger={['click']} menu={generalActionsMenu}>
            <Button type="primary" icon={<MenuOutlined aria-hidden />}>
              {t('pages.inbounds.generalActions')}
            </Button>
          </Dropdown>
          {filter(false)}
          <Input
            value={searchKey}
            onChange={(event) => setSearchKey(event.target.value)}
            placeholder={t('search')}
            allowClear
            prefix={<SearchOutlined aria-hidden />}
            style={{ maxWidth: 200 }}
            aria-label={t('search')}
          />
          {selectedRowKeys.length > 0 && (
            <>
              <Tag color="blue" closable onClose={() => setSelectedRowKeys([])}>
                {t('pages.inbounds.selectedCount', { count: selectedRowKeys.length })}
              </Tag>
              <Button danger icon={<DeleteOutlined aria-hidden />} onClick={handleBulkDelete}>
                {t('delete')}
              </Button>
            </>
          )}
        </Space>
      }
    >
      <Table
        columns={columns}
        dataSource={visibleInbounds}
        rowKey={(record) => record.id}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys: Key[]) => setSelectedRowKeys(keys as number[]),
        }}
        pagination={paginationFor(visibleInbounds)}
        scroll={{ x: tableScrollX }}
        style={{ marginTop: 10 }}
        size="small"
        locale={{
          emptyText: (
            <div className="card-empty">
              <ImportOutlined aria-hidden style={{ fontSize: 32, marginBottom: 8 }} />
              <div>{t('noData')}</div>
            </div>
          ),
        }}
      />
    </Card>
  );

  return (
    <>
      {isMobile ? mobileDirectory : desktopDirectory}

      {isMobile && actionTarget && (
        <MobileActionSheet
          title={actionTarget === 'general'
            ? t('pages.inbounds.generalActions')
            : actionTarget.remark || t('more')}
          items={actionTarget === 'general' ? generalActionsMenu.items : buildRowActionsMenu({
            record: actionTarget,
            subEnable,
            t,
            isMobile: true,
            hasClients: (clientCount[actionTarget.id]?.clients || 0) > 0,
          })}
          onClose={() => setActionTarget(null)}
          onSelect={(key) => {
            if (actionTarget === 'general') onGeneralAction(key as GeneralAction);
            else onRowAction({ key: key as RowAction, dbInbound: actionTarget });
          }}
        />
      )}

      <InboundStatsModal
        open={isMobile && !!statsRecord}
        record={statsRecord}
        hasActiveNode={hasActiveNode}
        nodesById={nodesById}
        clientCount={clientCount}
        inboundSpeed={inboundSpeed}
        trafficDiff={trafficDiff}
        expireDiff={expireDiff}
        onClose={() => setStatsRecord(null)}
      />
    </>
  );
}

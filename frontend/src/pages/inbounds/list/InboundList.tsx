import { useCallback, useId, useMemo, useRef, useState, type Key } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Checkbox,
  Dropdown,
  Input,
  Space,
  Table,
  Tag,
  Tooltip,
  type MenuProps,
} from 'antd';
import Select from '@/components/form/FormSelect';
import { MobileDirectorySearch } from '@/components/MobileDirectory';
import {
  PlusOutlined,
  SettingOutlined,
  MenuOutlined,
  ExportOutlined,
  ImportOutlined,
  ReloadOutlined,
  DeleteOutlined,
  SearchOutlined,
  RightOutlined,
} from '@ant-design/icons';

import { useInboundColumns } from './useInboundColumns';
import { buildHostRemarksByInboundId, formatHostRemarksLabel } from './helpers';
import type { DBInboundRecord, GeneralAction, InboundListProps } from './types';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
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
  nodeFilter,
  nodeFilterOptions,
  hasActiveNode,
  hosts,
  onAddInbound,
  onGeneralAction,
  onOpenActions,
  onOpenRowActions,
  onOpenNodeFilter,
  onChangeNodeFilter,
  onRowAction,
  onBulkDelete,
  onSwitchEnable,
}: InboundListProps) {
  const { t } = useTranslation();
  const [selecting, setSelecting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const searchParam = searchParams.get('search');
  const [searchKey, setSearchKey] = useState(() => searchParam || '');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchVisible = searchOpen || Boolean(searchKey);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchId = useId();
  const [prevLocationKey, setPrevLocationKey] = useState(location.key);

  if (location.key !== prevLocationKey) {
    setPrevLocationKey(location.key);
    if (searchParam !== null) {
      setSearchKey(searchParam);
    }
  }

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

  const visibleSelectedKeys = visibleInbounds
    .filter((record) => selectedRowKeys.includes(record.id))
    .map((record) => record.id);
  const visibleSelectionCount = visibleSelectedKeys.length;
  const allSelected = visibleInbounds.length > 0 && visibleSelectionCount === visibleInbounds.length;
  const someSelected = visibleSelectionCount > 0 && !allSelected;

  async function handleBulkDelete() {
    const ok = await onBulkDelete(isMobile ? visibleSelectedKeys : selectedRowKeys);
    if (ok) setSelectedRowKeys([]);
  }

  function toggleSearch() {
    if (searchVisible) {
      if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
      setSearchOpen(false);
      setSearchKey('');
      return;
    }
    flushSync(() => setSearchOpen(true));
    searchRef.current?.focus({ preventScroll: true });
  }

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

  const nodeLabel = t('pages.clients.filters.nodes');
  const desktopFilter = nodeFilterOptions.length > 0 && (
    <Select
      value={nodeFilter}
      onChange={onChangeNodeFilter}
      options={nodeFilterOptions}
      showSearch
      popupMatchSelectWidth={false}
      style={{ minWidth: 140 }}
      aria-label={nodeLabel}
    />
  );

  const mobileDirectory = (
    <div className="vela-inbound-phone-list">
      {!selecting && (
        <button type="button" className="vela-inbound-phone-tools"
          aria-label={t('pages.inbounds.inboundActions')} onClick={onOpenActions}>
          <SettingOutlined aria-hidden />
          <span>
            <strong>{t('pages.inbounds.inboundActions')}</strong>
            <small>{t('pages.inbounds.mobile.toolsSubtitle', { defaultValue: 'Import, export and reset traffic' })}</small>
          </span>
          <RightOutlined aria-hidden />
        </button>
      )}
      <section className="vela-inbound-phone-records" aria-label={t('appearance.allInbounds')}>
        <header className="vela-inbound-phone-section">
          <div className="vela-inbound-phone-heading">
            <h2>{t('appearance.allInbounds')}</h2>
            <button
              type="button"
              className="vela-inbound-phone-search-toggle"
              aria-label={searchVisible
                ? t('pages.inbounds.mobile.closeSearch', { defaultValue: 'Close search' })
                : t('pages.inbounds.mobile.searchPlaceholder', { defaultValue: 'Search inbounds' })}
              aria-expanded={searchVisible}
              aria-controls={searchId}
              onClick={toggleSearch}
            >
              <SearchOutlined aria-hidden />
            </button>
          </div>
          {!selecting && visibleInbounds.length > 0 && (
            <button type="button" className="vela-inbound-phone-select" onClick={() => setSelecting(true)}>
              {t('appearance.select')}
            </button>
          )}
        </header>
        <div id={searchId} className="vela-inbound-phone-searchbar" hidden={!searchVisible}>
          {searchVisible && (
            <MobileDirectorySearch value={searchKey} onChange={setSearchKey} inputRef={searchRef} clearable={false}
              placeholder={t('pages.inbounds.mobile.searchPlaceholder', { defaultValue: 'Search inbounds' })} />
          )}
        </div>
        {nodeFilterOptions.length > 0 && (
          <div className="vela-inbound-node-filter">
            <button type="button" onClick={onOpenNodeFilter}>
              <span>{nodeLabel}</span>
              <span className="vela-inbound-node-filter-value">
                {nodeFilterOptions.find(({ value }) => value === nodeFilter)?.label ?? `#${nodeFilter}`}
                <RightOutlined aria-hidden />
              </span>
            </button>
          </div>
        )}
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
          {visibleInbounds.length === 0 && (
            <li className="card-empty" role="status">
              {searchKey.trim() || nodeFilter !== 'all'
                ? t('pages.inbounds.mobile.noResults', { defaultValue: 'No matching inbounds' })
                : t('noData')}
            </li>
          )}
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
                  onClick={() => selecting ? toggleSelect(record.id, !checked) : onOpenRowActions(record.id)}
                >
                  <span className="vela-inbound-phone-name-copy">
                    <strong title={name}>{name}<HostRemarksSuffix remarks={remarks} /></strong>
                    <small>
                      {record.remark && <span>#{record.id} ·</span>}
                      <span className="vela-inbound-phone-protocol" title={record.protocol}>
                        {String(record.protocol).toUpperCase()}
                      </span>
                      <span>· {record.port}</span>
                    </small>
                  </span>
                  {!selecting && (
                    <span className="vela-inbound-phone-state">
                      {t(record.enable ? 'enabled' : 'disabled')}
                      <RightOutlined aria-hidden />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {selecting && (
        <div role="group" aria-label={t('pages.inbounds.mobile.batchActions', { defaultValue: 'Batch actions' })}
          className="vela-inbound-batch-bar vela-mobile-bottom-bar">
          <button type="button" onClick={() => {
            setSelectedRowKeys([]);
            setSelecting(false);
          }}>{t('done')}</button>
          <span role="status">{t('pages.inbounds.selectedCount', { count: visibleSelectionCount })}</span>
          <button type="button" data-danger disabled={visibleSelectionCount === 0} onClick={handleBulkDelete}>
            {t('delete')}
          </button>
        </div>
      )}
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
          {desktopFilter}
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

  return isMobile ? mobileDirectory : desktopDirectory;
}

import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import PanelLoading from '@/components/feedback/PanelLoading';
import { lazy, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useMatch, useNavigate, useSearchParams } from 'react-router';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Col,
  ConfigProvider,
  Dropdown,
  Input,
  Layout,
  Modal,
  Pagination,
  Popover,
  Result,
  Row,
  Select,
  Spin,
  Statistic,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType, TableProps } from 'antd/es/table';
import {
  CheckCircleOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  ControlOutlined,
  DeleteOutlined,
  DisconnectOutlined,
  DownloadOutlined,
  EditOutlined,
  FilterOutlined,
  InfoCircleOutlined,
  LinkOutlined,
  LeftOutlined,
  MoreOutlined,
  PlusOutlined,
  QrcodeOutlined,
  RightOutlined,
  RestOutlined,
  RetweetOutlined,
  SearchOutlined,
  SortAscendingOutlined,
  StopOutlined,
  TagsOutlined,
  TeamOutlined,
  UploadOutlined,
  UnorderedListOutlined,
  UsergroupAddOutlined,
  UsergroupDeleteOutlined,
} from '@ant-design/icons';
import { activateOnKey } from '@/utils/a11y';

import { useTheme } from '@/hooks/useTheme';
import { formatInboundLabel } from '@/lib/inbounds/label';
import ServerFlag, { serverIdentity } from '@/pages/servers/ServerFlag';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useClients } from '@/hooks/useClients';
import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { TRAFFIC_POLL_INTERVAL_S } from '@/lib/traffic/poll-interval';
import { useHostsQuery } from '@/api/queries/useHostsQuery';
import { useDatepicker } from '@/hooks/useDatepicker';
import type {
  ClientRecord,
  InboundOption,
  ExternalLink,
  ExternalLinkInput,
} from '@/hooks/useClients';
import ClientTrafficCell from '@/components/clients/ClientTrafficCell';
import ClientSpeedTag, { isActiveSpeed } from '@/components/clients/ClientSpeedTag';
import ClientCardComment from '@/components/clients/ClientCardComment';
import { ClientTaskScope } from '@/components/clients/ClientTaskModal';
import MobilePanelSurface, { MobilePanelPageContext, MobilePanelPageHost } from '@/components/MobilePanelSurface';
import { MobileDirectorySearch } from '@/components/MobileDirectory';
import { CLIENT_TASK_ROUTE } from '@/routes/panelRoutes';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import AppSidebar from '@/layouts/AppSidebar';
import { IntlUtil, SizeFormatter } from '@/utils';
import { setMessageInstance } from '@/utils/messageBus';
import { LazyMount } from '@/components/utility';
import {
  SPEED_COLUMN_WIDTH,
  SPEED_TAG_CLASS_NAME,
  SPEED_TAG_STYLE,
} from '@/components/utility/speedTagStyle';
const loadClientForm = () => import('./ClientFormModal');
const ClientFormModal = lazy(loadClientForm);
const ClientInfoModal = lazy(() => import('./ClientInfoModal'));
const ClientQrModal = lazy(() => import('./ClientQrModal'));
const ClientBulkAddModal = lazy(() => import('./ClientBulkAddModal'));
const ClientBulkAdjustModal = lazy(() => import('./ClientBulkAdjustModal'));
const FilterDrawer = lazy(() => import('./FilterDrawer'));
const SubLinksModal = lazy(() => import('./SubLinksModal'));
const BulkAddToGroupModal = lazy(() => import('./BulkAddToGroupModal'));
const BulkAttachInboundsModal = lazy(() => import('./BulkAttachInboundsModal'));
const BulkDetachInboundsModal = lazy(() => import('./BulkDetachInboundsModal'));
const TextModal = lazy(() => import('@/components/feedback/TextModal'));
const PromptModal = lazy(() => import('@/components/feedback/PromptModal'));
import { ClientInboundChips, ClientRowActions } from './RowCells';
import ClientColumnPicker from './ClientColumnPicker';
import { clientColumnOptions, hideClientColumns, useHiddenClientColumns } from './columnVisibility';
import { emptyFilters, activeFilterCount } from './filters';
import type { ClientFilters } from './filters';
import './ClientsPage.css';

const FILTER_STATE_KEY = 'clientsFilterState';
const DISABLED_PAGE_SIZE = 200;
const DEFAULT_TABLE_PAGE_SIZE = 25;

type ClientTask = 'operations' | 'record' | 'batch' | 'bulk-actions' | 'sort' | 'filter'
  | 'new' | 'edit' | 'info' | 'qr' | 'bulk-add' | 'bulk-adjust' | 'bulk-links' | 'bulk-group'
  | 'bulk-attach' | 'bulk-detach' | 'import' | 'export';

const clientActionTasks = ['operations', 'record', 'bulk-actions', 'sort'];
const clientSelectionTasks = ['batch', 'bulk-actions', 'bulk-adjust', 'bulk-links', 'bulk-group', 'bulk-attach', 'bulk-detach'];

function ClientActionRow({ icon, children, onClick, danger, disabled, next = true }: {
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  next?: boolean;
}) {
  return (
    <button type="button" className="vela-client-action" data-danger={danger || undefined} disabled={disabled} onClick={onClick}>
      <span aria-hidden>{icon}</span><span>{children}</span>{next && <RightOutlined aria-hidden />}
    </button>
  );
}

function UngroupIcon() {
  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '1em',
        height: '1em',
      }}
    >
      <TagsOutlined aria-hidden />
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            display: 'block',
            width: '125%',
            height: '1.5px',
            background: 'currentColor',
            transform: 'rotate(-45deg)',
            borderRadius: '1px',
          }}
        />
      </span>
    </span>
  );
}

// The server sends exact counters but caps the email arrays behind them, so a
// panel with thousands of depleted clients neither ships nor renders them all.
// The trailing chip reports what the popover left out.
function ClientEmailList({ emails, total }: { emails: string[]; total: number }) {
  const hidden = total - emails.length;
  return (
    <div className="client-email-list">
      {emails.map((e) => (
        <div key={e}>{e}</div>
      ))}
      {hidden > 0 && <div className="client-email-more">+{hidden}</div>}
    </div>
  );
}

interface SummaryStatProps {
  title: string;
  value: number;
  prefix: ReactNode;
  emails?: string[];
  selected?: boolean;
  onSelect: () => void;
}

function SummaryStat({ title, value, prefix, emails, selected, onSelect }: SummaryStatProps) {
  const stat = (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      className={selected ? 'summary-stat selected' : 'summary-stat'}
      onClick={onSelect}
      onKeyDown={activateOnKey(onSelect)}
    >
      <Statistic title={title} value={String(value)} prefix={prefix} />
    </div>
  );
  if (!emails) return stat;
  return (
    <Popover
      title={title}
      open={value ? undefined : false}
      content={<ClientEmailList emails={emails} total={value} />}
    >
      {stat}
    </Popover>
  );
}

type Bucket = 'active' | 'deactive' | 'depleted' | 'expiring';

interface PersistedFilterState {
  searchKey: string;
  filters: ClientFilters;
  sort: string;
  // The page size resolved on the previous visit. Without it the first list
  // request has to wait for /setting/defaultSettings just to learn how many rows
  // to ask for, which serialises two round trips on every load.
  pageSize: number | null;
}

const INBOUND_PROTOCOL_COLORS: Record<string, string> = {
  vless: 'blue',
  vmess: 'geekblue',
  trojan: 'volcano',
  shadowsocks: 'magenta',
  hysteria: 'cyan',
  hysteria2: 'green',
  wireguard: 'gold',
  amneziawg: 'yellow',
  http: 'purple',
  mixed: 'lime',
  tunnel: 'orange',
  tuic: 'orange',
};
const INBOUND_CHIP_LIMIT = 1;
// A shared empty array keeps the memoised chip cell from seeing a fresh prop for
// every unattached client on every render.
const EMPTY_INBOUND_IDS: number[] = [];

function readFilterState(): PersistedFilterState {
  try {
    const raw = JSON.parse(localStorage.getItem(FILTER_STATE_KEY) || '{}');
    const fromRaw = (raw.filters ?? {}) as Partial<ClientFilters>;
    return {
      searchKey: typeof raw.searchKey === 'string' ? raw.searchKey : '',
      filters: {
        ...emptyFilters(),
        ...fromRaw,
        buckets: Array.isArray(fromRaw.buckets) ? fromRaw.buckets : [],
        protocols: Array.isArray(fromRaw.protocols) ? fromRaw.protocols : [],
        inboundIds: Array.isArray(fromRaw.inboundIds) ? fromRaw.inboundIds : [],
        nodeIds: Array.isArray(fromRaw.nodeIds) ? fromRaw.nodeIds : [],
        groups: Array.isArray(fromRaw.groups) ? fromRaw.groups : [],
      },
      sort: typeof raw.sort === 'string' ? raw.sort : '',
      pageSize: typeof raw.pageSize === 'number' && raw.pageSize > 0 ? raw.pageSize : null,
    };
  } catch {
    return { searchKey: '', filters: emptyFilters(), sort: '', pageSize: null };
  }
}

function gbToBytes(gb: number | undefined): number {
  if (!gb || gb <= 0) return 0;
  return Math.round(gb * 1024 * 1024 * 1024);
}

const SORT_OPTIONS: {
  value: string;
  column: string;
  order: 'ascend' | 'descend';
  labelKey: string;
}[] = [
  {
    value: 'createdAt:ascend',
    column: 'createdAt',
    order: 'ascend',
    labelKey: 'pages.clients.sortOldest',
  },
  {
    value: 'createdAt:descend',
    column: 'createdAt',
    order: 'descend',
    labelKey: 'pages.clients.sortNewest',
  },
  {
    value: 'updatedAt:descend',
    column: 'updatedAt',
    order: 'descend',
    labelKey: 'pages.clients.sortRecentlyUpdated',
  },
  {
    value: 'lastOnline:descend',
    column: 'lastOnline',
    order: 'descend',
    labelKey: 'pages.clients.sortRecentlyOnline',
  },
  {
    value: 'email:ascend',
    column: 'email',
    order: 'ascend',
    labelKey: 'pages.clients.sortEmailAZ',
  },
  {
    value: 'email:descend',
    column: 'email',
    order: 'descend',
    labelKey: 'pages.clients.sortEmailZA',
  },
  {
    value: 'traffic:descend',
    column: 'traffic',
    order: 'descend',
    labelKey: 'pages.clients.sortMostTraffic',
  },
  {
    value: 'remaining:descend',
    column: 'remaining',
    order: 'descend',
    labelKey: 'pages.clients.sortHighestRemaining',
  },
  {
    value: 'expiryTime:ascend',
    column: 'expiryTime',
    order: 'ascend',
    labelKey: 'pages.clients.sortExpiringSoonest',
  },
];

const DEFAULT_SORT = SORT_OPTIONS[0];

function sortValueFor(column: string | null, order: 'ascend' | 'descend' | null): string {
  if (!column || !order) return DEFAULT_SORT.value;
  return `${column}:${order}`;
}

export default function ClientsPage() {
  const { t } = useTranslation();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { datepicker } = useDatepicker();
  const { isMobile } = useMediaQuery();
  const [modal, modalContextHolder] = Modal.useModal();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { confirm: confirmClient, dialog: confirmationDialog } = useInboundConfirmation(isMobile, modal, messageApi);
  const navigate = useNavigate();
  const location = useLocation();
  const taskMatch = useMatch(CLIENT_TASK_ROUTE);
  const task = isMobile ? taskMatch?.params.task : undefined;
  const taskState = location.state as {
    fromClients?: boolean;
    email?: string;
    inboundId?: number;
    fromClientForm?: boolean;
    clientDetailOrigin?: string;
  } | null;
  const selecting = clientSelectionTasks.includes(task ?? '');
  const taskVisible = Boolean(task && task !== 'batch');
  const listViewport = useRef<HTMLElement>(null);
  const listScroll = useRef<number | null>(null);
  const entry = useRef(location.key);
  const [taskHost, setTaskHost] = useState<HTMLDivElement | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchId = useId();

  useLayoutEffect(() => { entry.current = location.key; }, [location.key]);
  useLayoutEffect(() => {
    if (!taskVisible && listViewport.current && listScroll.current !== null) {
      listViewport.current.scrollTop = listScroll.current;
      if (!selecting) listScroll.current = null;
    }
  }, [selecting, taskVisible]);

  const openClientTask = useCallback((next: ClientTask, email?: string, inboundId?: number) => {
    if (!taskVisible) listScroll.current = listViewport.current?.scrollTop ?? null;
    void navigate('/clients/actions/' + next, { state: { fromClients: true, email, inboundId } });
  }, [navigate, taskVisible]);
  const openDialog = useCallback((next: ClientTask, setOpen: (open: boolean) => void, email?: string) => {
    setOpen(true);
    if (isMobile) openClientTask(next, email);
  }, [isMobile, openClientTask]);

  const closeClientTask = useCallback(() => {
    if (entry.current !== location.key) return;
    entry.current = '';
    if (taskState?.fromClients || taskState?.fromClientForm) void navigate(-1);
    else void navigate(task === 'batch' ? '/clients/actions/operations' : '/clients', { replace: true });
  }, [location.key, navigate, task, taskState?.fromClientForm, taskState?.fromClients]);

  useEffect(() => {
    if (!isMobile && taskMatch) void navigate('/clients', { replace: true });
  }, [isMobile, navigate, taskMatch]);
  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const {
    clients,
    total,
    filtered,
    summary,
    allGroups,
    setQuery,
    inbounds,
    onlines,
    onlineStatusLive,
    onlineByGuid,
    activeInboundsByGuid,
    liveNodePresence,
    transitioning,
    fetched,
    fetchError,
    subSettings,
    tgBotEnable,
    expireDiff,
    trafficDiff,
    pageSize,
    settingsReady,
    create,
    update,
    remove,
    bulkDelete,
    bulkAdjust,
    bulkEnable,
    bulkDisable,
    bulkAddToGroup,
    bulkRemoveFromGroup,
    attach,
    setExternalLinks,
    bulkAttach,
    detach,
    bulkDetach,
    resetTraffic,
    resetAllTraffics,
    delDepleted,
    delOrphans,
    exportClients,
    importClients,
    setEnable,
    clientSpeed,
    applyTrafficEvent,
    applyClientStatsEvent,
    refresh,
    hydrate,
  } = useClients();

  useWebSocket({
    traffic: applyTrafficEvent,
    client_stats: applyClientStatsEvent,
  });

  // Node list for the Nodes filter; the section only renders when the panel
  // actually manages nodes (#4997).
  const { nodes } = useNodesQuery(onlineStatusLive ? false : TRAFFIC_POLL_INTERVAL_S * 1000);
  // Tunnel configs advertise these Hosts, so an empty list must mean "no hosts"
  // and not "not loaded yet" — the page gate waits for it.
  const {
    hosts,
    fetched: hostsFetched,
    fetchError: hostsFetchError,
    refetch: refetchHosts,
  } = useHostsQuery();
  const hostsError = hosts.length > 0 ? '' : hostsFetchError;

  const [togglingEmail, setTogglingEmail] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [editingAttachedIds, setEditingAttachedIds] = useState<number[]>([]);
  const [editingExternalLinks, setEditingExternalLinks] = useState<ExternalLink[]>([]);
  const [editingTunnelAllowedIPs, setEditingTunnelAllowedIPs] = useState<Record<number, string>>(
    {},
  );
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoClient, setInfoClient] = useState<ClientRecord | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrClient, setQrClient] = useState<ClientRecord | null>(null);
  const [unavailableQrEmail, setUnavailableQrEmail] = useState<string | null>(null);
  const [viewingTunnelAllowedIPs, setViewingTunnelAllowedIPs] = useState<Record<number, string>>(
    {},
  );
  const [bulkAddOpen, setBulkAddOpen] = useState(false);
  const [bulkAdjustOpen, setBulkAdjustOpen] = useState(false);
  const [subLinksOpen, setSubLinksOpen] = useState(false);
  const [bulkGroupOpen, setBulkGroupOpen] = useState(false);
  const [bulkAttachOpen, setBulkAttachOpen] = useState(false);
  const [bulkDetachOpen, setBulkDetachOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [wasSelecting, setWasSelecting] = useState(selecting);
  if (wasSelecting !== selecting) {
    setWasSelecting(selecting);
    if (!selecting) setSelectedRowKeys([]);
  }

  const [textOpen, setTextOpen] = useState(false);
  const [textTitle, setTextTitle] = useState('');
  const [textContent, setTextContent] = useState('');
  const [textFileName, setTextFileName] = useState('');
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptTitle, setPromptTitle] = useState('');
  const [promptOkText, setPromptOkText] = useState('');
  const [promptInitial, setPromptInitial] = useState('');
  const [promptLoading, setPromptLoading] = useState(false);
  const [promptHandler, setPromptHandler] = useState<
    ((value: string) => Promise<boolean | void> | boolean | void) | null
  >(null);

  const initial = readFilterState();
  const [searchParams] = useSearchParams();
  const searchParam = searchParams.get('search');
  const mobileFormSection = searchParams.get('section') ?? '';
  const onClientFormSection = (section: string) => {
    if (!section && taskState?.fromClientForm) {
      closeClientTask();
      return;
    }
    void navigate({
      pathname: location.pathname, search: section ? new URLSearchParams({ section }).toString() : '',
    }, { replace: Boolean(mobileFormSection), state: { ...taskState, fromClientForm: !mobileFormSection } });
  };
  const [searchKey, setSearchKey] = useState(
    searchParam !== null ? searchParam : initial.searchKey,
  );
  const [filters, setFilters] = useState<ClientFilters>(initial.filters);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const initialSort = SORT_OPTIONS.find((o) => o.value === initial.sort) ?? DEFAULT_SORT;
  const [sortColumn, setSortColumn] = useState<string | null>(initialSort.column);
  const [sortOrder, setSortOrder] = useState<'ascend' | 'descend' | null>(initialSort.order);
  const [currentPage, setCurrentPage] = useState(1);
  // Derived, not mirrored into state by an effect: an effect lags one render
  // behind the settings arriving, and that lag is what made the page fetch the
  // list once with the placeholder size and again with the real one.
  const [pageSizeChoice, setPageSizeChoice] = useState<number | null>(null);
  const settingsPageSize = settingsReady ? (pageSize > 0 ? pageSize : DISABLED_PAGE_SIZE) : null;
  // Last visit's resolved size stands in until the settings land, so the list
  // request goes out with the page mount instead of queueing behind them. If the
  // admin has since changed the setting the authoritative value replaces it and
  // costs one refetch — only on the load that follows the change. Null means
  // nothing is known yet, which is the one case worth waiting for.
  const resolvedPageSize = pageSizeChoice ?? settingsPageSize ?? initial.pageSize;
  const tablePageSize = resolvedPageSize ?? DEFAULT_TABLE_PAGE_SIZE;
  // debouncedSearch lags behind the input so we don't spam the server on every
  // keystroke; the search box still feels instant locally.
  const [debouncedSearch, setDebouncedSearch] = useState(searchKey);
  const [prevLocationKey, setPrevLocationKey] = useState(location.key);

  if (location.key !== prevLocationKey) {
    setPrevLocationKey(location.key);
    if (searchParam !== null) {
      setSearchKey(searchParam);
      setDebouncedSearch(searchParam);
    }
  }

  useEffect(() => {
    localStorage.setItem(
      FILTER_STATE_KEY,
      JSON.stringify({
        searchKey,
        filters,
        sort: sortValueFor(sortColumn, sortOrder),
        // Only ever persist a size we actually resolved, never the render fallback.
        pageSize: resolvedPageSize,
      }),
    );
  }, [searchKey, filters, sortColumn, sortOrder, resolvedPageSize]);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(searchKey), 300);
    return () => window.clearTimeout(handle);
  }, [searchKey]);

  useEffect(() => {
    // Reset to page 1 whenever a filter or sort changes — otherwise an empty
    // result set on a high page number leaves the user staring at "no clients".
    setCurrentPage(1);
  }, [debouncedSearch, filters, sortColumn, sortOrder]);

  // The node filter maps onto inbound ids client-side (#4997): the paging API
  // already accepts an inbound CSV, so nodes never have to reach the backend.
  // Sentinel 0 = "local panel" (inbounds without a nodeId).
  const effectiveInboundCsv = useMemo(() => {
    if (!filters.nodeIds.length) return filters.inboundIds.join(',');
    const nodeSet = new Set(filters.nodeIds);
    const nodeInboundIds = inbounds.filter((ib) => nodeSet.has(ib.nodeId ?? 0)).map((ib) => ib.id);
    const pool = filters.inboundIds.length
      ? nodeInboundIds.filter((id) => filters.inboundIds.includes(id))
      : nodeInboundIds;
    // Nothing matches the selected nodes: send an impossible id so the filter
    // yields an honest empty result instead of being silently ignored.
    return pool.length ? pool.join(',') : '-1';
  }, [filters.nodeIds, filters.inboundIds, inbounds]);

  useEffect(() => {
    // With no remembered size and no settings yet, any query we build would be a
    // guess, and issuing it costs a full server round trip that is thrown away as
    // soon as the real size arrives.
    if (resolvedPageSize === null) return;
    setQuery({
      page: currentPage,
      pageSize: tablePageSize,
      search: debouncedSearch,
      filter: filters.buckets.join(','),
      protocol: filters.protocols.join(','),
      inbound: effectiveInboundCsv,
      expiryFrom: filters.expiryFrom,
      expiryTo: filters.expiryTo,
      usageFrom: gbToBytes(filters.usageFromGB),
      usageTo: gbToBytes(filters.usageToGB),
      autoRenew: filters.autoRenew || undefined,
      hasTgId: filters.hasTgId || undefined,
      hasComment: filters.hasComment || undefined,
      group: filters.groups.join(',') || undefined,
      sort: sortColumn || undefined,
      order: sortOrder || undefined,
    });
  }, [
    setQuery,
    resolvedPageSize,
    currentPage,
    tablePageSize,
    debouncedSearch,
    filters,
    effectiveInboundCsv,
    sortColumn,
    sortOrder,
  ]);

  const activeCount = activeFilterCount(filters);

  // Row handlers take an email and look the row up here at call time. Keying
  // them on the record object instead would defeat the memoised cells: every
  // traffic push replaces the row object of every client whose counters moved,
  // so the memo would miss on exactly the rows that are busy. Reading through
  // the ref also means a modal opened mid-poll shows current usage.
  const rowsByEmail = useRef(new Map<string, ClientRecord>());
  rowsByEmail.current = useMemo(() => {
    const map = new Map<string, ClientRecord>();
    for (const c of clients) map.set(c.email, c);
    return map;
  }, [clients]);
  const liveInfoTraffic = infoClient ? rowsByEmail.current.get(infoClient.email)?.traffic : undefined;
  const currentInfoClient = useMemo(() => infoClient && liveInfoTraffic
    ? { ...infoClient, traffic: { ...infoClient.traffic, ...liveInfoTraffic } }
    : infoClient, [infoClient, liveInfoTraffic]);

  const onlineSet = useMemo(() => new Set(onlines || []), [onlines]);
  const inboundsById = useMemo(() => {
    const out: Record<number, InboundOption> = {};
    for (const ib of inbounds) out[ib.id] = ib;
    return out;
  }, [inbounds]);
  const nodeById = useMemo(() => new Map(nodes.filter((node) => !node.transitive).map((node) => [node.id, node])), [nodes]);
  const childByGuid = useMemo(() => new Map(nodes.filter((node) => node.transitive).map((node) => [node.guid, node])), [nodes]);

  const protocolOptions = useMemo(() => {
    const values = new Set<string>(
      (inbounds || []).map((i) => i.protocol).filter((x): x is string => !!x),
    );
    return [...values].sort();
  }, [inbounds]);

  const groupOptions = useMemo(() => {
    const values = new Set<string>(allGroups);
    for (const g of filters.groups) values.add(g);
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [allGroups, filters.groups]);

  const isOnline = useCallback((email: string) => !!email && onlineSet.has(email), [onlineSet]);

  function inboundLabel(id: number) {
    const ib = inboundsById[id];
    return formatInboundLabel(ib?.tag, ib?.remark);
  }

  const clientBucket = useCallback(
    (row: ClientRecord | null | undefined): Bucket | null => {
      if (!row) return null;
      const traffic = row.traffic || {};
      const used = (traffic.up || 0) + (traffic.down || 0);
      const total = row.totalGB || 0;
      const now = Date.now();
      const expired = (row.expiryTime ?? 0) > 0 && (row.expiryTime ?? 0) <= now;
      const exhausted = total > 0 && used >= total;
      if (expired || exhausted) return 'depleted';
      if (!row.enable) return 'deactive';
      const nearExpiry =
        (row.expiryTime ?? 0) > 0 && (row.expiryTime ?? 0) - now < (expireDiff || 0);
      const nearLimit = total > 0 && total - used < (trafficDiff || 0);
      if (nearExpiry || nearLimit) return 'expiring';
      return 'active';
    },
    [expireDiff, trafficDiff],
  );

  // The list page renders rows the server already sorted, filtered, and
  // paginated. Local filtering is gone — keep the variable name so the rest
  // of the file (table dataSource, mobile cards, select-all) doesn't need
  // a rename.
  const filteredClients = clients;

  // Sort is server-side now; the page already arrives in the requested
  // order, so we just hand it through.
  const sortedClients = filteredClients;

  function remainingLabel(row: ClientRecord) {
    const total = row.totalGB || 0;
    if (total <= 0) return '∞';
    const used = (row.traffic?.up || 0) + (row.traffic?.down || 0);
    const r = total - used;
    return r > 0 ? SizeFormatter.sizeFormat(r) : '0';
  }

  function remainingColor(row: ClientRecord): string {
    const total = row.totalGB || 0;
    if (total <= 0) return 'purple';
    const used = (row.traffic?.up || 0) + (row.traffic?.down || 0);
    const ratio = used / total;
    if (ratio >= 1) return 'error';
    if (ratio >= 0.85) return 'warning';
    return 'green';
  }

  function expiryLabel(row: ClientRecord) {
    if (!row.expiryTime) return '∞';
    if (row.expiryTime < 0) {
      const days = Math.round(row.expiryTime / -86400000);
      return `${t('pages.clients.delayedStart')}: ${days}d`;
    }
    return IntlUtil.formatDate(row.expiryTime, datepicker);
  }

  function expiryRelative(row: ClientRecord) {
    if (!row.expiryTime) return '';
    if (row.expiryTime < 0) {
      const days = Math.round(row.expiryTime / -86400000);
      return `${days}d`;
    }
    return IntlUtil.formatRelativeTime(row.expiryTime);
  }

  function expiryColor(row: ClientRecord): string {
    if (!row.expiryTime) return 'purple';
    if (row.expiryTime < 0) return 'blue';
    const now = Date.now();
    if (row.expiryTime <= now) return 'error';
    if (row.expiryTime - now < 86400 * 1000 * 3) return 'warning';
    return 'green';
  }

  async function onToggleEnable(row: ClientRecord, next: boolean) {
    setTogglingEmail(row.email);
    try {
      const msg = await setEnable(row, next);
      if (!msg?.success) {
        messageApi.error(msg?.msg || t('somethingWentWrong'));
      }
    } finally {
      setTogglingEmail(null);
    }
  }

  function onAdd() {
    setFormMode('add');
    setEditingClient(null);
    setEditingAttachedIds([]);
    setEditingExternalLinks([]);
    setEditingTunnelAllowedIPs({});
    openDialog('new', setFormOpen);
  }

  const onEdit = useCallback(
    async (email: string) => {
      const row = rowsByEmail.current.get(email);
      if (!row) return;
      setFormMode('edit');
      // Paged list omits per-client secrets to keep the row payload tiny;
      // edit needs them, so fetch the full record first.
      const origin = entry.current;
      const full = await hydrate(row.email);
      if (entry.current !== origin) return;
      const merged: ClientRecord = full ? { ...row, ...full.client } : { ...row };
      setEditingClient(merged);
      const ids = full?.inboundIds ?? (Array.isArray(row.inboundIds) ? row.inboundIds : []);
      setEditingAttachedIds([...ids]);
      setEditingExternalLinks(Array.isArray(full?.externalLinks) ? [...full.externalLinks] : []);
      setEditingTunnelAllowedIPs(full?.tunnelAllowedIPs ?? {});
      openDialog('edit', setFormOpen);
    },
    [hydrate, openDialog],
  );

  const onDelete = useCallback(
    (email: string) => {
      const row = rowsByEmail.current.get(email);
      if (!row) return;
      confirmClient({
        title: t('pages.clients.deleteConfirmTitle', { email: row.email }),
        content: t('pages.clients.deleteConfirmContent'),
        okText: t('delete'),
        okType: 'danger',
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await remove(row.email);
          if (msg?.success) messageApi.success(t('pages.clients.toasts.deleted'));
        },
      });
    },
    [confirmClient, t, remove, messageApi],
  );

  const onResetTraffic = useCallback(
    (email: string) => {
      const row = rowsByEmail.current.get(email);
      if (!row?.email) {
        messageApi.warning(t('pages.clients.resetNotPossible'));
        return;
      }
      confirmClient({
        title: `${t('pages.inbounds.resetTraffic')} — ${row.email}`,
        content: t('pages.inbounds.resetTrafficContent'),
        okText: t('reset'),
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await resetTraffic(row);
          if (msg?.success) messageApi.success(t('pages.clients.toasts.trafficReset'));
        },
      });
    },
    [confirmClient, t, resetTraffic, messageApi],
  );

  const onShowInfo = useCallback(
    async (email: string) => {
      const row = rowsByEmail.current.get(email);
      if (!row) return;
      const origin = entry.current;
      const full = await hydrate(row.email);
      if (entry.current !== origin) return;
      setInfoClient(full ? { ...row, ...full.client, inboundIds: full.inboundIds } : row);
      setViewingTunnelAllowedIPs(full?.tunnelAllowedIPs ?? {});
      openDialog('info', setInfoOpen);
    },
    [hydrate, openDialog],
  );

  const onShowQr = useCallback(
    async (email: string) => {
      const row = rowsByEmail.current.get(email);
      if (!row) return;
      const origin = entry.current;
      const full = await hydrate(row.email);
      if (entry.current !== origin) return;
      setQrClient(full ? { ...row, ...full.client, inboundIds: full.inboundIds } : row);
      setViewingTunnelAllowedIPs(full?.tunnelAllowedIPs ?? {});
      openDialog('qr', setQrOpen, row.email);
    },
    [hydrate, openDialog],
  );

  const resumeQrEmail = task === 'qr' ? taskState?.email : undefined;
  const resumingQr = Boolean(resumeQrEmail && qrClient?.email !== resumeQrEmail && unavailableQrEmail !== resumeQrEmail);
  useEffect(() => {
    if (!resumingQr || !resumeQrEmail) return;
    let active = true;
    void hydrate(resumeQrEmail).then((full) => {
      if (!active) return;
      if (full) {
        setQrClient({ ...full.client, inboundIds: full.inboundIds });
        setViewingTunnelAllowedIPs(full.tunnelAllowedIPs ?? {});
        setQrOpen(true);
      } else {
        setUnavailableQrEmail(resumeQrEmail);
      }
    }, () => {
      if (active) setUnavailableQrEmail(resumeQrEmail);
    });
    return () => { active = false; };
  }, [hydrate, resumeQrEmail, resumingQr]);

  const [refreshing, setRefreshing] = useState(false);
  const onRefreshClick = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), refetchHosts()]);
    } finally {
      setRefreshing(false);
    }
  }, [refresh, refetchHosts]);

  const openText = useCallback((opts: { title: string; content: string; fileName?: string }) => {
    setTextTitle(opts.title);
    setTextContent(opts.content);
    setTextFileName(opts.fileName || '');
    setTextOpen(true);
  }, []);

  const openPrompt = useCallback(
    (opts: {
      title: string;
      okText?: string;
      value?: string;
      confirm: (value: string) => Promise<boolean | void> | boolean | void;
    }) => {
      setPromptTitle(opts.title);
      setPromptOkText(opts.okText || t('confirm'));
      setPromptInitial(opts.value || '');
      setPromptHandler(() => opts.confirm);
      setPromptOpen(true);
    },
    [t],
  );

  const onPromptConfirm = useCallback(
    async (value: string) => {
      if (!promptHandler) {
        if (isMobile) closeClientTask();
        else setPromptOpen(false);
        return;
      }
      setPromptLoading(true);
      try {
        const ok = await promptHandler(value);
        if (ok !== false) {
          if (isMobile) closeClientTask();
          else setPromptOpen(false);
        }
      } finally {
        setPromptLoading(false);
      }
    },
    [closeClientTask, isMobile, promptHandler],
  );

  function onResetAllTraffics() {
    confirmClient({
      title: t('pages.clients.resetAllTrafficsTitle'),
      content: t('pages.clients.resetAllTrafficsContent'),
      okText: t('reset'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        const msg = await resetAllTraffics();
        if (msg?.success) messageApi.success(t('pages.clients.toasts.allTrafficsReset'));
      },
    });
  }

  function onDelDepleted() {
    confirmClient({
      title: t('pages.clients.delDepletedConfirmTitle'),
      content: t('pages.clients.delDepletedConfirmContent'),
      okText: t('delete'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        const msg = await delDepleted();
        if (msg?.success) {
          const deleted = msg.obj?.deleted ?? 0;
          messageApi.success(t('pages.clients.toasts.delDepleted', { count: deleted }));
        }
      },
    });
  }

  function onDeleteOrphans() {
    confirmClient({
      title: t('pages.clients.delOrphansConfirmTitle'),
      content: t('pages.clients.delOrphansConfirmContent'),
      okText: t('delete'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        const msg = await delOrphans();
        if (msg?.success) {
          const deleted = msg.obj?.deleted ?? 0;
          messageApi.success(t('pages.clients.toasts.delOrphans', { count: deleted }));
        }
      },
    });
  }

  async function onExportClients() {
    const origin = entry.current;
    const items = await exportClients();
    if (!items || origin !== entry.current) return;
    openText({
      title: t('pages.clients.exportClients'),
      content: JSON.stringify(items, null, 2),
      fileName: 'clients-export.json',
    });
    if (isMobile) openClientTask('export');
  }

  function onImportClients() {
    openPrompt({
      title: t('pages.clients.importClients'),
      okText: t('pages.clients.import'),
      value: '',
      confirm: async (value) => {
        const msg = await importClients(value);
        if (!msg?.success) return false;
        const created = msg.obj?.created ?? 0;
        const skipped = msg.obj?.skipped ?? [];
        if (skipped.length === 0) {
          messageApi.success(t('pages.clients.toasts.imported', { count: created }));
        } else {
          const firstError = skipped[0]?.reason ?? '';
          messageApi.warning(
            firstError
              ? `${t('pages.clients.toasts.importedMixed', { ok: created, failed: skipped.length })} — ${firstError}`
              : t('pages.clients.toasts.importedMixed', { ok: created, failed: skipped.length }),
          );
        }
        return true;
      },
    });
    if (isMobile) openClientTask('import');
  }

  function onBulkUngroup() {
    const emails = [...selectedRowKeys];
    if (emails.length === 0) return;
    confirmClient({
      title: t('pages.clients.ungroupConfirmTitle', { count: emails.length }),
      content: t('pages.clients.ungroupConfirmContent'),
      okText: t('confirm'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        const msg = await bulkRemoveFromGroup(emails);
        if (msg?.success) {
          setSelectedRowKeys([]);
          const affected =
            (msg.obj as { affected?: number } | undefined)?.affected ?? emails.length;
          messageApi.success(t('pages.clients.ungroupSuccessToast', { count: affected }));
        }
      },
    });
  }

  function onBulkSetEnable(enable: boolean) {
    const emails = [...selectedRowKeys];
    if (emails.length === 0) return;
    confirmClient({
      title: t(
        enable ? 'pages.clients.bulkEnableConfirmTitle' : 'pages.clients.bulkDisableConfirmTitle',
        { count: emails.length },
      ),
      content: t(
        enable
          ? 'pages.clients.bulkEnableConfirmContent'
          : 'pages.clients.bulkDisableConfirmContent',
      ),
      okText: t('confirm'),
      okType: enable ? undefined : 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        const msg = enable ? await bulkEnable(emails) : await bulkDisable(emails);
        setSelectedRowKeys([]);
        const changed = msg?.obj?.changed ?? 0;
        const skipped = msg?.obj?.skipped ?? [];
        const failed = skipped.length;
        const firstError = skipped[0]?.reason ?? msg?.msg ?? '';
        const okKey = enable
          ? 'pages.clients.toasts.bulkEnabled'
          : 'pages.clients.toasts.bulkDisabled';
        const mixedKey = enable
          ? 'pages.clients.toasts.bulkEnabledMixed'
          : 'pages.clients.toasts.bulkDisabledMixed';
        if (failed === 0 && msg?.success) {
          messageApi.success(t(okKey, { count: changed }));
        } else {
          messageApi.warning(
            firstError
              ? `${t(mixedKey, { ok: changed, failed })} — ${firstError}`
              : t(mixedKey, { ok: changed, failed }),
          );
        }
      },
    });
  }

  function onBulkDelete() {
    const emails = [...selectedRowKeys];
    if (emails.length === 0) return;
    confirmClient({
      title: t('pages.clients.bulkDeleteConfirmTitle', { count: emails.length }),
      content: t('pages.clients.bulkDeleteConfirmContent'),
      okText: t('delete'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        const msg = await bulkDelete(emails);
        setSelectedRowKeys([]);
        const ok = msg?.obj?.deleted ?? 0;
        const skipped = msg?.obj?.skipped ?? [];
        const failed = skipped.length;
        const firstError = skipped[0]?.reason ?? msg?.msg ?? '';
        if (failed === 0 && msg?.success) {
          messageApi.success(t('pages.clients.toasts.bulkDeleted', { count: ok }));
        } else {
          messageApi.warning(
            firstError
              ? `${t('pages.clients.toasts.bulkDeletedMixed', { ok, failed })} — ${firstError}`
              : t('pages.clients.toasts.bulkDeletedMixed', { ok, failed }),
          );
        }
      },
    });
  }

  const onSave = useCallback(
    async (
      payload: Record<string, unknown> | { client: Record<string, unknown>; inboundIds: number[] },
      meta:
        | { isEdit: false; email: string; externalLinks: ExternalLinkInput[] }
        | {
            isEdit: true;
            email: string;
            attach: number[];
            detach: number[];
            externalLinks: ExternalLinkInput[];
          },
    ) => {
      if (!meta.isEdit) {
        const createMsg = await create(payload);
        if (!createMsg?.success) return createMsg;
        if (meta.email && meta.externalLinks.length > 0) {
          const r = await setExternalLinks(meta.email, meta.externalLinks);
          if (!r?.success) return r;
        }
        return createMsg;
      }
      const updateMsg = await update(meta.email, payload);
      if (!updateMsg?.success) return updateMsg;
      const rawEmail = (payload as { email?: unknown }).email;
      const emailKey =
        typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail.trim() : meta.email;
      if (Array.isArray(meta.attach) && meta.attach.length > 0) {
        const r = await attach(emailKey, meta.attach);
        if (!r?.success) return r;
      }
      if (Array.isArray(meta.detach) && meta.detach.length > 0) {
        const r = await detach(emailKey, meta.detach);
        if (!r?.success) return r;
      }
      // Always replace the client's external links (an empty set clears them).
      const r = await setExternalLinks(emailKey, meta.externalLinks);
      if (!r?.success) return r;
      return updateMsg;
    },
    [create, update, attach, detach, setExternalLinks],
  );

  const pageClass = useMemo(() => {
    const classes = ['clients-page'];
    if (isDark) classes.push('is-dark');
    if (isUltra) classes.push('is-ultra');
    return classes.join(' ');
  }, [isDark, isUltra]);

  const onTableChange: NonNullable<TableProps<ClientRecord>['onChange']> = (pag) => {
    if (pag?.current) setCurrentPage(pag.current);
    if (pag?.pageSize) setPageSizeChoice(pag.pageSize);
  };

  const baseColumns = useMemo<ColumnsType<ClientRecord>>(
    () => [
      {
        title: t('pages.clients.actions'),
        key: 'actions',
        width: 200,
        render: (_v, record) => (
          <ClientRowActions
            email={record.email}
            onShowQr={onShowQr}
            onShowInfo={onShowInfo}
            onResetTraffic={onResetTraffic}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ),
      },
      {
        title: t('pages.clients.enabled'),
        key: 'enable',
        width: 80,
        render: (_v, record) => (
          <Switch
            checked={!!record.enable}
            size="small"
            loading={togglingEmail === record.email}
            aria-label={t('pages.clients.enabled')}
            onChange={(next) => onToggleEnable(record, next)}
          />
        ),
      },
      {
        title: t('pages.clients.online'),
        key: 'online',
        width: 90,
        render: (_v, record) => {
          const bucket = clientBucket(record);
          const lastOnline = record.traffic?.lastOnline ?? 0;
          const lastSubFetch = record.traffic?.lastSubFetch ?? 0;
          const lastOnlineTitle = `${t('lastOnline')}: ${lastOnline > 0 ? IntlUtil.formatDate(lastOnline, datepicker) : '-'}\n${t('lastSubFetch')}: ${lastSubFetch > 0 ? IntlUtil.formatDate(lastSubFetch, datepicker) : '-'}`;
          if (bucket === 'depleted')
            return (
              <Tooltip title={lastOnlineTitle}>
                <Tag color="error">{t('depleted')}</Tag>
              </Tooltip>
            );
          if (record.enable && isOnline(record.email))
            return (
              <Tag color="green" className="dot-tag">
                <span className="online-dot" data-status-pulse aria-hidden />
                {t('pages.clients.online')}
              </Tag>
            );
          if (!record.enable) return <Tag>{t('disabled')}</Tag>;
          if (bucket === 'expiring') return <Tag color="warning">{t('depletingSoon')}</Tag>;
          return (
            <Tooltip title={lastOnlineTitle}>
              <Tag className="vi-offline-tag">{t('pages.clients.offline')}</Tag>
            </Tooltip>
          );
        },
      },
      {
        title: t('pages.clients.client'),
        key: 'email',
        width: 220,
        render: (_v, record) => (
          <div className="email-cell">
            <span className="email">{record.email}</span>
            {record.subId && (
              <span className="sub" title={record.subId}>
                {record.subId}
              </span>
            )}
            <ClientCardComment comment={record.comment} className="sub" />
          </div>
        ),
      },
      {
        title: t('pages.clients.group'),
        key: 'group',
        width: 130,
        hidden: allGroups.length === 0,
        render: (_v, record) => {
          if (!record.group) return <Typography.Text type="secondary">—</Typography.Text>;
          const isActive = filters.groups.includes(record.group);
          const filterByGroup = () => {
            if (!isActive) setFilters({ ...filters, groups: [...filters.groups, record.group!] });
          };
          return (
            <Tag
              color="geekblue"
              style={{ margin: 0, cursor: 'pointer', opacity: isActive ? 0.6 : 1 }}
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                filterByGroup();
              }}
              onKeyDown={activateOnKey(filterByGroup)}
            >
              {record.group}
            </Tag>
          );
        },
      },
      {
        title: t('pages.clients.attachedInbounds'),
        key: 'inboundIds',
        width: 170,
        render: (_v, record) => {
          return (
            <ClientInboundChips
              ids={record.inboundIds || EMPTY_INBOUND_IDS}
              inboundsById={inboundsById}
              protocolColors={INBOUND_PROTOCOL_COLORS}
              chipLimit={INBOUND_CHIP_LIMIT}
            />
          );
        },
      },
      {
        title: t('pages.clients.traffic'),
        key: 'traffic',
        width: 300,
        render: (_v, record) => (
          <ClientTrafficCell
            up={record.traffic?.up}
            down={record.traffic?.down}
            total={record.totalGB}
            enabled={record.enable}
            trafficDiff={trafficDiff}
          />
        ),
      },
      {
        title: t('pages.clients.speed'),
        key: 'speed',
        width: SPEED_COLUMN_WIDTH,
        align: 'center',
        render: (_v, record) => {
          const speed = clientSpeed[record.email];
          if (!isActiveSpeed(speed)) {
            return (
              <Tag color="default" className={SPEED_TAG_CLASS_NAME} style={SPEED_TAG_STYLE}>
                —
              </Tag>
            );
          }
          return <ClientSpeedTag speed={speed} tableCell />;
        },
      },
      {
        title: t('pages.clients.remaining'),
        key: 'remaining',
        width: 130,
        render: (_v, record) => <Tag color={remainingColor(record)}>{remainingLabel(record)}</Tag>,
      },
      {
        title: t('pages.clients.duration'),
        key: 'expiryTime',
        width: 130,
        render: (_v, record) => (
          <Tooltip title={expiryLabel(record)}>
            <Tag color={expiryColor(record)}>
              {record.expiryTime ? expiryRelative(record) : '∞'}
            </Tag>
          </Tooltip>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      t,
      togglingEmail,
      clientBucket,
      isOnline,
      inboundsById,
      filters,
      allGroups,
      datepicker,
      trafficDiff,
      clientSpeed,
    ],
  );

  const [hiddenColumns, setHiddenColumns] = useHiddenClientColumns();

  const columnOptions = useMemo(() => clientColumnOptions(baseColumns), [baseColumns]);
  const columns = useMemo(
    () => hideClientColumns(baseColumns, hiddenColumns),
    [baseColumns, hiddenColumns],
  );

  const rowClassName = useCallback(
    (record: ClientRecord) => {
      const bucket = clientBucket(record);
      if (bucket === 'depleted') return 'client-row-depleted';
      if (bucket === 'expiring') return 'client-row-expiring';
      return '';
    },
    [clientBucket],
  );

  const tablePagination = {
    current: currentPage,
    pageSize: tablePageSize,
    total: filtered,
    showSizeChanger: filtered > 10,
    pageSizeOptions: ['10', '25', '50', '100', '200'],
    hideOnSinglePage: filtered <= tablePageSize,
    showTotal: (n: number) => `${n}`,
  };

  const rowSelection = {
    selectedRowKeys,
    onChange: (keys: React.Key[]) => setSelectedRowKeys(keys as string[]),
  };

  function toggleSelect(email: string, checked: boolean) {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(email);
      else next.delete(email);
      return Array.from(next);
    });
  }

  function selectAll(checked: boolean) {
    setSelectedRowKeys(checked ? filteredClients.map((c) => c.email) : []);
  }

  const allSelected =
    filteredClients.length > 0 && selectedRowKeys.length === filteredClients.length;
  const someSelected =
    selectedRowKeys.length > 0 && selectedRowKeys.length < filteredClients.length;

  const isOnlyBucket = (bucket: string) =>
    filters.buckets.length === 1 && filters.buckets[0] === bucket;

  // Clicking the card that is already the sole status filter clears it again.
  function selectBucket(bucket: string | null) {
    const buckets = bucket && !isOnlyBucket(bucket) ? [bucket] : [];
    setFilters({ ...filters, buckets });
  }

  function clearOneFilter<K extends keyof ClientFilters>(key: K) {
    if (key === 'expiryFrom' || key === 'expiryTo') {
      setFilters({ ...filters, expiryFrom: undefined, expiryTo: undefined });
      return;
    }
    if (key === 'usageFromGB' || key === 'usageToGB') {
      setFilters({ ...filters, usageFromGB: undefined, usageToGB: undefined });
      return;
    }
    setFilters({ ...filters, [key]: emptyFilters()[key] });
  }

  function applySort(value: string) {
    const option = SORT_OPTIONS.find((entry) => entry.value === value);
    setSortColumn(option?.column ?? null);
    setSortOrder(option?.order ?? null);
  }

  const directoryActions =
    selectedRowKeys.length > 0
      ? [
          {
            key: 'attach',
            icon: <UsergroupAddOutlined aria-hidden />,
            label: t('pages.clients.attach'),
            onClick: () => openDialog('bulk-attach', setBulkAttachOpen),
          },
          {
            key: 'detach',
            icon: <UsergroupDeleteOutlined aria-hidden />,
            label: t('pages.clients.detach'),
            danger: true,
            onClick: () => openDialog('bulk-detach', setBulkDetachOpen),
          },
          {
            key: 'addToGroup',
            icon: <TagsOutlined aria-hidden />,
            label: t('pages.clients.addToGroup'),
            onClick: () => openDialog('bulk-group', setBulkGroupOpen),
          },
          {
            key: 'ungroup',
            icon: <UngroupIcon />,
            label: t('pages.clients.ungroup'),
            danger: true,
            onClick: onBulkUngroup,
          },
          { type: 'divider' as const },
          {
            key: 'enable',
            icon: <CheckCircleOutlined aria-hidden />,
            label: t('pages.clients.enable'),
            onClick: () => onBulkSetEnable(true),
          },
          {
            key: 'disable',
            icon: <StopOutlined aria-hidden />,
            label: t('pages.clients.disable'),
            danger: true,
            onClick: () => onBulkSetEnable(false),
          },
          {
            key: 'adjust',
            icon: <ClockCircleOutlined aria-hidden />,
            label: t('pages.clients.adjust'),
            onClick: () => openDialog('bulk-adjust', setBulkAdjustOpen),
          },
          {
            key: 'subLinks',
            icon: <LinkOutlined aria-hidden />,
            label: t('pages.clients.subLinks'),
            onClick: () => openDialog('bulk-links', setSubLinksOpen),
          },
        ]
      : [
          {
            key: 'bulk',
            icon: <UsergroupAddOutlined aria-hidden />,
            label: t('pages.clients.bulk'),
            onClick: () => openDialog('bulk-add', setBulkAddOpen),
          },
          {
            key: 'export',
            icon: <DownloadOutlined aria-hidden />,
            label: t('pages.clients.exportClients'),
            onClick: onExportClients,
          },
          {
            key: 'import',
            icon: <UploadOutlined aria-hidden />,
            label: t('pages.clients.importClients'),
            onClick: onImportClients,
          },
          {
            key: 'resetAll',
            icon: <RetweetOutlined aria-hidden />,
            label: t('pages.clients.resetAllTraffics'),
            onClick: onResetAllTraffics,
          },
          { type: 'divider' as const },
          {
            key: 'delDepleted',
            icon: <RestOutlined aria-hidden />,
            label: t('pages.clients.delDepleted'),
            danger: true,
            onClick: onDelDepleted,
          },
          {
            key: 'delOrphans',
            icon: <DisconnectOutlined aria-hidden />,
            label: t('pages.clients.delOrphans'),
            danger: true,
            onClick: onDeleteOrphans,
          },
        ];

  const sortControl = (
    <Select
      value={sortValueFor(sortColumn, sortOrder)}
      aria-label={t('sort')}
      suffix={<SortAscendingOutlined aria-hidden />}
      style={{ minWidth: 200 }}
      onChange={applySort}
      options={SORT_OPTIONS.map((o) => ({
        value: o.value,
        label: t(o.labelKey),
      }))}
    />
  );

  const batchTitle = t('pages.inbounds.mobile.batchManage', { defaultValue: 'Manage multiple' });
  const operationsTitle = t('appearance.listActions', { defaultValue: 'List actions' });
  const mobileSearchVisible = mobileSearchOpen || Boolean(searchKey);
  const openRecord = taskState?.email ? clients.find((row) => row.email === taskState.email) : undefined;
  const selectedInboundId = taskState?.inboundId;
  const recordInbound = selectedInboundId !== undefined && openRecord?.inboundIds?.includes(selectedInboundId)
    ? inboundsById[selectedInboundId] : undefined;
  const recordInboundName = recordInbound ? inboundLabel(recordInbound.id) || `#${recordInbound.id}` : '';
  function onDetachRecordInbound() {
    if (!openRecord || !recordInbound) return;
    const email = openRecord.email;
    const inboundId = recordInbound.id;
    const origin = entry.current;
    confirmClient({
      title: t('pages.clients.detachInbound'),
      content: t('pages.clients.detachInboundConfirm', { email, inbound: recordInboundName }),
      okText: t('pages.clients.detachInboundSubmit'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        if (entry.current !== origin || !rowsByEmail.current.get(email)?.inboundIds?.includes(inboundId)) return;
        const result = await detach(email, [inboundId]);
        if (!result?.success) return;
        messageApi.success(t('pages.clients.detachInboundDone', { inbound: recordInboundName }));
        if (entry.current === origin) closeClientTask();
      },
    });
  }
  const toggleMobileSearch = () => {
    if (mobileSearchVisible) {
      if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
      setSearchKey('');
      setMobileSearchOpen(false);
    } else setMobileSearchOpen(true);
  };
  const onMobileActions = () => {
    if (task === 'batch' && selectedRowKeys.length === 0) closeClientTask();
    else openClientTask(task === 'batch' ? 'bulk-actions' : 'operations');
  };
  const mobileDirectory = (
    <section className="vela-client-list" aria-label={t('appearance.allClients')}>
      <div className="vela-client-tools">
        <header className="vela-client-heading">
          {!mobileSearchVisible && <h2><UnorderedListOutlined aria-hidden /><span>{t('appearance.allClients')}</span></h2>}
          <button type="button" className="vela-client-search-toggle"
            aria-expanded={mobileSearchVisible} aria-controls={mobileSearchId}
            aria-label={mobileSearchVisible ? t('close') : t('search')} onClick={toggleMobileSearch}>
            {mobileSearchVisible ? <CloseOutlined aria-hidden /> : <SearchOutlined aria-hidden />}
          </button>
          <div id={mobileSearchId} className="vela-client-search" data-vela-search-anchor hidden={!mobileSearchVisible}>
            {mobileSearchVisible && <MobileDirectorySearch value={searchKey} onChange={setSearchKey}
              placeholder={t('search')} clearable={false} />}
          </div>
        </header>
        <button type="button" className="vela-client-toolbar-actions" aria-label={operationsTitle} onClick={onMobileActions}>
          <ControlOutlined aria-hidden /> <span>{t('pages.inbounds.mobile.toolbarActions', { defaultValue: 'Actions' })}</span>
        </button>
      </div>
      {(activeCount > 0 || debouncedSearch.trim()) && (
        <div className="vela-client-filter-summary">
          <span>{t('pages.clients.showingCount', { shown: filtered, total })}</span>
          {activeCount > 0 && <button type="button" onClick={() => setFilters(emptyFilters())}>{t('pages.clients.clearAllFilters')}</button>}
        </div>
      )}
      {filteredClients.length === 0 && <p role="status" className="vela-client-empty">{t('noData')}</p>}
      <ul className="vela-client-rows">
        {selecting && filteredClients.length > 0 && (
          <li className="vela-client-card">
            <Checkbox className="vela-client-choice" checked={allSelected} indeterminate={someSelected}
              onChange={(event) => selectAll(event.target.checked)}>{t('pages.clients.selectAll')}</Checkbox>
          </li>
        )}
        {filteredClients.map((row) => {
          const bucket = clientBucket(row);
          const online = isOnline(row.email);
          const inboundIds = row.inboundIds ?? EMPTY_INBOUND_IDS;
          const hostCandidates = new Map<string, number>();
          const presence = new Map<number, { state: 'online' | 'offline' | 'unknown'; guid?: string; hostOffline?: boolean }>();
          for (const id of inboundIds) {
            const inbound = inboundsById[id];
            if (!inbound) continue;
            const nodeId = inbound.nodeId ?? 0;
            const node = nodeId > 0 ? nodeById.get(nodeId) : undefined;
            const guid = inbound.originNodeGuid || (nodeId > 0 ? `node:${nodeId}` : '');
            const child = guid ? childByGuid.get(guid) : undefined;
            const live = node?.guid === guid ? liveNodePresence?.[nodeId] : undefined;
            if ((live ? !live.reachable : node?.status === 'offline') || node?.enable === false || child?.status === 'offline') {
              presence.set(id, { state: 'offline', hostOffline: true });
            } else if (inbound.enable === false) {
              presence.set(id, { state: 'offline' });
            } else if (!guid || (!live && (!onlineByGuid || (nodeId > 0 && node?.status !== 'online'))) || (child && child.status !== 'online')) {
              presence.set(id, { state: 'unknown' });
            } else {
              const active = live ? live.active : activeInboundsByGuid?.[guid];
              const onlineEmails = live ? live.online : onlineByGuid?.[guid];
              if (!onlineEmails?.includes(row.email) || (Array.isArray(active) && inbound.tag && !active.includes(inbound.tag))) {
                presence.set(id, { state: 'offline' });
              } else {
                // Presence is attributed to a host. Multiple eligible bindings
                // on that host cannot all be assumed to carry this user.
                hostCandidates.set(guid, (hostCandidates.get(guid) ?? 0) + 1);
                presence.set(id, { state: 'online', guid });
              }
            }
          }
          const lines = inboundIds.length
            ? inboundIds.map((id) => ({ id, ...serverIdentity(inboundLabel(id) || t('pages.clients.inboundNameUnavailable')) }))
            : [{ id: 'unattached', name: t('pages.clients.noAttachedInbounds'), flag: undefined }];
          const title = (
            <span className="vela-client-inbound-lines">
              {lines.map(({ id, name, flag }, index) => {
                const sample = typeof id === 'number' ? presence.get(id) : undefined;
                const observed = sample?.guid && hostCandidates.get(sample.guid) !== 1
                  ? 'unknown' : sample?.state ?? (id === 'unattached' ? 'offline' : 'unknown');
                const state = sample?.hostOffline ? 'offline' : !row.enable ? 'deactive'
                  : bucket === 'depleted' || bucket === 'expiring' ? bucket : observed;
                const status = t(state === 'deactive' ? 'disabled' : state === 'depleted' ? 'depleted'
                  : state === 'expiring' ? 'depletingSoon' : state === 'unknown' ? 'pages.nodes.statusValues.unknown'
                    : state === 'online' ? 'online' : 'pages.clients.offline');
                const contents = (
                  <>
                    <span className="vela-client-name">
                      <span className="vela-client-name-mark" aria-hidden>
                        {flag ? <ServerFlag flag={flag} /> :
                          <span className="vela-client-name-dot" data-status-pulse={state === 'online' || undefined} />}
                      </span>
                      <span className="vela-client-identity">
                        <strong className="vela-client-inbound" title={name}>{name}</strong>
                        <span className="vela-inline-divider" aria-hidden>·</span>
                        <span className="vela-client-account" title={row.email}>{row.email}</span>
                      </span>
                      {index === 0 && row.comment && <small>{row.comment}</small>}
                    </span>
                    <span className="vela-client-state" data-status={state === 'online' ? 'active' : state}>
                      {status}{!selecting && <RightOutlined aria-hidden />}
                    </span>
                  </>
                );
                return selecting ? (
                  <span className="vela-client-inbound-line" key={id}>{contents}</span>
                ) : (
                  <button type="button" className="vela-client-inbound-line vela-client-inbound-link" key={id}
                    aria-label={[name, row.email, status].join(' · ')}
                    onClick={() => openClientTask('record', row.email, typeof id === 'number' ? id : undefined)}>
                    {contents}
                  </button>
                );
              })}
            </span>
          );
          const speed = clientSpeed[row.email];
          const cardOnline = online || Array.from(presence.values()).some((binding) => binding.state === 'online');
          return (
            <li className="vela-client-card" key={row.email}>
              {selecting ? (
                <Checkbox className="vela-client-choice" checked={selectedRowKeys.includes(row.email)}
                  aria-label={row.email} onChange={(event) => toggleSelect(row.email, event.target.checked)}>
                  {title}
                </Checkbox>
              ) : (
                <div className="vela-client-record">{title}</div>
              )}
              <div className="vela-client-usage">
                <ClientTrafficCell compact up={row.traffic?.up} down={row.traffic?.down} total={row.totalGB}
                  enabled={row.enable} trafficDiff={trafficDiff} speed={row.enable && cardOnline ? speed ?? { down: 0, up: 0 } : undefined} />
              </div>
            </li>
          );
        })}
      </ul>
      {filtered > tablePageSize && (
        <Pagination className="vela-client-pagination" current={currentPage} pageSize={tablePageSize} total={filtered}
          showSizeChanger pageSizeOptions={['10', '25', '50', '100', '200']} size="small" showTotal={(n) => String(n)}
          onChange={(page, size) => {
            setCurrentPage(page);
            if (size !== tablePageSize) setPageSizeChoice(size);
          }} />
      )}
      {task === 'batch' && (
        <div className="vela-client-batch-bar vela-mobile-bottom-bar">
          <button type="button" className="vela-client-batch-back" onClick={closeClientTask}><LeftOutlined aria-hidden />{t('appearance.back')}</button>
          <span role="status">{t('pages.clients.selectedCount', { count: selectedRowKeys.length })}</span>
          <button type="button" disabled={!selectedRowKeys.length} onClick={() => openClientTask('bulk-actions')}>
            {t('pages.inbounds.mobile.toolbarActions', { defaultValue: 'Actions' })}
          </button>
        </div>
      )}
    </section>
  );

  const renderActionRows = () => directoryActions.map((item, index) => 'type' in item ? (
    <hr className="vela-client-action-divider" key={index} />
  ) : (
    <ClientActionRow key={item.key} icon={item.icon} danger={item.danger} onClick={() => { void item.onClick(); }}>
      {item.label}
    </ClientActionRow>
  ));
  const recordTitle = [recordInboundName, openRecord?.email].filter(Boolean).join(' · ');
  const taskTitle = task === 'record' ? recordTitle || t('pages.clients.clientInfo')
    : task === 'sort' ? t('sort') : task === 'filter' ? t('pages.clients.filterTitle')
    : task === 'bulk-actions' ? batchTitle : operationsTitle;
  const actionPage = (
    <MobilePanelSurface mode="screen" title={taskTitle} onClose={closeClientTask} scrollKey={location.key}>
      {task === 'operations' && <>
        <div className="vela-client-action-group">
          <ClientActionRow icon={<FilterOutlined />} onClick={() => openClientTask('filter')}>
            {activeCount ? t('filter') + ' (' + activeCount + ')' : t('filter')}
          </ClientActionRow>
          <ClientActionRow icon={<SortAscendingOutlined />} onClick={() => openClientTask('sort')}>{t('sort')}</ClientActionRow>
          <ClientActionRow icon={<CheckSquareOutlined />} disabled={filteredClients.length === 0}
            onClick={() => openClientTask('batch')}>{batchTitle}</ClientActionRow>
        </div>
        <div className="vela-client-action-group">{renderActionRows()}</div>
      </>}
      {task === 'bulk-actions' && (
        <div className="vela-client-action-group">
          {selectedRowKeys.length > 0 && renderActionRows()}
          <ClientActionRow icon={<DeleteOutlined />} danger disabled={!selectedRowKeys.length} onClick={onBulkDelete} next={false}>{t('delete')}</ClientActionRow>
        </div>
      )}
      {task === 'sort' && (
        <div className="vela-client-action-group">
          {SORT_OPTIONS.map(({ value, labelKey }) => (
            <ClientActionRow key={value} icon={value === sortValueFor(sortColumn, sortOrder) ? <CheckCircleOutlined /> : <SortAscendingOutlined />}
              onClick={() => { applySort(value); closeClientTask(); }} next={false}>{t(labelKey)}</ClientActionRow>
          ))}
        </div>
      )}
      {task === 'record' && (openRecord ? (
        <div className="vela-client-action-group">
          <label className="vela-client-switch"><span>{t('pages.clients.enabled')}</span>
            <Switch checked={!!openRecord.enable} loading={togglingEmail === openRecord.email}
              aria-label={t('pages.clients.enabled')} onChange={(on) => onToggleEnable(openRecord, on)} />
          </label>
          <ClientActionRow icon={<InfoCircleOutlined />} onClick={() => void onShowInfo(openRecord.email)}>{t('pages.clients.clientInfo')}</ClientActionRow>
          <ClientActionRow icon={<EditOutlined />} onClick={() => void onEdit(openRecord.email)}>{t('edit')}</ClientActionRow>
          <ClientActionRow icon={<QrcodeOutlined />} onClick={() => void onShowQr(openRecord.email)}>{t('pages.clients.qrCode')}</ClientActionRow>
          {recordInbound && (
            <ClientActionRow icon={<LinkOutlined />} onClick={() => void navigate({
              pathname: '/inbounds/actions/record-actions',
              search: new URLSearchParams({ id: String(recordInbound.id) }).toString(),
            }, { state: { fromList: true } })}>
              {t('pages.inbounds.mobile.manageRecord', { defaultValue: 'Manage this inbound' })}
            </ClientActionRow>
          )}
          <ClientActionRow icon={<RetweetOutlined />} onClick={() => onResetTraffic(openRecord.email)} next={false}>{t('pages.inbounds.resetTraffic')}</ClientActionRow>
          {recordInbound && (
            <ClientActionRow icon={<UsergroupDeleteOutlined />} onClick={onDetachRecordInbound} danger next={false}>
              {t('pages.clients.detachInbound')}
            </ClientActionRow>
          )}
          {selectedInboundId === undefined && !openRecord.inboundIds?.length && (
            <ClientActionRow icon={<DeleteOutlined />} onClick={() => onDelete(openRecord.email)} danger next={false}>
              {t('delete')}
            </ClientActionRow>
          )}
        </div>
      ) : <p className="vela-client-empty">{t('noData')}</p>)}
    </MobilePanelSurface>
  );

  const closeDialog = (setOpen: (open: boolean) => void) => (open: boolean) => {
    if (isMobile && !open) closeClientTask();
    else setOpen(open);
  };
  const closeTaskAfterSubmit = (setOpen: (open: boolean) => void, fromDetail?: boolean) => (open: boolean) => {
    if (!open && isMobile && fromDetail) {
      if (entry.current !== location.key) return;
      entry.current = '';
      if (taskState?.fromClients) void navigate(-2);
      else void navigate('/clients', { replace: true });
      return;
    }
    closeDialog(setOpen)(open);
  };
  const formVisible = isMobile ? task === 'new' || (task === 'edit' && formOpen) : formOpen;
  const editingForm = isMobile ? task === 'edit' : formMode === 'edit';
  const dialogTasks = new Set([
    ...(formVisible ? ['new', 'edit'] : []),
    ...(infoOpen ? ['info'] : []),
    ...(qrOpen ? ['qr'] : []),
    ...(bulkAddOpen ? ['bulk-add'] : []),
    ...(bulkAdjustOpen ? ['bulk-adjust'] : []),
    ...(subLinksOpen ? ['bulk-links'] : []),
    ...(bulkGroupOpen ? ['bulk-group'] : []),
    ...(bulkAttachOpen ? ['bulk-attach'] : []),
    ...(bulkDetachOpen ? ['bulk-detach'] : []),
    ...(textOpen ? ['export'] : []),
    ...(promptOpen ? ['import'] : []),
  ]);
  const taskDialogs = (
    <>
        <LazyMount when={formVisible && (!isMobile || (task === 'new' || task === 'edit'))} fallback={isMobile ? null : undefined}>
          <ClientFormModal
            key={isMobile ? (editingForm ? editingClient?.email : 'new') : undefined}
            open={formVisible}
            mode={editingForm ? 'edit' : 'add'}
            client={editingForm ? editingClient : null}
            attachedIds={editingAttachedIds}
            attachedExternalLinks={editingExternalLinks}
            tunnelAllowedIPs={editingTunnelAllowedIPs}
            inbounds={inbounds}
            tgBotEnable={tgBotEnable}
            groups={allGroups}
            save={onSave}
            resetTraffic={resetTraffic}
            onOpenChange={closeTaskAfterSubmit(setFormOpen, taskState?.fromClientForm)}
            mobileSection={mobileFormSection} onMobileSectionChange={onClientFormSection}
          />
        </LazyMount>
        <LazyMount when={infoOpen && (!isMobile || (task === 'info'))}>
          <ClientInfoModal
            open={infoOpen}
            client={currentInfoClient}
            inboundsById={inboundsById}
            tunnelAllowedIPs={viewingTunnelAllowedIPs}
            isOnline={infoClient ? isOnline(infoClient.email) : false}
            speed={infoClient ? clientSpeed[infoClient.email] : undefined}
            subSettings={subSettings}
            hosts={hosts}
            onOpenChange={closeDialog(setInfoOpen)}
          />
        </LazyMount>
        <LazyMount when={qrOpen && (!isMobile || (task === 'qr'))}>
          <ClientQrModal
            open={qrOpen}
            client={qrClient}
            inboundsById={inboundsById}
            tunnelAllowedIPs={viewingTunnelAllowedIPs}
            subSettings={subSettings}
            hosts={hosts}
            onOpenChange={closeDialog(setQrOpen)}
          />
        </LazyMount>
        <LazyMount when={bulkAddOpen && (!isMobile || (task === 'bulk-add'))}>
          <ClientBulkAddModal
            open={bulkAddOpen}
            inbounds={inbounds}
            groups={allGroups}
            onOpenChange={closeDialog(setBulkAddOpen)}
            onSaved={() => closeDialog(setBulkAddOpen)(false)}
          />
        </LazyMount>
        <LazyMount when={bulkAdjustOpen && (!isMobile || (task === 'bulk-adjust'))}>
          <ClientBulkAdjustModal
            open={bulkAdjustOpen}
            count={selectedRowKeys.length}
            onOpenChange={closeTaskAfterSubmit(setBulkAdjustOpen, taskState?.clientDetailOrigin === 'adjust')}
            onSubmit={async (addDays, addBytes, flow, limitHwid, adTag, externalLinks) => {
              const msg = await bulkAdjust(
                [...selectedRowKeys],
                addDays,
                addBytes,
                flow,
                limitHwid,
                adTag,
                externalLinks,
              );
              if (msg?.success) {
                setSelectedRowKeys([]);
                return msg.obj ?? { adjusted: 0 };
              }
              return null;
            }}
          />
        </LazyMount>
        <LazyMount when={subLinksOpen && (!isMobile || (task === 'bulk-links'))}>
          <SubLinksModal
            open={subLinksOpen}
            emails={selectedRowKeys}
            clients={clients}
            subSettings={subSettings}
            onOpenChange={closeDialog(setSubLinksOpen)}
          />
        </LazyMount>
        <LazyMount when={bulkGroupOpen && (!isMobile || (task === 'bulk-group'))}>
          <BulkAddToGroupModal
            mobileRootClassName="vela-client-task-surface"
            open={bulkGroupOpen}
            count={selectedRowKeys.length}
            groups={allGroups}
            onOpenChange={closeDialog(setBulkGroupOpen)}
            onSubmit={async (group) => {
              const msg = await bulkAddToGroup([...selectedRowKeys], group);
              if (msg?.success) {
                setSelectedRowKeys([]);
                return (msg.obj as { affected?: number } | undefined) ?? { affected: 0 };
              }
              return null;
            }}
          />
        </LazyMount>
        <LazyMount when={bulkAttachOpen && (!isMobile || (task === 'bulk-attach'))}>
          <BulkAttachInboundsModal
            open={bulkAttachOpen}
            count={selectedRowKeys.length}
            inbounds={inbounds}
            onOpenChange={closeDialog(setBulkAttachOpen)}
            onSubmit={async (inboundIds) => {
              const msg = await bulkAttach([...selectedRowKeys], inboundIds);
              if (msg?.success) {
                setSelectedRowKeys([]);
                return msg.obj ?? { attached: [], skipped: [], errors: [] };
              }
              return null;
            }}
          />
        </LazyMount>
        <LazyMount when={bulkDetachOpen && (!isMobile || (task === 'bulk-detach'))}>
          <BulkDetachInboundsModal
            open={bulkDetachOpen}
            count={selectedRowKeys.length}
            inbounds={inbounds}
            onOpenChange={closeDialog(setBulkDetachOpen)}
            onSubmit={async (inboundIds) => {
              const msg = await bulkDetach([...selectedRowKeys], inboundIds);
              if (msg?.success) {
                setSelectedRowKeys([]);
                return msg.obj ?? { detached: [], skipped: [], errors: [] };
              }
              return null;
            }}
          />
        </LazyMount>
        <LazyMount when={filterDrawerOpen}>
          <FilterDrawer
            open={filterDrawerOpen}
            onOpenChange={setFilterDrawerOpen}
            filters={filters}
            onChange={setFilters}
            inbounds={inbounds}
            protocols={protocolOptions}
            groups={groupOptions}
            nodes={nodes}
          />
        </LazyMount>
        <LazyMount when={textOpen && (!isMobile || (task === 'export'))}>
          <TextModal
            open={textOpen}
            mobileRootClassName="vela-client-task-surface"
            onClose={() => closeDialog(setTextOpen)(false)}
            title={textTitle}
            content={textContent}
            fileName={textFileName}
            json
          />
        </LazyMount>
        <LazyMount when={promptOpen && (!isMobile || (task === 'import'))}>
          <PromptModal
            open={promptOpen}
            mobileRootClassName="vela-client-task-surface"
            onClose={() => closeDialog(setPromptOpen)(false)}
            title={promptTitle}
            okText={promptOkText}
            type={isMobile ? 'textarea' : undefined}
            initialValue={promptInitial}
            loading={promptLoading}
            json
            onConfirm={onPromptConfirm}
          />
        </LazyMount>
    </>
  );

  const directoryPending = !fetched || !hostsFetched;
  const directoryError = fetchError || hostsError;
  const directoryStats: SummaryStatProps[] = [
    { title: t('appearance.totalClients'), value: summary.total,
      prefix: <TeamOutlined aria-hidden />, onSelect: () => selectBucket(null) },
    { title: t('online'), value: summary.onlineCount,
      emails: summary.online, prefix: <span className="dot dot-online" data-status-pulse={summary.onlineCount > 0 || undefined} aria-hidden />,
      selected: isOnlyBucket('online'), onSelect: () => selectBucket('online') },
    { title: t('depleted'), value: summary.depletedCount,
      emails: summary.depleted, prefix: <span className="dot dot-red" />,
      selected: isOnlyBucket('depleted'), onSelect: () => selectBucket('depleted') },
    { title: t('depletingSoon'), value: summary.expiringCount,
      emails: summary.expiring, prefix: <span className="dot dot-orange" />,
      selected: isOnlyBucket('expiring'), onSelect: () => selectBucket('expiring') },
    { title: t('disabled'), value: summary.deactiveCount,
      emails: summary.deactive, prefix: <span className="dot dot-gray" />,
      selected: isOnlyBucket('deactive'), onSelect: () => selectBucket('deactive') },
    { title: t('subscription.active'), value: summary.active, prefix: <span className="dot dot-green" />,
      selected: isOnlyBucket('active'), onSelect: () => selectBucket('active') },
  ];
  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      {modalContextHolder}
      {confirmationDialog}
      <Layout className={pageClass} data-client-subpage={taskVisible || undefined}>
        {!isMobile && <AppSidebar />}
        <Layout className="content-shell">
          {isMobile ? (
            <main className="content-area vela-directory" id="content-layout" ref={listViewport}>
              {directoryPending ? <PanelLoading /> : directoryError ? (
                <ClientMobileGroup>
                  <p className="vela-management-note" role="alert">{directoryError}</p>
                  <ClientMobileEntry next={false} disabled={refreshing} onClick={onRefreshClick}>
                    {t('refresh')}
                  </ClientMobileEntry>
                </ClientMobileGroup>
              ) : (
                <>
                  <MobileSlideAdd
                    label={t('pages.clients.addClients')}
                    variant="user"
                    editorOpen={task === 'edit' || task === 'new'}
                    onPrepare={() => { void loadClientForm().catch(() => {}); }}
                    onAdd={onAdd}
                  />
                  <section className="vela-client-summary" aria-label={t('appearance.totalClients')}>
                    {directoryStats.map(({ title, value, prefix, selected, onSelect }) => (
                      <button key={title} type="button" className="vela-client-metric"
                        aria-pressed={selected} onClick={onSelect}>
                        <span className="vela-client-metric-label">{title}</span>
                        <span className="vela-client-metric-value">{prefix}{value}</span>
                      </button>
                    ))}
                  </section>
                  <div className="vela-list-region">{mobileDirectory}</div>
                </>
              )}
            </main>
          ) : <Layout.Content id="content-layout" ref={listViewport} className="content-area">
            <Spin
              aria-live="off"
              spinning={directoryPending}
              delay={200}
              description={t('loading')}
              size="large"
            >
              {directoryPending ? (
                <div className="loading-spacer" />
              ) : directoryError ? (
                <Result
                  status="error"
                  title={t('somethingWentWrong')}
                  subTitle={directoryError}
                  extra={
                    <Button type="primary" loading={refreshing} onClick={onRefreshClick}>
                      {t('refresh')}
                    </Button>
                  }
                />
              ) : (
                <Row gutter={[16, 12]}>
                  <Col span={24}>
                    <Card size="small" hoverable className="summary-card">
                      <Row gutter={[16, 12]}>
                        {directoryStats.map((stat) => (
                          <Col key={stat.title} xs={12} sm={8} md={4}><SummaryStat {...stat} /></Col>
                        ))}
                      </Row>
                    </Card>
                  </Col>

                  <Col span={24} className="vela-list-region">
                    <Card
                      size="small"
                      hoverable
                      title={
                        !isMobile && (
                          <div className="card-toolbar">
                            {selectedRowKeys.length === 0 ? (
                              !isMobile && (
                                <Button
                                  type="primary"
                                  icon={<PlusOutlined aria-hidden />}
                                  onClick={onAdd}
                                  aria-label={t('pages.clients.addClients')}
                                >
                                  {t('pages.clients.addClients')}
                                </Button>
                              )
                            ) : (
                              <Tag
                                color="blue"
                                closable
                                onClose={() => setSelectedRowKeys([])}
                                style={{ marginInlineEnd: 0, padding: '4px 8px', fontSize: 13 }}
                              >
                                {t('pages.clients.selectedCount', {
                                  count: selectedRowKeys.length,
                                })}
                              </Tag>
                            )}
                            <Dropdown
                              trigger={['click']}
                              placement="bottomRight"
                              menu={{
                                items: directoryActions,
                              }}
                            >
                              <Button icon={<MoreOutlined aria-hidden />} aria-label={t('more')}>
                                {!isMobile && t('more')}
                              </Button>
                            </Dropdown>
                            {selectedRowKeys.length > 0 && (
                              <Button
                                danger
                                icon={<DeleteOutlined aria-hidden />}
                                onClick={onBulkDelete}
                                style={{ marginInlineStart: 'auto' }}
                                aria-label={t('delete')}
                              >
                                {!isMobile && t('delete')}
                              </Button>
                            )}
                          </div>
                        )
                      }
                    >
                      <div className="filter-bar">
                        <Input
                          value={searchKey}
                          onChange={(e) => setSearchKey(e.target.value)}
                          placeholder={t('pages.clients.searchPlaceholder')}
                          allowClear
                          prefix={<SearchOutlined aria-hidden />}
                          size={isMobile ? 'small' : 'middle'}
                          style={isMobile ? undefined : { maxWidth: 320 }}
                          aria-label={t('search')}
                        />
                        {!isMobile && (
                          <Badge count={activeCount} size="small" offset={[-4, 4]}>
                            <Button
                              icon={<FilterOutlined aria-hidden />}
                              size={isMobile ? 'small' : 'middle'}
                              onClick={() => setFilterDrawerOpen(true)}
                              type={activeCount > 0 ? 'primary' : 'default'}
                              aria-label={t('filter')}
                            >
                              {!isMobile && t('filter')}
                            </Button>
                          </Badge>
                        )}
                        {!isMobile && (
                          <ClientColumnPicker
                            options={columnOptions}
                            hidden={hiddenColumns}
                            onChange={setHiddenColumns}
                          />
                        )}
                        {!isMobile && sortControl}
                        {activeCount > 0 && (
                          <Button
                            size={isMobile ? 'small' : 'middle'}
                            onClick={() => setFilters(emptyFilters())}
                          >
                            {t('pages.clients.clearAllFilters')}
                          </Button>
                        )}
                        {(activeCount > 0 || debouncedSearch.trim().length > 0) && (
                          <span className="filter-count">
                            {t('pages.clients.showingCount', { shown: filtered, total })}
                          </span>
                        )}
                      </div>

                      {activeCount > 0 && (
                        <div className="filter-chips">
                          {filters.buckets.map((b) => (
                            <Tag
                              key={`b-${b}`}
                              closable
                              onClose={() =>
                                setFilters({
                                  ...filters,
                                  buckets: filters.buckets.filter((x) => x !== b),
                                })
                              }
                            >
                              {bucketChipLabel(b, t)}
                            </Tag>
                          ))}
                          {filters.protocols.map((p) => (
                            <Tag
                              key={`p-${p}`}
                              closable
                              color="blue"
                              onClose={() =>
                                setFilters({
                                  ...filters,
                                  protocols: filters.protocols.filter((x) => x !== p),
                                })
                              }
                            >
                              {p}
                            </Tag>
                          ))}
                          {filters.inboundIds.map((id) => (
                            <Tag
                              key={`i-${id}`}
                              closable
                              color="cyan"
                              onClose={() =>
                                setFilters({
                                  ...filters,
                                  inboundIds: filters.inboundIds.filter((x) => x !== id),
                                })
                              }
                            >
                              {inboundLabel(id)}
                            </Tag>
                          ))}
                          {filters.groups.map((g) => (
                            <Tag
                              key={`g-${g}`}
                              closable
                              color="geekblue"
                              onClose={() =>
                                setFilters({
                                  ...filters,
                                  groups: filters.groups.filter((x) => x !== g),
                                })
                              }
                            >
                              {t('pages.clients.group')}: {g}
                            </Tag>
                          ))}
                          {(filters.expiryFrom || filters.expiryTo) && (
                            <Tag
                              closable
                              color="purple"
                              onClose={() => clearOneFilter('expiryFrom')}
                            >
                              {t('pages.clients.expiryTime')}:{' '}
                              {filters.expiryFrom
                                ? IntlUtil.formatDate(filters.expiryFrom, datepicker)
                                : '…'}
                              {' → '}
                              {filters.expiryTo
                                ? IntlUtil.formatDate(filters.expiryTo, datepicker)
                                : '…'}
                            </Tag>
                          )}
                          {(filters.usageFromGB || filters.usageToGB) && (
                            <Tag
                              closable
                              color="orange"
                              onClose={() => clearOneFilter('usageFromGB')}
                            >
                              {t('pages.clients.traffic')}: {filters.usageFromGB ?? 0}
                              {filters.usageToGB ? `–${filters.usageToGB}` : '+'} GB
                            </Tag>
                          )}
                          {filters.autoRenew && (
                            <Tag closable color="gold" onClose={() => clearOneFilter('autoRenew')}>
                              {t('pages.clients.renew')}:{' '}
                              {filters.autoRenew === 'on' ? t('enabled') : t('disabled')}
                            </Tag>
                          )}
                          {filters.hasTgId && (
                            <Tag closable onClose={() => clearOneFilter('hasTgId')}>
                              {t('pages.clients.telegramId')}:{' '}
                              {filters.hasTgId === 'yes'
                                ? t('pages.clients.has')
                                : t('pages.clients.hasNot')}
                            </Tag>
                          )}
                          {filters.hasComment && (
                            <Tag closable onClose={() => clearOneFilter('hasComment')}>
                              {t('pages.clients.comment')}:{' '}
                              {filters.hasComment === 'yes'
                                ? t('pages.clients.has')
                                : t('pages.clients.hasNot')}
                            </Tag>
                          )}
                        </div>
                      )}

                        <Table<ClientRecord>
                          columns={columns}
                          dataSource={sortedClients}
                          loading={transitioning}
                          rowKey="email"
                          rowSelection={rowSelection}
                          rowClassName={rowClassName}
                          pagination={tablePagination}
                          size="small"
                          scroll={{ x: 'max-content' }}
                          onChange={onTableChange}
                          locale={{
                            emptyText: (
                              <div className="clients-empty">
                                <TeamOutlined
                                  aria-hidden
                                  style={{ fontSize: 32, marginBottom: 8 }}
                                />
                                <div>{t('noData')}</div>
                              </div>
                            ),
                          }}
                        />
                    </Card>
                  </Col>
                </Row>
              )}
            </Spin>
          </Layout.Content>}
        </Layout>

        {!isMobile && taskDialogs}
      </Layout>
      {taskVisible && (
        <main className="vela-client-subpage">
          <ClientTaskScope value>
            <MobilePanelPageHost value={taskHost}>
              <MobilePanelPageContext value>
                {task === 'filter' ? (
                  <LazyMount when fallback={<PanelLoading />}>
                    <FilterDrawer open onOpenChange={closeClientTask} filters={filters} onChange={setFilters}
                      inbounds={inbounds} protocols={protocolOptions} groups={groupOptions} nodes={nodes} />
                  </LazyMount>
                ) : resumingQr ? (
                  <MobilePanelSurface mode="screen" title={t('qrCode')} onClose={closeClientTask}>
                    <PanelLoading />
                  </MobilePanelSurface>
                ) : clientActionTasks.includes(task ?? '') ? actionPage : dialogTasks.has(task ?? '') ? (
                  <LazyMount when fallback={<PanelLoading />}>{taskDialogs}</LazyMount>
                ) : (
                  <MobilePanelSurface mode="screen" title={t('menu.clients')} onClose={closeClientTask}>
                    <p className="vela-client-empty">{t('noData')}</p>
                  </MobilePanelSurface>
                )}
              </MobilePanelPageContext>
              <div className="vela-client-page-host" ref={setTaskHost} />
            </MobilePanelPageHost>
          </ClientTaskScope>
        </main>
      )}
    </ConfigProvider>
  );
}

function bucketChipLabel(b: string, t: (k: string) => string): string {
  switch (b) {
    case 'active':
      return t('subscription.active');
    case 'expiring':
      return t('depletingSoon');
    case 'depleted':
      return t('depleted');
    case 'deactive':
      return t('disabled');
    case 'online':
      return t('online');
    default:
      return b;
  }
}

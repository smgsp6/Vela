import PanelLoading from '@/components/feedback/PanelLoading';
import { lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useMatch, useNavigate } from 'react-router';
import {
  Button,
  Card,
  Col,
  ConfigProvider,
  Layout,
  Modal,
  Result,
  Row,
  Spin,
  Statistic,
  message,
} from 'antd';

import { TrafficInlinePair } from '@/components/utility/TrafficAmount';

import { setMessageInstance } from '@/utils/messageBus';
import {
  PieChartOutlined, BarsOutlined, DownloadOutlined, LinkOutlined,
  ReloadOutlined, UploadOutlined, EditOutlined, InfoCircleOutlined, UserOutlined,
  BlockOutlined, DeleteOutlined, CopyOutlined, UsergroupAddOutlined,
  UsergroupDeleteOutlined, TagsOutlined, ExportOutlined, CheckSquareOutlined,
} from '@ant-design/icons';

import { HttpUtil, SizeFormatter, RandomUtil } from '@/utils';
import { buildClonePayload } from '@/lib/xray/inbound-clone';
import { NODE_ELIGIBLE_PROTOCOLS } from '@/lib/xray/node-protocols';
import {
  genAmneziaWGLinks,
  genInboundLinks,
  genWireguardLinks,
  preferPublicHost,
} from '@/lib/xray/inbound-link';
import { inboundFromDb } from '@/lib/xray/inbound-from-db';
import { Protocols } from '@/schemas/primitives';
import { coerceInboundJsonField, type DBInbound } from '@/models/dbinbound';
import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { useHostsQuery } from '@/api/queries/useHostsQuery';
import { hostLinksClosed, withHostEndpoints } from '@/lib/hosts/host-link';
import AppSidebar from '@/layouts/AppSidebar';
const TextModal = lazy(() => import('@/components/feedback/TextModal'));
import type { TextModalTab } from '@/components/feedback/TextModal';
const PromptModal = lazy(() => import('@/components/feedback/PromptModal'));

import { useInbounds } from './useInbounds';
import ServerScopeHeading from '@/components/ServerScopeHeading';
import { readServerId } from '@/routes/serverScope';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import MobilePanelSurface, { MobilePanelPageContext, MobilePanelPageHost } from '@/components/MobilePanelSurface';
import InboundMobileSummary from './InboundMobileSummary';
import InboundMobileIdentity from './InboundMobileIdentity';
import InboundMobileFailure from './InboundMobileFailure';
import { InboundList } from './list';
import { isInboundMultiUser } from './list/helpers';
import { MobileInboundOperationGroup, MobileInboundOperationRow } from './list/MobileInboundOperationRows';
import type { DBInboundRecord, GeneralAction, InboundNodeFilter, RowAction } from './list/types';
import InboundStatsModal from './list/InboundStatsModal';
import InboundSettingChoices from './form/InboundSettingChoices';
import { LazyMount } from '@/components/utility';
import { INBOUND_EDIT_ROUTE, INBOUND_NEW_ROUTE, INBOUND_TASK_ROUTE } from '@/routes/panelRoutes';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
const loadInboundForm = () => import('./form/InboundFormModal');
const InboundFormModal = lazy(loadInboundForm);
const CloneInboundModal = lazy(() => import('./CloneInboundModal'));
const InboundInfoModal = lazy(() => import('./info/InboundInfoModal'));
const AttachClientsModal = lazy(() => import('./clients/AttachClientsModal'));
const AttachExistingClientsModal = lazy(() => import('./clients/AttachExistingClientsModal'));
const DetachClientsModal = lazy(() => import('./clients/DetachClientsModal'));
const AddClientsToGroupModal = lazy(() => import('./clients/AddClientsToGroupModal'));

import { useInboundConfirmation } from './useInboundConfirmation';
import './InboundEditorDialog.css';
import './InboundMobile.css';

interface ClientMatchTarget {
  id?: string;
  email?: string;
  password?: string;
}

type InboundTask = 'operations' | 'batch' | 'record-actions' | 'record-share' | 'record-users' | 'record-maintenance' | 'node-filter' | 'export-options' | 'info' | 'stats' | 'attach' | 'attach-existing' | 'detach' | 'group' | 'clone' | 'export' | 'import';

interface EditNavigation {
  fromList?: boolean;
  serverScope?: number;
  fromSettings?: boolean;
  fromDetail?: boolean;
  fromRecord?: 'list' | 'direct';
}

function inboundFormSearch(serverScope?: number, field?: string) {
  const params = new URLSearchParams();
  if (serverScope !== undefined) params.set('server', String(serverScope));
  if (field) params.set('field', field);
  return params.toString();
}

function InboundSubpage({ task, children }: { task?: string; children: ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const Page = task ? 'main' : 'div';
  return (
    <Page className="vela-inbound-subpage" data-task={task || undefined}>
      <MobilePanelPageHost value={host}>{children}</MobilePanelPageHost>
      <div className="vela-inbound-page-host" ref={setHost} />
    </Page>
  );
}

export default function InboundsPage() {
  const { t } = useTranslation();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { isMobile } = useMediaQuery();
  const inboundTheme = useMemo(() => {
    if (!isMobile) return antdThemeConfig;
    const colors = getComputedStyle(document.documentElement);
    const primary = colors.getPropertyValue('--vela-switch-on').trim();
    const ink = colors.getPropertyValue('--vela-switch-on-knob').trim();
    if (!primary || !ink) return antdThemeConfig;
    return {
      ...antdThemeConfig,
      cssVar: { key: 'vela-inbounds' },
      token: {
        ...antdThemeConfig.token,
        colorPrimary: primary,
        colorPrimaryHover: primary,
        colorPrimaryActive: primary,
        colorTextLightSolid: ink,
      },
    };
  }, [antdThemeConfig, isMobile]);
  const editMatch = useMatch(INBOUND_EDIT_ROUTE);
  const newMatch = useMatch(INBOUND_NEW_ROUTE);
  const taskMatch = useMatch(INBOUND_TASK_ROUTE);
  const formMatch = editMatch ?? newMatch;
  const navigate = useNavigate();
  const { key: entryKey, state: navigationState, search } = useLocation();
  const formPage = isMobile && formMatch !== null;
  const taskPage = isMobile && taskMatch !== null;
  const taskName = taskMatch?.params.task;
  const batchPage = taskPage && taskName === 'batch';
  const routedPage = formPage || taskPage;
  const subpageOpen = routedPage && !batchPage;
  const showingRowActions = taskPage && (taskName === 'record-actions' || taskName === 'record-maintenance');
  const recordTask = taskPage && taskName?.startsWith('record-');
  const rowActionsId = recordTask ? Number(new URLSearchParams(search).get('id')) : null;
  const creating = formPage && newMatch !== null;
  const editId = formPage && editMatch ? Number(editMatch.params.inboundId) : null;
  const editSection = formPage ? formMatch?.params.section ?? '' : '';
  const editDetail = ['basic', 'protocol', 'stream', 'security'].includes(editSection)
    ? new URLSearchParams(search).get('field') ?? ''
    : '';
  const editBase = creating ? '/inbounds/new' : `/inbounds/${editId}/edit`;
  const editHistory = navigationState as EditNavigation | null;
  const serverScope = readServerId(new URLSearchParams(search).get('server')) ?? editHistory?.serverScope;
  const scoped = serverScope !== undefined;
  const listViewport = useRef<HTMLElement>(null);
  const listOffset = useRef<number | null>(null);
  const subpageEntry = useRef<string | null>(null);
  const actionGeneration = useRef(0);

  useLayoutEffect(() => {
    subpageEntry.current = routedPage ? entryKey : null;
    return () => {
      subpageEntry.current = null;
      actionGeneration.current += 1;
    };
  }, [entryKey, routedPage]);

  useLayoutEffect(() => {
    if (!subpageOpen && listViewport.current && listOffset.current !== null) {
      listViewport.current.scrollTop = listOffset.current;
      if (!batchPage) listOffset.current = null;
    }
  }, [batchPage, subpageOpen]);

  const {
    fetched,
    fetchError,
    dbInbounds: allInbounds,
    clientCount,
    onlineClients,
    lastOnlineMap,
    inboundSpeed,
    totals: allTotals,
    expireDiff,
    trafficDiff,
    pageSize,
    subSettings,
    tgBotEnable,
    ipLimitEnable,
    refresh,
    hydrateInbound,
    applyTrafficEvent,
    applyClientStatsEvent,
  } = useInbounds();
  const dbInbounds = useMemo(() => scoped
    ? allInbounds.filter((inbound) => (inbound.nodeId ?? 0) === serverScope)
    : allInbounds, [allInbounds, scoped, serverScope]);
  const totals = useMemo(() => scoped
    ? dbInbounds.reduce(({ up, down }, inbound) => ({
      up: up + (inbound.up || 0), down: down + (inbound.down || 0),
    }), { up: 0, down: 0 })
    : allTotals, [allTotals, dbInbounds, scoped]);
  const rowActionsRecord = rowActionsId ? dbInbounds.find(({ id }) => id === rowActionsId) : undefined;
  const pendingEnableIds = useRef(new Set<number>());
  const [enablePending, setEnablePending] = useState(() => new Map<number, boolean>());
  const onSwitchEnable = useCallback(async (record: DBInboundRecord, next: boolean) => {
    const { id } = record;
    if (pendingEnableIds.current.has(id)) return;
    pendingEnableIds.current.add(id);
    setEnablePending((pending) => new Map(pending).set(id, next));
    try {
      const formData = new FormData();
      formData.append('enable', String(next));
      const reply = await HttpUtil.post(`/panel/api/inbounds/setEnable/${id}`, formData);
      if (reply?.success) record.enable = next;
    } catch {
      // Keep the last confirmed state if the request failed.
    } finally {
      pendingEnableIds.current.delete(id);
      setEnablePending((pending) => {
        const remaining = new Map(pending);
        remaining.delete(id);
        return remaining;
      });
    }
  }, []);

  const [modal, modalContextHolder] = Modal.useModal();
  const [messageApi, messageContextHolder] = message.useMessage();
  const hasInbounds = dbInbounds.length > 0;
  const [importFailure, setImportFailure] = useState<string | null>(null);
  const { confirm: confirmInbound, dialog: confirmationDialog } = useInboundConfirmation(isMobile, modal, messageApi);

  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const { nodes: nodesList, fetched: nodesFetched } = useNodesQuery();
  // MTProto share links are generated from this list, so an empty one must mean
  // "no hosts" and not "not loaded yet" — the gate below waits for it.
  const {
    hosts,
    fetched: hostsFetched,
    fetchError: hostsFetchError,
    refetch: refetchHosts,
  } = useHostsQuery();
  // A background refetch that fails while rows are still cached is not fatal.
  const hostsError = hosts.length > 0 ? '' : hostsFetchError;
  const nodesById = useMemo(() => {
    const map = new Map<number, ReturnType<typeof useNodesQuery>['nodes'][number]>();
    for (const n of nodesList || []) map.set(n.id, n);
    return map;
  }, [nodesList]);
  const scopedNode = serverScope === undefined ? undefined : nodesById.get(serverScope);
  const canAddHere = !scoped || serverScope === 0 || Boolean(scopedNode?.enable && !scopedNode.transitive);

  const hasActiveNode = useMemo(
    () => (nodesList || []).some((n) => n.enable && n.status === 'online'),
    [nodesList],
  );
  const hasNodeAttachedInbound = useMemo(
    () => (dbInbounds || []).some((ib) => ib?.nodeId != null),
    [dbInbounds],
  );
  const showNodeInfo = hasNodeAttachedInbound || hasActiveNode;
  // Zero represents this panel. The selection is kept while moving between list pages.
  const [nodeFilter, setNodeFilter] = useState<InboundNodeFilter>('all');
  const nodeFilterLabel = t('pages.clients.filters.nodes');
  const nodeFilterOptions = nodesById.size || hasNodeAttachedInbound ? [
    { value: 'all' as const, label: isMobile ? t('all') : nodeFilterLabel },
    { value: 0, label: t('pages.clients.filters.localPanel') },
    ...Array.from(nodesById.values(), ({ id, name }) => ({ value: id, label: name || `#${id}` })),
  ] : [];

  // Ports already bound per clone target (0 = local panel, matching the
  // clients page node-filter sentinel), for the clone dialog's client-side
  // conflict pre-check.
  const clonePortsInUse = useMemo(() => {
    const map = new Map<number, Set<number>>();
    for (const ib of dbInbounds || []) {
      const key = ib.nodeId ?? 0;
      const ports = map.get(key) ?? new Set<number>();
      ports.add(ib.port);
      map.set(key, ports);
    }
    return map;
  }, [dbInbounds]);

  useWebSocket({
    traffic: applyTrafficEvent,
    client_stats: applyClientStatsEvent,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'add' | 'edit'>('add');
  const [formDbInbound, setFormDbInbound] = useState<DBInbound | null>(null);
  const [unavailableEditId, setUnavailableEditId] = useState<number | null>(null);
  const [editNotice, setEditNotice] = useState('');

  useEffect(() => {
    if ((formMatch || taskMatch) && !isMobile) void navigate('/inbounds', { replace: true });
  }, [formMatch, taskMatch, isMobile, navigate]);

  useEffect(() => {
    if (!editId || !Number.isSafeInteger(editId) || editId < 1 || formDbInbound?.id === editId) return;
    let cancelled = false;
    setUnavailableEditId(null);
    void hydrateInbound(editId).then((inbound) => {
      if (cancelled) return;
      if (inbound) setFormDbInbound(inbound);
      else setUnavailableEditId(editId);
    });
    return () => { cancelled = true; };
  }, [editId, formDbInbound?.id, hydrateInbound]);

  function closeFormPage() {
    if (subpageEntry.current !== entryKey) return;
    subpageEntry.current = null;
    if (editHistory?.fromList) {
      void navigate(editHistory.fromSettings ? -2 : -1);
    } else {
      void navigate({ pathname: '/inbounds', search: inboundFormSearch(serverScope) }, { replace: true });
    }
  }

  function goToEditSection(section: string, detail?: string) {
    if (!section) {
      if (editHistory?.fromSettings) void navigate(-1);
      else void navigate({ pathname: editBase, search: inboundFormSearch(serverScope) },
        { replace: true, state: { fromList: editHistory?.fromList, serverScope } });
      return;
    }
    if (section === editSection && detail) {
      goToEditDetail(detail);
      return;
    }
    void navigate({
      pathname: `${editBase}/${section}`,
      search: inboundFormSearch(serverScope, detail),
    }, {
      replace: Boolean(editSection),
      state: {
        fromList: editHistory?.fromList,
        serverScope,
        fromSettings: !editSection || editHistory?.fromSettings,
      } satisfies EditNavigation,
    });
  }

  function goToEditDetail(detail: string) {
    if (!detail && editHistory?.fromDetail) {
      void navigate(-1);
      return;
    }
    void navigate({
      pathname: `${editBase}/${editSection}`,
      search: inboundFormSearch(serverScope, detail),
    }, {
      replace: Boolean(editDetail),
      state: {
        ...editHistory,
        fromDetail: detail ? !editDetail || editHistory?.fromDetail : false,
      } satisfies EditNavigation,
    });
  }

  const openTaskPage = useCallback((task: InboundTask, inboundId?: number) => {
    if (!isMobile) return;
    if (!taskPage) listOffset.current = listViewport.current?.scrollTop ?? null;
    const search = new URLSearchParams(inboundFormSearch(serverScope));
    if (inboundId !== undefined) search.set('id', String(inboundId));
    void navigate({
      pathname: `/inbounds/actions/${task}`,
      search: search.toString(),
    }, {
      state: {
        fromList: true,
        serverScope,
        fromRecord: showingRowActions ? (editHistory?.fromList ? 'list' : 'direct') : undefined,
      } satisfies EditNavigation,
    });
  }, [editHistory?.fromList, isMobile, navigate, serverScope, showingRowActions, taskPage]);

  const closeTaskPage = useCallback(() => {
    if (!taskPage || subpageEntry.current !== entryKey) return;
    subpageEntry.current = null;
    if (editHistory?.fromList) void navigate(-1);
    else void navigate({
      pathname: batchPage ? '/inbounds/actions/operations' : '/inbounds',
      search: inboundFormSearch(serverScope),
    }, { replace: true });
  }, [batchPage, editHistory?.fromList, entryKey, navigate, serverScope, taskPage]);

  useEffect(() => {
    if (batchPage && fetched && !fetchError && !hasInbounds) closeTaskPage();
  }, [batchPage, closeTaskPage, fetched, fetchError, hasInbounds]);

  const [statsRecord, setStatsRecord] = useState<DBInboundRecord | null>(null);
  const openStats = useCallback((record: DBInboundRecord) => {
    setStatsRecord(record);
    openTaskPage('stats');
  }, [openTaskPage]);

  const [infoOpen, setInfoOpen] = useState(false);
  const [infoDbInbound, setInfoDbInbound] = useState<DBInbound | null>(null);
  const [infoClientIndex, setInfoClientIndex] = useState(0);

  const [attachOpen, setAttachOpen] = useState(false);
  const [attachSource, setAttachSource] = useState<DBInbound | null>(null);
  const [attachExistingOpen, setAttachExistingOpen] = useState(false);
  const [attachExistingTarget, setAttachExistingTarget] = useState<DBInbound | null>(null);
  const [detachOpen, setDetachOpen] = useState(false);
  const [detachSource, setDetachSource] = useState<DBInbound | null>(null);

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupSource, setGroupSource] = useState<DBInbound | null>(null);

  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloneSource, setCloneSource] = useState<DBInbound | null>(null);

  const [textOpen, setTextOpen] = useState(false);
  const [textTitle, setTextTitle] = useState('');
  const [textContent, setTextContent] = useState('');
  const [textFileName, setTextFileName] = useState('');
  const [textJson, setTextJson] = useState(false);
  const [textTabs, setTextTabs] = useState<TextModalTab[] | undefined>(undefined);

  const [promptOpen, setPromptOpen] = useState(false);
  const [promptTitle, setPromptTitle] = useState('');
  const [promptOkText, setPromptOkText] = useState('OK');
  const [promptType, setPromptType] = useState<'textarea' | 'input'>('textarea');
  const [promptInitial, setPromptInitial] = useState('');
  const [promptJson, setPromptJson] = useState(false);
  const [promptLoading, setPromptLoading] = useState(false);
  const [promptHandler, setPromptHandler] = useState<
    ((value: string) => Promise<boolean | void> | boolean | void) | null
  >(null);

  // Task payloads stay in memory. The row actions URL only identifies the list record.
  useEffect(() => {
    if (!isMobile || taskPage) return;
    setStatsRecord(null);
    setInfoOpen(false);
    setAttachOpen(false);
    setAttachExistingOpen(false);
    setDetachOpen(false);
    setGroupOpen(false);
    setCloneOpen(false);
    setTextOpen(false);
    setTextContent('');
    setTextTabs(undefined);
    setPromptOpen(false);
  }, [isMobile, taskPage]);

  const hostOverrideFor = useCallback(
    (dbInbound: DBInbound | null) => {
      if (!dbInbound || dbInbound.nodeId == null) return '';
      return nodesById.get(dbInbound.nodeId)?.address || '';
    },
    [nodesById],
  );

  const infoNodeAddress = useMemo(
    () => hostOverrideFor(infoDbInbound),
    [infoDbInbound, hostOverrideFor],
  );

  const openText = useCallback(
    (opts: {
      title: string;
      content: string;
      fileName?: string;
      json?: boolean;
      tabs?: TextModalTab[];
    }) => {
      setTextTitle(opts.title);
      setTextContent(opts.content);
      setTextFileName(opts.fileName || '');
      setTextJson(opts.json || false);
      setTextTabs(opts.tabs);
      setTextOpen(true);
      openTaskPage('export');
    },
    [openTaskPage],
  );

  const openPrompt = useCallback(
    (opts: {
      title: string;
      okText?: string;
      type?: 'textarea' | 'input';
      value?: string;
      json?: boolean;
      confirm: (value: string) => Promise<boolean | void> | boolean | void;
    }) => {
      setPromptTitle(opts.title);
      setPromptOkText(opts.okText || t('confirm'));
      setPromptType(opts.type || 'textarea');
      setPromptInitial(opts.value || '');
      setPromptJson(opts.json || false);
      setPromptHandler(() => opts.confirm);
      setPromptOpen(true);
      openTaskPage('import');
    },
    [openTaskPage, t],
  );

  const onPromptConfirm = useCallback(
    async (value: string) => {
      if (!promptHandler || promptLoading) return;
      setPromptLoading(true);
      try {
        const ok = await promptHandler(value);
        if (ok !== false) {
          if (taskPage) closeTaskPage();
          else setPromptOpen(false);
        }
      } finally {
        setPromptLoading(false);
      }
    },
    [closeTaskPage, promptHandler, promptLoading, taskPage],
  );

  const projectChildThroughMaster = useCallback(
    (child: DBInbound, master: DBInbound): DBInbound => {
      const projected = JSON.parse(JSON.stringify(child)) as DBInbound;
      projected.listen = master.listen;
      projected.port = master.port;
      const masterStream = coerceInboundJsonField(master.streamSettings) as Record<string, unknown>;
      const childStream = {
        ...(coerceInboundJsonField(child.streamSettings) as Record<string, unknown>),
      };
      childStream.security = masterStream.security;
      childStream.tlsSettings = masterStream.tlsSettings;
      childStream.realitySettings = masterStream.realitySettings;
      childStream.externalProxy = masterStream.externalProxy;
      projected.streamSettings = JSON.stringify(childStream);
      const Ctor = child.constructor as new (data: DBInbound) => DBInbound;
      return new Ctor(projected);
    },
    [],
  );

  const checkFallback = useCallback(
    (dbInbound: DBInbound): DBInbound => {
      const parent = dbInbound?.fallbackParent;
      if (parent?.masterId) {
        const master = dbInbounds.find((ib) => ib.id === parent.masterId);
        if (master) return projectChildThroughMaster(dbInbound, master);
      }
      if (!dbInbound?.listen?.startsWith?.('@')) return dbInbound;
      for (const candidate of dbInbounds) {
        if (candidate.id === dbInbound.id) continue;
        if ((candidate.nodeId ?? 0) !== (dbInbound.nodeId ?? 0)) continue;
        if (!['trojan', 'vless'].includes(candidate.protocol)) continue;
        const candStream = coerceInboundJsonField(candidate.streamSettings) as { network?: string };
        if (candStream.network !== 'tcp') continue;
        const candSettings = coerceInboundJsonField(candidate.settings) as {
          fallbacks?: { dest?: string }[];
        };
        const fallbacks = candSettings.fallbacks || [];
        if (!fallbacks.find((f) => f.dest === dbInbound.listen)) continue;
        return projectChildThroughMaster(dbInbound, candidate);
      }
      return dbInbound;
    },
    [dbInbounds, projectChildThroughMaster],
  );

  const findClientIndex = useCallback((dbInbound: DBInbound, client: ClientMatchTarget | null) => {
    if (!client) return 0;
    const settings = coerceInboundJsonField(dbInbound.settings) as {
      clients?: ClientMatchTarget[];
    };
    const clients = settings.clients || [];
    const idx = clients.findIndex((c) => {
      if (!c) return false;
      switch (dbInbound.protocol) {
        case 'trojan':
        case 'shadowsocks':
        case 'masque':
          return c.password === client.password && c.email === client.email;
        default:
          return c.id === client.id && c.email === client.email;
      }
    });
    return idx >= 0 ? idx : 0;
  }, []);

  const exportInboundLinks = useCallback(
    (dbInbound: DBInbound) => {
      const projected = checkFallback(dbInbound);
      const hostOverride = hostOverrideFor(dbInbound);
      const fallbackHostname = preferPublicHost(window.location.hostname, subSettings.publicHost);
      const baseInbound = inboundFromDb(projected);
      if (hostLinksClosed(baseInbound, dbInbound.id, hosts)) {
        openText({
          title: t('pages.inbounds.exportLinksTitle'),
          content: '',
          fileName: projected.remark || 'inbound',
        });
        return;
      }
      const genInput = {
        inbound: withHostEndpoints(
          baseInbound,
          dbInbound.id,
          hosts,
          hostOverride,
          fallbackHostname,
        ),
        remark: projected.remark,
        hostOverride,
        fallbackHostname,
      };
      const content = genInboundLinks(genInput);
      const tabs: TextModalTab[] | undefined = projected.isWireguard
        ? [
            { key: 'config', label: t('pages.clients.config'), content },
            {
              key: 'links',
              label: t('pages.clients.tabLinks'),
              content: genWireguardLinks(genInput),
            },
          ]
        : projected.protocol === Protocols.AMNEZIAWG
          ? [
              { key: 'config', label: t('pages.clients.config'), content },
              {
                key: 'links',
                label: t('pages.clients.tabLinks'),
                content: genAmneziaWGLinks(genInput),
              },
            ]
          : undefined;
      openText({
        title: t('pages.inbounds.exportLinksTitle'),
        content,
        fileName: projected.remark || 'inbound',
        tabs,
      });
    },
    [checkFallback, hostOverrideFor, hosts, subSettings.publicHost, openText, t],
  );

  const exportInboundClipboard = useCallback(
    (dbInbound: DBInbound) => {
      openText({
        title: t('pages.inbounds.inboundJsonTitle'),
        content: JSON.stringify(dbInbound, null, 2),
        json: true,
      });
    },
    [openText, t],
  );

  const exportInboundSubs = useCallback(
    (dbInbound: DBInbound) => {
      const settings = coerceInboundJsonField(dbInbound.settings) as {
        clients?: { subId?: string }[];
      };
      const clients = settings.clients || [];
      const subLinks: string[] = [];
      for (const c of clients) {
        if (c.subId && subSettings.subURI) {
          subLinks.push(subSettings.subURI + c.subId);
        }
      }
      openText({
        title: t('pages.inbounds.exportSubsTitle'),
        content: [...new Set(subLinks)].join('\n'),
        fileName: `${dbInbound.remark || 'inbound'}-Subs`,
      });
    },
    [subSettings, openText, t],
  );

  const exportAllLinks = useCallback(async () => {
    const action = ++actionGeneration.current;
    const msg = await HttpUtil.get('/panel/api/inbounds/allLinks',
      serverScope === undefined ? undefined : { server: serverScope });
    if (isMobile && action !== actionGeneration.current) return;
    if (!msg?.success) return;
    const links = Array.isArray(msg.obj) ? (msg.obj as string[]) : [];
    openText({
      title: t('pages.inbounds.exportAllLinksTitle'),
      content: links.join('\r\n'),
      fileName: t('pages.inbounds.exportAllLinksFileName'),
    });
  }, [isMobile, openText, serverScope, t]);

  const exportAllSubs = useCallback(async () => {
    const action = ++actionGeneration.current;
    const hydrated = await Promise.all(
      dbInbounds.map((ib) => hydrateInbound(ib.id).then((r) => r ?? ib)),
    );
    if (isMobile && action !== actionGeneration.current) return;
    const out: string[] = [];
    for (const ib of hydrated) {
      const settings = coerceInboundJsonField(ib.settings) as { clients?: { subId?: string }[] };
      const clients = settings.clients || [];
      for (const c of clients) {
        if (c.subId && subSettings.subURI) {
          out.push(subSettings.subURI + c.subId);
        }
      }
    }
    openText({
      title: t('pages.inbounds.exportAllSubsTitle'),
      content: [...new Set(out)].join('\r\n'),
      fileName: t('pages.inbounds.exportAllSubsFileName'),
    });
  }, [dbInbounds, hydrateInbound, isMobile, subSettings, openText, t]);

  const importInbound = useCallback(() => {
    openPrompt({
      title: t('pages.inbounds.importInbound'),
      okText: t('pages.inbounds.import'),
      type: 'textarea',
      value: '',
      json: true,
      confirm: async (value) => {
        const msg = await HttpUtil.post('/panel/api/inbounds/import', { data: value }, { silent: isMobile });
        if (msg?.success) {
          await refresh();
          return true;
        }
        if (isMobile) setImportFailure(msg?.msg || t('somethingWentWrong'));
        return false;
      },
    });
  }, [isMobile, openPrompt, refresh, t]);

  const onAddInbound = useCallback(() => {
    if (!canAddHere) return;
    setFormDbInbound(null);
    if (isMobile) {
      setEditNotice('');
      listOffset.current = listViewport.current?.scrollTop ?? null;
      void navigate({ pathname: '/inbounds/new', search: inboundFormSearch(serverScope) },
        { state: { fromList: true, serverScope } satisfies EditNavigation });
    } else {
      setFormMode('add');
      setFormOpen(true);
    }
  }, [canAddHere, isMobile, navigate, serverScope]);

  const openEdit = useCallback((dbInbound: DBInbound) => {
    setFormDbInbound(dbInbound);
    if (isMobile) {
      setEditNotice('');
      if (!showingRowActions) listOffset.current = listViewport.current?.scrollTop ?? null;
      void navigate(`/inbounds/${dbInbound.id}/edit`, {
        state: { fromList: true, serverScope } satisfies EditNavigation,
      });
    } else {
      setFormMode('edit');
      setFormOpen(true);
    }
  }, [isMobile, navigate, serverScope, showingRowActions]);

  const confirmDelete = useCallback(
    (dbInbound: DBInbound) => {
      confirmInbound({
        title: t('pages.inbounds.deleteConfirmTitle', { remark: dbInbound.remark }),
        content: t('pages.inbounds.deleteConfirmContent'),
        okText: t('delete'),
        okType: 'danger',
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await HttpUtil.post(`/panel/api/inbounds/del/${dbInbound.id}`);
          if (msg?.success) {
            await refresh();
            if (taskPage) {
              if (taskName === 'record-maintenance' && editHistory?.fromRecord) {
                if (editHistory.fromRecord === 'list') void navigate(-2);
                else void navigate('/inbounds', { replace: true });
              } else closeTaskPage();
            }
          }
        },
      });
    },
    [closeTaskPage, confirmInbound, editHistory?.fromRecord, navigate, refresh, t, taskName, taskPage],
  );

  const confirmBulkDelete = useCallback(
    (ids: number[]) =>
      new Promise<boolean>((resolve) => {
        if (ids.length === 0) {
          resolve(false);
          return;
        }
        confirmInbound({
          title: t('pages.inbounds.bulkDeleteConfirmTitle', { count: ids.length }),
          content: t('pages.inbounds.bulkDeleteConfirmContent'),
          okText: t('delete'),
          okType: 'danger',
          cancelText: t('cancel'),
          onOk: async () => {
            const msg = await HttpUtil.post(
              '/panel/api/inbounds/bulkDel',
              { ids },
              { headers: { 'Content-Type': 'application/json' } },
            );
            const obj = (msg?.obj ?? {}) as {
              deleted?: number;
              skipped?: { id: number; reason: string }[];
            };
            const ok = obj.deleted ?? 0;
            const skipped = obj.skipped ?? [];
            if (msg?.success && skipped.length === 0) {
              messageApi.success(t('pages.inbounds.toasts.bulkDeleted', { count: ok }));
            } else {
              const firstError = skipped[0]?.reason ?? msg?.msg ?? '';
              const base = t('pages.inbounds.toasts.bulkDeletedMixed', {
                ok,
                failed: skipped.length,
              });
              messageApi.warning(firstError ? `${base} — ${firstError}` : base);
            }
            await refresh();
            resolve(true);
          },
          onCancel: () => resolve(false),
        });
      }),
    [confirmInbound, refresh, t, messageApi],
  );

  const confirmResetTraffic = useCallback(
    (dbInbound: DBInboundRecord) => {
      confirmInbound({
        title: t('pages.inbounds.resetConfirmTitle', { remark: dbInbound.remark }),
        content: t('pages.inbounds.resetConfirmContent'),
        okText: t('reset'),
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await HttpUtil.post(`/panel/api/inbounds/${dbInbound.id}/resetTraffic`);
          if (msg?.success) await refresh();
        },
      });
    },
    [confirmInbound, refresh, t],
  );

  const confirmDelAllClients = useCallback(
    (dbInbound: DBInbound) => {
      const count = clientCount[dbInbound.id]?.clients || 0;
      confirmInbound({
        title: t('pages.inbounds.delAllClientsConfirmTitle', { remark: dbInbound.remark, count }),
        content: t('pages.inbounds.delAllClientsConfirmContent'),
        okText: t('delete'),
        okType: 'danger',
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await HttpUtil.post(`/panel/api/inbounds/${dbInbound.id}/delAllClients`);
          if (msg?.success) await refresh();
        },
      });
    },
    [confirmInbound, refresh, t, clientCount],
  );

  const confirmClone = useCallback(
    (dbInbound: DBInbound) => {
      // Node-eligible protocol with at least one deployable node → open the
      // target picker; anything else keeps the original one-click local clone.
      if (
        NODE_ELIGIBLE_PROTOCOLS[dbInbound.protocol] &&
        (nodesList || []).some((n) => n.enable && n.status === 'online')
      ) {
        setCloneSource(dbInbound);
        setCloneOpen(true);
        openTaskPage('clone');
        return;
      }
      confirmInbound({
        title: t('pages.inbounds.cloneConfirmTitle', { remark: dbInbound.remark }),
        content: t('pages.inbounds.cloneConfirmContent'),
        okText: t('pages.inbounds.clone'),
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await HttpUtil.post(
            '/panel/api/inbounds/add',
            buildClonePayload(dbInbound, RandomUtil.randomInteger(10000, 60000), null),
          );
          if (msg?.success) await refresh();
        },
      });
    },
    [confirmInbound, nodesList, openTaskPage, refresh, t],
  );

  const onGeneralAction = useCallback(
    (key: GeneralAction) => {
      if (scoped && (key === 'import' || key === 'resetInbounds')) return;
      switch (key) {
        case 'import':
          importInbound();
          break;
        case 'export':
          exportAllLinks();
          break;
        case 'subs':
          exportAllSubs();
          break;
        case 'resetInbounds':
          confirmInbound({
            title: t('pages.inbounds.resetAllTrafficTitle'),
            content: t('pages.inbounds.resetAllTrafficContent'),
            okText: t('reset'),
            cancelText: t('cancel'),
            onOk: async () => {
              const msg = await HttpUtil.post('/panel/api/inbounds/resetAllTraffics');
              if (msg?.success) await refresh();
            },
          });
          break;
        default:
          messageApi.info(`General action "${key}" — coming in a later 5f subphase`);
      }
    },
    [scoped, confirmInbound, importInbound, exportAllLinks, exportAllSubs, refresh, messageApi, t],
  );

  const onRowAction = useCallback(
    async ({ key, dbInbound }: { key: RowAction; dbInbound: DBInbound }) => {
      const action = ++actionGeneration.current;
      // Actions that touch per-client secrets (uuid, password, flow, ...) need
      // the full payload that the slim list view does not ship. Hydrate first
      // and then operate on the rehydrated record.
      const hydratingKeys: RowAction[] = [
        'edit',
        'showInfo',
        'export',
        'subs',
        'clipboard',
        'clone',
        'attachClients',
        'detachClients',
        'addToGroup',
      ];
      let target = dbInbound;
      if (hydratingKeys.includes(key)) {
        const hydrated = await hydrateInbound(dbInbound.id);
        if (!hydrated || (isMobile && action !== actionGeneration.current)) return;
        target = hydrated;
      }
      switch (key) {
        case 'edit':
          openEdit(target);
          break;
        case 'showInfo':
          setInfoDbInbound(checkFallback(target));
          setInfoClientIndex(findClientIndex(target, null));
          setInfoOpen(true);
          openTaskPage('info');
          break;
        case 'export':
          exportInboundLinks(target);
          break;
        case 'subs':
          exportInboundSubs(target);
          break;
        case 'clipboard':
          exportInboundClipboard(target);
          break;
        case 'delete':
          confirmDelete(target);
          break;
        case 'resetTraffic':
          confirmResetTraffic(target);
          break;
        case 'delAllClients':
          confirmDelAllClients(target);
          break;
        case 'attachClients':
          setAttachSource(target);
          setAttachOpen(true);
          openTaskPage('attach');
          break;
        case 'attachExisting':
          setAttachExistingTarget(target);
          setAttachExistingOpen(true);
          openTaskPage('attach-existing');
          break;
        case 'detachClients':
          setDetachSource(target);
          setDetachOpen(true);
          openTaskPage('detach');
          break;
        case 'addToGroup':
          setGroupSource(target);
          setGroupOpen(true);
          openTaskPage('group');
          break;
        case 'clone':
          confirmClone(target);
          break;
        default:
          messageApi.info(`Action "${key}" — coming in a later 5f subphase`);
      }
    },
    [
      hydrateInbound,
      isMobile,
      openEdit,
      openTaskPage,
      checkFallback,
      findClientIndex,
      exportInboundLinks,
      exportInboundSubs,
      exportInboundClipboard,
      confirmDelete,
      confirmResetTraffic,
      confirmDelAllClients,
      confirmClone,
      messageApi,
    ],
  );

  const choosingOperation = taskName === 'operations' || taskName === 'export-options';
  const hasRoutedTask =
    choosingOperation ||
    recordTask ||
    taskName === 'node-filter' ||
    (taskName === 'info' && infoOpen) ||
    (taskName === 'stats' && statsRecord !== null) ||
    (taskName === 'attach' && attachOpen) ||
    (taskName === 'attach-existing' && attachExistingOpen) ||
    (taskName === 'detach' && detachOpen) ||
    (taskName === 'group' && groupOpen) ||
    (taskName === 'clone' && cloneOpen) ||
    (taskName === 'export' && textOpen) ||
    (taskName === 'import' && promptOpen);
  const taskIsOpen = (name: InboundTask, open: boolean) => open && (!isMobile || name === taskName);
  const mobileText = (key: string, defaultValue: string) => t(`pages.inbounds.mobile.${key}`, { defaultValue });
  const recordName = rowActionsRecord?.remark || String(rowActionsId ?? '');
  const isMultiUser = Boolean(rowActionsRecord && isInboundMultiUser(rowActionsRecord));
  const hasClients = Boolean(rowActionsRecord && clientCount[rowActionsRecord.id]?.clients);
  const runRecordAction = (key: RowAction) => {
    if (rowActionsRecord) void onRowAction({ key, dbInbound: rowActionsRecord });
  };
  const recordTitle = {
    'record-actions': recordName,
    'record-share': mobileText('share', 'Share and export'),
    'record-users': mobileText('users', 'Inbound users'),
    'record-maintenance': recordName,
  }[taskName as 'record-actions' | 'record-share' | 'record-users' | 'record-maintenance'];
  const recordHeading = showingRowActions && rowActionsRecord
    ? <InboundMobileIdentity name={recordName} protocol={rowActionsRecord.protocol} port={rowActionsRecord.port} />
    : recordTitle;

  const taskContent = (
    <>
      {choosingOperation && (
        <MobilePanelSurface mode="screen" className="vela-inbound-operations"
          title={t('pages.inbounds.inboundActions')} onClose={closeTaskPage} telegramBack={false} scrollKey={entryKey}>
          <div className="vela-inbound-operation-directory">
            {taskName !== 'export-options' && (
              <MobileInboundOperationGroup>
                {hasInbounds && (
                  <MobileInboundOperationRow label={mobileText('batchManage', 'Manage multiple inbounds')}
                    icon={<CheckSquareOutlined />} onClick={() => openTaskPage('batch')} />
                )}
                {!scoped && <MobileInboundOperationRow label={t('pages.inbounds.importInbound')}
                  icon={<UploadOutlined />} onClick={() => onGeneralAction('import')} />}
              </MobileInboundOperationGroup>
            )}
            {(hasInbounds || taskName === 'export-options') && (
              <MobileInboundOperationGroup title={scoped
                ? mobileText('exportServer', 'Export this server’s inbounds')
                : mobileText('exportAll', 'Export from all inbounds')}>
                <MobileInboundOperationRow label={mobileText('connectionLinks', 'Connection links')}
                  icon={<LinkOutlined />} onClick={() => onGeneralAction('export')} />
                {subSettings.enable && (
                  <MobileInboundOperationRow label={mobileText('subscriptionLinks', 'Subscription links')}
                    icon={<DownloadOutlined />} onClick={() => onGeneralAction('subs')} />
                )}
              </MobileInboundOperationGroup>
            )}
            {!scoped && hasInbounds && taskName !== 'export-options' && (
              <MobileInboundOperationGroup title={mobileText('trafficManagement', 'Traffic management')}>
                <MobileInboundOperationRow label={t('pages.inbounds.resetAllTraffic')}
                  icon={<ReloadOutlined />} onClick={() => onGeneralAction('resetInbounds')} opensPage={false} />
              </MobileInboundOperationGroup>
            )}
          </div>
        </MobilePanelSurface>
      )}
      {recordTask && (
        <MobilePanelSurface mode="screen" className={`vela-inbound-operations${showingRowActions ? ' vela-inbound-row-actions' : ''}`}
          title={fetched && rowActionsRecord ? recordHeading : t('pages.inbounds.inboundInfo')}
          onClose={closeTaskPage} telegramBack={false} scrollKey={entryKey}>
          {!fetched ? <PanelLoading /> : rowActionsRecord ? (
            <div className="vela-inbound-operation-directory">
              {!showingRowActions && (
                <p className="vela-inbound-record-scope">
                  <strong>{recordName}</strong>
                  <span>{rowActionsRecord.protocol.toUpperCase()} · {rowActionsRecord.port}</span>
                </p>
              )}
              {showingRowActions && (
                <>
                  <MobileInboundOperationGroup>
                    <div className="vela-inbound-row-enable">
                      <label htmlFor="vela-inbound-enabled">{t('pages.inbounds.enable')}</label>
                      <button id="vela-inbound-enabled" type="button" role="switch"
                        aria-checked={enablePending.get(rowActionsRecord.id) ?? rowActionsRecord.enable}
                        disabled={enablePending.has(rowActionsRecord.id)}
                        onClick={() => void onSwitchEnable(rowActionsRecord, !rowActionsRecord.enable)}>
                        <span aria-hidden />
                      </button>
                    </div>
                    <MobileInboundOperationRow label={t('pages.inbounds.modifyInbound')} icon={<EditOutlined />}
                      onClick={() => runRecordAction('edit')} />
                    <MobileInboundOperationRow label={t('pages.inbounds.traffic')} icon={<PieChartOutlined />}
                      onClick={() => openStats(rowActionsRecord)} />
                    <MobileInboundOperationRow label={t('pages.inbounds.inboundInfo')} icon={<InfoCircleOutlined />}
                      onClick={() => runRecordAction('showInfo')} />
                  </MobileInboundOperationGroup>
                  <MobileInboundOperationGroup title={mobileText('manageRecord', 'Manage this inbound')}>
                    <MobileInboundOperationRow label={mobileText('share', 'Share and export')} icon={<ExportOutlined />}
                      onClick={isMultiUser ? () => openTaskPage('record-share', rowActionsRecord.id)
                        : () => runRecordAction('clipboard')} />
                    {isMultiUser && (
                      <MobileInboundOperationRow label={mobileText('users', 'Inbound users')} icon={<UserOutlined />}
                        onClick={() => openTaskPage('record-users', rowActionsRecord.id)} />
                    )}
                  </MobileInboundOperationGroup>
                  <MobileInboundOperationGroup title={mobileText('maintenance', 'Maintenance')}>
                    <MobileInboundOperationRow label={t('pages.inbounds.clone')} icon={<BlockOutlined />}
                      onClick={() => runRecordAction('clone')} />
                    <MobileInboundOperationRow label={mobileText('deleteRecord', 'Delete this inbound')} icon={<DeleteOutlined />}
                      onClick={() => runRecordAction('delete')} danger opensPage={false} />
                  </MobileInboundOperationGroup>
                </>
              )}
              {taskName === 'record-share' && (
                <MobileInboundOperationGroup>
                  <MobileInboundOperationRow label={mobileText('connectionLinks', 'Connection links')}
                    icon={<LinkOutlined />} onClick={() => runRecordAction('export')} />
                  {subSettings.enable && (
                    <MobileInboundOperationRow label={mobileText('subscriptionLinks', 'Subscription links')}
                      icon={<DownloadOutlined />} onClick={() => runRecordAction('subs')} />
                  )}
                  <MobileInboundOperationRow label={t('pages.inbounds.exportInbound')}
                    icon={<CopyOutlined />} onClick={() => runRecordAction('clipboard')} />
                </MobileInboundOperationGroup>
              )}
              {taskName === 'record-users' && (
                <>
                  <MobileInboundOperationGroup>
                    {isMultiUser && (
                      <MobileInboundOperationRow label={t('pages.inbounds.attachExistingClients')}
                        icon={<UsergroupAddOutlined />} onClick={() => runRecordAction('attachExisting')} />
                    )}
                    {isMultiUser && hasClients && (
                      <>
                        <MobileInboundOperationRow label={t('pages.inbounds.attachClients')}
                          icon={<ExportOutlined />} onClick={() => runRecordAction('attachClients')} />
                        <MobileInboundOperationRow label={t('pages.inbounds.detachClients')}
                          icon={<UsergroupDeleteOutlined />} onClick={() => runRecordAction('detachClients')} />
                        <MobileInboundOperationRow label={t('pages.inbounds.addClientsToGroup')}
                          icon={<TagsOutlined />} onClick={() => runRecordAction('addToGroup')} />
                      </>
                    )}
                  </MobileInboundOperationGroup>
                  {isMultiUser && hasClients && (
                    <MobileInboundOperationGroup>
                      <MobileInboundOperationRow label={t('pages.inbounds.delAllClients')} icon={<UsergroupDeleteOutlined />}
                        onClick={() => runRecordAction('delAllClients')} danger opensPage={false} />
                    </MobileInboundOperationGroup>
                  )}
                </>
              )}
            </div>
          ) : <p className="card-empty">{t('noData')}</p>}
        </MobilePanelSurface>
      )}
      {taskName === 'node-filter' && (
        <MobilePanelSurface mode="screen" className="vela-inbound-node-filter-page" title={nodeFilterLabel}
          onClose={closeTaskPage} telegramBack={false}>
          {nodesFetched && fetched ? (
            <InboundSettingChoices
              options={nodeFilterOptions}
              value={nodeFilter}
              label={nodeFilterLabel}
              readOnly={false}
              searchable={nodeFilterOptions.length > 5}
              onChoose={(value) => {
                if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
                setNodeFilter(value);
                closeTaskPage();
              }}
            />
          ) : <PanelLoading />}
        </MobilePanelSurface>
      )}
      {taskName === 'stats' && statsRecord && (
        <InboundStatsModal
          open
          record={dbInbounds.find((row) => row.id === statsRecord.id) ?? statsRecord}
          hasActiveNode={hasActiveNode}
          nodesById={nodesById}
          clientCount={clientCount}
          inboundSpeed={inboundSpeed}
          trafficDiff={trafficDiff}
          expireDiff={expireDiff}
          onClose={closeTaskPage}
          onReset={() => confirmResetTraffic(statsRecord)}
        />
      )}
      <LazyMount when={taskIsOpen('info', infoOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <InboundInfoModal
          open={taskIsOpen('info', infoOpen)}
          onClose={taskPage ? closeTaskPage : () => setInfoOpen(false)}
          dbInbound={infoDbInbound}
          clientIndex={infoClientIndex}
          expireDiff={expireDiff}
          trafficDiff={trafficDiff}
          ipLimitEnable={ipLimitEnable}
          tgBotEnable={tgBotEnable}
          subSettings={subSettings}
          hosts={hosts}
          lastOnlineMap={lastOnlineMap}
          nodeAddress={infoNodeAddress}
        />
      </LazyMount>
      <LazyMount when={taskIsOpen('attach', attachOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <AttachClientsModal
          open={taskIsOpen('attach', attachOpen)}
          onClose={taskPage ? closeTaskPage : () => setAttachOpen(false)}
          onAttached={refresh}
          source={attachSource}
          dbInbounds={dbInbounds}
        />
      </LazyMount>
      <LazyMount when={taskIsOpen('attach-existing', attachExistingOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <AttachExistingClientsModal
          open={taskIsOpen('attach-existing', attachExistingOpen)}
          onClose={taskPage ? closeTaskPage : () => setAttachExistingOpen(false)}
          onAttached={refresh}
          target={attachExistingTarget}
        />
      </LazyMount>
      <LazyMount when={taskIsOpen('detach', detachOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <DetachClientsModal
          open={taskIsOpen('detach', detachOpen)}
          onClose={taskPage ? closeTaskPage : () => setDetachOpen(false)}
          onDetached={refresh}
          source={detachSource}
        />
      </LazyMount>
      <LazyMount when={taskIsOpen('group', groupOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <AddClientsToGroupModal
          open={taskIsOpen('group', groupOpen)}
          onClose={taskPage ? closeTaskPage : () => setGroupOpen(false)}
          onAdded={refresh}
          source={groupSource}
        />
      </LazyMount>
      <LazyMount when={taskIsOpen('clone', cloneOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <CloneInboundModal
          open={taskIsOpen('clone', cloneOpen)}
          onClose={taskPage ? closeTaskPage : () => setCloneOpen(false)}
          onCloned={refresh}
          dbInbound={cloneSource}
          nodes={nodesList || []}
          portsInUse={clonePortsInUse}
        />
      </LazyMount>

      <LazyMount when={taskIsOpen('export', textOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <TextModal
          open={taskIsOpen('export', textOpen)}
          mobileRootClassName="vela-inbound-dialog"
          onClose={taskPage ? closeTaskPage : () => setTextOpen(false)}
          title={textTitle}
          content={textContent}
          fileName={textFileName}
          json={textJson}
          tabs={textTabs}
        />
      </LazyMount>
      <LazyMount when={taskIsOpen('import', promptOpen)} fallback={taskPage ? <PanelLoading /> : undefined}>
        <PromptModal
          open={taskIsOpen('import', promptOpen)}
          mobileRootClassName="vela-inbound-dialog"
          mobileDescription={mobileText('importDetail', 'Paste a JSON rule to create an inbound')}
          onClose={taskPage ? closeTaskPage : () => setPromptOpen(false)}
          title={promptTitle}
          okText={promptOkText}
          type={promptType}
          initialValue={promptInitial}
          loading={promptLoading}
          json={promptJson}
          onConfirm={onPromptConfirm}
        />
      </LazyMount>
    </>
  );

  const directoryPending = !fetched || !hostsFetched;
  const directoryError = fetchError || hostsError;
  return (
    <ConfigProvider theme={inboundTheme}>
      {messageContextHolder}
      {modalContextHolder}
      {isMobile && importFailure && <InboundMobileFailure text={importFailure} onClose={() => setImportFailure(null)} />}
      <Layout
        className={`inbounds-page${isDark ? ' is-dark' : ''}${isUltra ? ' is-ultra' : ''}`}
        inert={subpageOpen}
        data-subpage-open={subpageOpen || undefined}
      >
        <AppSidebar />

        <Layout className="content-shell">
          <Layout.Content
            id="content-layout"
            ref={listViewport}
            className={isMobile ? 'content-area vela-directory' : 'content-area'}
          >
            {scoped && <ServerScopeHeading id={serverScope} name={nodesById.get(serverScope)?.name} />}
            {isMobile && canAddHere && !directoryPending && !directoryError && (
              <MobileSlideAdd
                label={t('pages.inbounds.addInbound')}
                variant="inbound"
                editorOpen={formOpen || formPage}
                onPrepare={() => { void loadInboundForm().catch(() => {}); }}
                onAdd={onAddInbound}
              />
            )}
            {isMobile && editNotice && (
              <p className="vela-inbound-edit-notice" role="status">{editNotice}</p>
            )}
            <Spin
              aria-live="off"
              spinning={!isMobile && directoryPending}
              delay={200}
              description={t('loading')}
              size="large"
            >
              {directoryPending ? (
                isMobile ? (
                  <PanelLoading />
                ) : (
                  <div className="loading-spacer" />
                )
              ) : directoryError ? (
                <Result
                  status="error"
                  title={t('somethingWentWrong')}
                  subTitle={directoryError}
                  extra={
                    <Button
                      type="primary"
                      onClick={() => {
                        void refresh();
                        void refetchHosts();
                      }}
                    >
                      {t('refresh')}
                    </Button>
                  }
                />
              ) : (
                <Row gutter={[isMobile ? 12 : 16, 12]}>
                  <Col span={24}>
                    {isMobile ? (
                      <InboundMobileSummary count={dbInbounds.length} down={totals.down} up={totals.up} />
                    ) : (
                      <Card size="small" hoverable className="summary-card">
                        <Row gutter={[16, 12]}>
                          <Col xs={12} sm={12} md={8}>
                            <Statistic
                              title={t('pages.inbounds.totalDownUp')}
                              value={0}
                              formatter={() => (
                                <span>
                                  <TrafficInlinePair download={SizeFormatter.sizeFormat(totals.down)}
                                    upload={SizeFormatter.sizeFormat(totals.up)} />
                                </span>
                              )}
                            />
                          </Col>
                          <Col xs={12} sm={12} md={8}>
                            <Statistic
                              title={t('pages.inbounds.totalUsage')}
                              value={SizeFormatter.sizeFormat(totals.up + totals.down)}
                              prefix={<PieChartOutlined aria-hidden />}
                            />
                          </Col>
                          <Col xs={24} sm={24} md={8}>
                            <Statistic
                              title={t('pages.inbounds.inboundCount')}
                              value={String(dbInbounds.length)}
                              prefix={<BarsOutlined aria-hidden />}
                            />
                          </Col>
                        </Row>
                      </Card>
                    )}
                  </Col>

                  <Col span={24} className="vela-list-region">
                    <InboundList
                      dbInbounds={dbInbounds}
                      clientCount={clientCount}
                      onlineClients={onlineClients}
                      lastOnlineMap={lastOnlineMap}
                      inboundSpeed={inboundSpeed}
                      expireDiff={expireDiff}
                      trafficDiff={trafficDiff}
                      pageSize={pageSize}
                      isMobile={isMobile}
                      subEnable={subSettings.enable}
                      nodesById={nodesById}
                      nodeFilter={scoped ? serverScope : nodeFilter}
                      nodeFilterOptions={scoped ? [] : nodeFilterOptions}
                      scoped={scoped}
                      canAdd={canAddHere}
                      hasActiveNode={showNodeInfo}
                      hosts={hosts}
                      onAddInbound={onAddInbound}
                      onGeneralAction={onGeneralAction}
                      onOpenActions={batchPage ? closeTaskPage : () => openTaskPage('operations')}
                      selecting={batchPage && hasInbounds}
                      onCloseBatch={closeTaskPage}
                      onOpenRowActions={(id) => openTaskPage('record-actions', id)}
                      onOpenNodeFilter={() => openTaskPage('node-filter')}
                      onChangeNodeFilter={setNodeFilter}
                      onRowAction={({ key, dbInbound }) =>
                        onRowAction({ key, dbInbound: dbInbound as unknown as DBInbound })
                      }
                      onBulkDelete={confirmBulkDelete}
                      onSwitchEnable={onSwitchEnable}
                    />
                  </Col>
                </Row>
              )}
            </Spin>
          </Layout.Content>
        </Layout>

        {confirmationDialog}

        <LazyMount when={formOpen} fallback={isMobile ? null : undefined}>
          <InboundFormModal
            open={formOpen}
            onClose={() => setFormOpen(false)}
            onSaved={refresh}
            mode={formMode}
            dbInbound={formDbInbound}
            dbInbounds={dbInbounds}
            availableNodes={nodesList}
            availableNodesFetched={nodesFetched}
            targetNodeId={formMode === 'add' ? serverScope : undefined}
          />
        </LazyMount>
        {!isMobile && taskContent}
      </Layout>
      {formPage && (
        <InboundSubpage>
          {creating || (formDbInbound && formDbInbound.id === editId) ? (
            <LazyMount when fallback={<PanelLoading />}>
              <InboundFormModal
                key={creating ? 'new' : editId}
                open
                onClose={closeFormPage}
                onSaved={refresh}
                mode={creating ? 'add' : 'edit'}
                dbInbound={creating ? null : formDbInbound}
                dbInbounds={dbInbounds}
                availableNodes={nodesList}
                availableNodesFetched={nodesFetched}
                targetNodeId={creating ? serverScope : undefined}
                editSection={editSection}
                onEditSectionChange={goToEditSection}
                editDetail={editDetail}
                onDetailChange={goToEditDetail}
                onEditNotice={setEditNotice}
              />
            </LazyMount>
          ) : !editId || !Number.isSafeInteger(editId) || editId < 1 || unavailableEditId === editId ? (
            <Result
              status="error"
              title={t('somethingWentWrong')}
              extra={<Button onClick={closeFormPage}>{t('menu.inbounds')}</Button>}
            />
          ) : (
            <PanelLoading />
          )}
        </InboundSubpage>
      )}
      {taskPage && !batchPage && (
        <InboundSubpage task={taskName}>
          {hasRoutedTask ? (
            <MobilePanelPageContext value>{taskContent}</MobilePanelPageContext>
          ) : (
            <Result
              status="info"
              title={t('menu.inbounds')}
              extra={<Button onClick={closeTaskPage}>{t('appearance.back', { defaultValue: 'Back' })}</Button>}
            />
          )}
        </InboundSubpage>
      )}
    </ConfigProvider>
  );
}

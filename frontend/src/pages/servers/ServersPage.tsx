import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  CloudServerOutlined, EditOutlined, ImportOutlined, PieChartOutlined, RightOutlined,
  SafetyCertificateOutlined, SettingOutlined,
} from '@ant-design/icons';
import { Button, ConfigProvider, Layout } from 'antd';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useNodeMutations } from '@/api/queries/useNodeMutations';
import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { useStatusQuery } from '@/api/queries/useStatusQuery';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import PanelLoading from '@/components/feedback/PanelLoading';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import ManagementDialog from '@/components/ManagementDialog';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTheme } from '@/hooks/useTheme';
import AppSidebar from '@/layouts/AppSidebar';
import NodeFormModal from '@/pages/nodes/NodeFormModal';
import { readServerId, serverPath } from '@/routes/serverScope';
import { SizeFormatter } from '@/utils';
import ServerFlag, { localServerNameKey, readLocalServerName, serverIdentity, ServerTitle } from './ServerFlag';
import './ServersPage.css';

type ConnectionState = 'online' | 'offline' | 'unknown' | 'disabled';
let listScrollTop = 0;
const defaultTrackCells = 34;
const kilobyte = SizeFormatter.ONE_KB;
const megabyte = SizeFormatter.ONE_MB;
const throughputBands = [0, 10 * kilobyte, 25 * kilobyte, 50 * kilobyte,
  100 * kilobyte, 300 * kilobyte, 640 * kilobyte, megabyte];
type Server = {
  id: number;
  name: string;
  routeId?: string;
  state: ConnectionState;
  cpu?: number;
  memory?: number;
  cpuCores?: number;
  disk?: number;
  throughput?: number;
  xrayState?: string;
  xrayVersion?: string;
  panelVersion?: string;
  inboundCount?: number;
  clientCount?: number;
  latency?: number;
  certificates?: boolean;
};

function ServerLink({ to, children, icon }: { to: string; children: ReactNode; icon: ReactNode }) {
  return (
    <Link to={to} className="vela-client-mobile-entry vela-server-action">
      <span className="vela-client-mobile-entry-icon" aria-hidden>{icon}</span>
      <span className="vela-client-mobile-entry-label">{children}</span>
      <RightOutlined className="vela-client-mobile-chevron" aria-hidden />
    </Link>
  );
}

function Health({ server }: { server: Server }) {
  const { t } = useTranslation();
  const issue = server.state === 'online' && ['error', 'stop'].includes(server.xrayState ?? '');
  const label = issue
    ? t(server.xrayState === 'error' ? 'pages.nodes.statusValues.xrayError' : 'velaServers.xrayStopped')
    : t(server.state === 'disabled' ? 'disabled' : `pages.nodes.statusValues.${server.state}`);
  return (
    <span className="vela-server-health" data-state={issue ? 'warning' : server.state}>
      <span className="vela-server-health-dot" data-status-pulse={(!issue && server.state === 'online') || undefined} aria-hidden />
      {label}
    </span>
  );
}

function ResourceMeter({ label, value }: { label: string; value?: number }) {
  const percent = value === undefined ? undefined : Math.max(0, Math.min(value, 100));
  return (
    <div className="vela-server-meter">
      <div><span>{label}</span><strong>{percent === undefined ? '—' : `${percent.toFixed(1)}%`}</strong></div>
      <span className="vela-server-meter-track" aria-hidden>
        <span style={{ width: `${percent ?? 0}%` }} />
      </span>
    </div>
  );
}

function Resources({ server }: { server: Server }) {
  const { t } = useTranslation();
  return (
    <div className="vela-server-resources">
      <ResourceMeter label={t('pages.nodes.cpu')} value={server.cpu} />
      <ResourceMeter label={t('pages.nodes.mem')} value={server.memory} />
    </div>
  );
}

function percentCells(value: number | undefined) {
  return value != null && Number.isFinite(value) && value > 0
    ? Math.max(1, Math.round(Math.min(100, value) / 10)) : 0;
}

function ServerCard({ server }: { server: Server }) {
  const { t } = useTranslation();
  const { flag, name } = serverIdentity(server.name);
  const metrics = [
    { key: 'cpu', label: t('pages.nodes.cpu'), value: server.cpu },
    { key: 'memory', label: t('pages.nodes.mem'), value: server.memory },
    { key: 'disk', label: t('appearance.disk'), value: server.disk },
    { key: 'throughput', label: t('velaServers.throughput'), value: server.throughput },
  ];
  const cells: string[] = [];
  for (const { key, value } of metrics.slice(0, 3)) {
    const count = percentCells(value);
    cells.push(...Array<string>(count).fill(key));
  }
  const throughputStart = cells.length;
  const rate = server.throughput ?? 0;
  const throughputCount = Number.isFinite(rate) && rate > 0
    ? throughputBands.filter((threshold) => rate >= threshold).length : 0;
  const trackCells = Math.max(defaultTrackCells, throughputStart + throughputBands.length);
  cells.push(...Array<string>(throughputCount).fill('throughput'));

  return (
    <Link to={server.routeId ? `/servers/${encodeURIComponent(server.routeId)}` : serverPath(server.id)} state={{ panelBackTo: '/servers' }} className="vela-server-card" data-state={server.state}>
      <div className="vela-server-card-heading">
        <div className="vela-server-identity">
          {flag ? <ServerFlag flag={flag} /> :
            <CloudServerOutlined className="vela-server-icon" aria-hidden />}
          <strong title={server.name}>{name}</strong>
          {server.id === 0 && !server.routeId && <small>{t('velaServers.local')}</small>}
          {Number.isInteger(server.cpuCores) && (server.cpuCores ?? 0) > 0 &&
            <small>{t('velaServers.cores', { count: server.cpuCores })}</small>}
        </div>
        <div className="vela-server-state">
          {server.routeId && <small>{t('pages.nodes.subNode')}</small>}
          <Health server={server} />
        </div>
      </div>
      <dl className="vela-server-card-metrics">
        {metrics.map(({ key, label, value }) => (
          <div key={key} data-metric={key}>
            <dt>{label}</dt>
            <dd>
              {value === undefined ? '—' : key === 'throughput'
                ? SizeFormatter.speedFormat(value).replace(/(\.\d)\d /, '$1 ')
                : `${Math.round(Math.max(0, Math.min(100, value)))}%`}
            </dd>
          </div>
        ))}
      </dl>
      <div className="vela-server-card-strip" aria-hidden
        style={{ '--server-track-cells': trackCells } as CSSProperties}>
        {Array.from({ length: trackCells }, (_, index) => (
          <i key={index} data-metric={cells[index]} />
        ))}
      </div>
    </Link>
  );
}

function ServerDetail({ server, onRename }: { server: Server; onRename: () => void }) {
  const { t } = useTranslation();
  const scope = `?server=${server.id}`;
  const local = server.id === 0 && !server.routeId;
  return (
    <>
      <ClientMobileGroup title={t('velaServers.health')}>
        <ClientMobileValue label={t('pages.nodes.status')}><Health server={server} /></ClientMobileValue>
        <Resources server={server} />
        {!local && <ClientMobileValue label={t('pages.nodes.latency')}>{server.latency === undefined ? '—' : `${server.latency} ms`}</ClientMobileValue>}
        <ClientMobileValue label={t('pages.nodes.xrayVersion')}>{server.xrayVersion || '—'}</ClientMobileValue>
        {server.panelVersion && <ClientMobileValue label={t('pages.nodes.panelVersion')}>{server.panelVersion}</ClientMobileValue>}
      </ClientMobileGroup>
      {!server.routeId && (
        <>
          <ClientMobileGroup title={t('velaServers.proxy')}>
            <ServerLink to={`/inbounds${scope}`} icon={<ImportOutlined />}>{t('menu.inbounds')}</ServerLink>
            {!local && (
              <dl className="vela-server-counts">
                <div><dt>{t('pages.inbounds.inboundCount')}</dt><dd>{server.inboundCount ?? '—'}</dd></div>
                <div><dt>{t('clients')}</dt><dd>{server.clientCount ?? '—'}</dd></div>
              </dl>
            )}
          </ClientMobileGroup>
          <ClientMobileGroup title={t('velaServers.settings')}>
            {server.certificates &&
              <ServerLink to={`/certificates${scope}`} icon={<SafetyCertificateOutlined />}>{t('menu.certificates')}</ServerLink>}
            <ServerLink to={`/network-quota${scope}`} icon={<PieChartOutlined />}>{t('velaQuota.title')}</ServerLink>
            {local ? (
              <>
                <ClientMobileEntry icon={<EditOutlined />} onClick={onRename}>
                  {t('velaServers.serverName')}
                </ClientMobileEntry>
                <ServerLink to="/" icon={<SettingOutlined />}>{t('velaServers.localControl')}</ServerLink>
              </>
            ) : (
              <ServerLink to={`/nodes${scope}`} icon={<SettingOutlined />}>{t('velaServers.nodeControl')}</ServerLink>
            )}
          </ClientMobileGroup>
        </>
      )}
    </>
  );
}

export default function ServersPage() {
  const { t } = useTranslation();
  const { serverId } = useParams();
  const id = readServerId(serverId);
  const isDetail = serverId !== undefined;
  const { isMobile } = useMediaQuery();
  const { antdThemeConfig } = useTheme();
  const [addOpen, setAddOpen] = useState(false);
  const nameKey = localServerNameKey();
  const [localName, setLocalName] = useState(readLocalServerName);
  const [nameDraft, setNameDraft] = useState<string | null>(null);

  function saveServerName() {
    const label = nameDraft?.trim() ?? '';
    try {
      if (label) localStorage.setItem(nameKey, label);
      else localStorage.removeItem(nameKey);
    } catch {
      // The label can still be changed for the current session.
    }
    setLocalName(label);
    setNameDraft(null);
  }
  const { create, testConnection, fetchFingerprint, fetchInbounds } = useNodeMutations();
  const { status, fetched: localFetched, fetchError: localError } = useStatusQuery();
  const { nodes, fetched, fetchError, refetch } = useNodesQuery();
  const localAvailable = localFetched && !localError;
  const local: Server = {
    id: 0,
    name: localName && localName !== t('velaServers.local') ? localName : t('velaServers.primaryServerName'),
    state: localAvailable ? 'online' : 'unknown',
    cpu: localAvailable && status.metricAvailable('cpu') ? status.cpu.percent : undefined,
    memory: localAvailable && status.mem.total > 0 ? status.mem.percent : undefined,
    cpuCores: localAvailable ? status.logicalPro : undefined,
    disk: localAvailable && status.disk.total > 0 && status.metricAvailable('diskUsage') ? status.disk.percent : undefined,
    throughput: localAvailable && status.metricAvailable('netUp') && status.metricAvailable('netDown')
      ? status.netIO.down + status.netIO.up : undefined,
    xrayState: localAvailable ? status.xray.state : undefined,
    xrayVersion: status.xray.version,
    panelVersion: window.X_UI_CUR_VER,
    certificates: true,
  };
  const servers = [local, ...nodes.filter((node) => node.id > 0 || (node.transitive && node.guid)).map((node): Server => {
    const enabled = node.enable || node.transitive;
    const online = enabled && node.status === 'online';
    const reading = online && !node.transitive;
    return {
      id: node.id,
      routeId: node.transitive ? `via-${node.guid}` : undefined,
      name: node.name || (node.transitive ? t('pages.nodes.subNode') : `#${node.id}`),
      state: !enabled ? 'disabled' : online ? 'online' : node.status === 'offline' ? 'offline' : 'unknown',
      cpu: reading && !node.unavailableMetrics?.includes('cpu') ? node.cpuPct : undefined,
      memory: reading && !node.unavailableMetrics?.includes('mem') ? node.memPct : undefined,
      cpuCores: reading ? node.cpuCores : undefined,
      disk: reading && !node.unavailableMetrics?.includes('diskUsage') ? node.diskPct : undefined,
      throughput: reading && !node.unavailableMetrics?.some((metric) => metric === 'netUp' || metric === 'netDown') &&
        node.netDown !== undefined && node.netUp !== undefined ? node.netDown + node.netUp : undefined,
      xrayState: node.xrayState,
      xrayVersion: node.xrayVersion,
      panelVersion: node.panelVersion,
      inboundCount: online ? node.inboundCount : undefined,
      clientCount: online ? node.clientCount : undefined,
      latency: online && node.latencyMs && node.latencyMs > 0 ? node.latencyMs : undefined,
      certificates: Boolean(node.enable && node.scheme === 'https' && node.tlsVerifyMode !== 'skip'),
    };
  })];
  const selected = isDetail ? servers.find((server) => server.routeId ? server.routeId === serverId : server.id === id) : undefined;
  const title = selected?.name ?? t('menu.servers');

  return (
    <ConfigProvider theme={antdThemeConfig}>
      <Layout className="vela-servers-page">
        {!isMobile && <AppSidebar />}
        <Layout className="content-shell">
          <main className="content-area" onScroll={(event) => {
            if (!isDetail) listScrollTop = event.currentTarget.scrollTop;
          }}>
            <ManagementMobilePage key={serverId ?? 'list'} title={title} backTo={isDetail ? '/servers' : '/more'}
              heading={selected && <ServerTitle label={selected.name} />} initialScrollTop={isDetail ? 0 : listScrollTop}>
              {isDetail && !isMobile && <Link className="vela-server-nav" to="/servers">{t('menu.servers')}</Link>}
              {isDetail && selected ? <ServerDetail server={selected} onRename={() => setNameDraft(localName)} /> : <>
                {!isDetail && <>
                  {isMobile ? (
                    <MobileSlideAdd variant="management" label={t('velaServers.addHost')}
                      caption={t('velaServers.slideToAddHost')} editorOpen={addOpen} onAdd={() => setAddOpen(true)} />
                  ) : (
                    <div><Button onClick={() => setAddOpen(true)}>{t('velaServers.addHost')}</Button></div>
                  )}
                  {servers.map((server) => (
                    <ServerCard key={server.routeId ?? server.id} server={server} />
                  ))}

                </>}
                {fetchError ? (
                  <ClientMobileGroup>
                    <p className="vela-management-note" role="alert">{t('velaServers.loadError')}</p>
                    <button type="button" className="vela-client-mobile-entry" onClick={() => void refetch()}>{t('refresh')}</button>
                  </ClientMobileGroup>
                ) : !fetched ? <PanelLoading /> : isDetail ?
                  <p className="vela-management-note" role="status">{t('velaServers.unavailable')}</p> : null}
              </>}
            </ManagementMobilePage>
          </main>
        </Layout>
        {nameDraft !== null && (
          <ManagementDialog open title={t('velaServers.serverName')} okText={t('save')} mobileClassName="vela-keyboard-stable-editor"
            onOk={saveServerName} onCancel={() => setNameDraft(null)}>
            <label className="vela-management-field">
              <span>{t('velaServers.serverName')}</span>
              <input value={nameDraft} maxLength={48} placeholder={t('velaServers.serverNamePlaceholder')}
                onChange={(event) => setNameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) saveServerName();
                }} />
              <small>{t('velaServers.serverNameHint')}</small>
            </label>
          </ManagementDialog>
        )}
        {!isDetail && addOpen && (
          <NodeFormModal open title={t('velaServers.addHost')} mode="add" node={null} save={create}
            testConnection={testConnection} fetchFingerprint={fetchFingerprint}
            fetchInbounds={fetchInbounds} onOpenChange={setAddOpen} />
        )}
      </Layout>
    </ConfigProvider>
  );
}

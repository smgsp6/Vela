import { useRef, useState, type ComponentRef } from 'react';
import { RightOutlined } from '@ant-design/icons';
import { InputNumber, Modal, Switch, message } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useNodesQuery } from '@/api/queries/useNodesQuery';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import AppSidebar from '@/layouts/AppSidebar';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import TrafficAmount from '@/components/utility/TrafficAmount';
import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import { readLocalServerName, ServerTitle } from '@/pages/servers/ServerFlag';
import type { PanelBackState } from '@/routes/PanelBackState';
import { readServerId, serverPath } from '@/routes/serverScope';
import { HttpUtil } from '@/utils';
import './NetworkQuotaPage.css';

type Settings = { enabled: boolean; limit: number; resetDay: number; resetTime: string };
type Status = Settings & {
  paused: boolean; available: boolean; interface: string; sent: number; recv: number;
  startedAt: string; problem?: string;
};
type Request = { action: 'configure'; settings: Settings } | { action: 'reset' | 'resume' };
const endpoint = '/panel/api/server/velaNetworkQuota';
const directory = '/network-quota';
const gigabyte = 1_000_000_000;
const midnight = '00:00';

async function fetchQuota(url: string, signal: AbortSignal) {
  const result = await HttpUtil.get<Status>(url, undefined, { silent: true, signal });
  if (!result?.success || !result.obj) throw new Error(result?.msg);
  return result.obj;
}

async function changeQuota(url: string, request: Request) {
  const result = await HttpUtil.post<Status>(url, request, {
    headers: { 'Content-Type': 'application/json' }, silent: true,
  });
  if (!result?.success || !result.obj) throw new Error(result?.msg);
  return result.obj;
}

export default function NetworkQuotaPage() {
  const [params] = useSearchParams();
  const values = params.getAll('server');
  const server = values.length === 1 ? readServerId(values[0]) : undefined;
  const invalidScope = values.length > 0 && server === undefined;
  if (values.length === 0) return <NetworkQuotaDirectory />;
  return <NetworkQuotaPanel key={server ?? 'invalid'} server={server} invalidScope={invalidScope} />;
}

function NetworkQuotaDirectory() {
  const { isMobile } = useMediaQuery();
  const { t } = useTranslation();
  const { nodes, fetched, fetchError, loading, refetch } = useNodesQuery();
  const localName = readLocalServerName();
  const localLabel = localName && localName !== t('velaServers.local') ? localName : t('velaServers.primaryServerName');
  const rowClass = 'vela-client-mobile-entry vela-quota-server-link';
  const backState: PanelBackState = { panelBackTo: directory };
  return <div className="vela-management-layout">
    {!isMobile && <AppSidebar />}
    <main className="content-area vela-management-page">
      <ManagementMobilePage title={t('velaQuota.title')}>
        <ClientMobileGroup>
          <Link className={rowClass} to={`${directory}?server=0`} state={backState}>
            <ServerTitle label={localLabel} />
            <span className="vela-quota-server-status">{t('velaServers.local')}</span>
            <RightOutlined className="vela-client-mobile-chevron" aria-hidden />
          </Link>
          {nodes.filter((node) => node.id > 0 || (node.transitive && node.guid)).map((node) => {
            const label = node.name || (node.transitive ? t('pages.nodes.subNode') : `#${node.id}`);
            if (node.transitive) return <div className={rowClass} key={node.guid ?? node.id}>
              <ServerTitle label={label} />
              <span className="vela-quota-server-status">{t('velaQuota.transitiveUnavailable')}</span>
            </div>;
            const status = node.status === 'online' || node.status === 'offline' ? node.status : 'unknown';
            return <Link className={rowClass} key={node.id} to={`${directory}?server=${node.id}`} state={backState}>
              <ServerTitle label={label} />
              <span className="vela-quota-server-status">{t(node.enable ? `pages.nodes.statusValues.${status}` : 'disabled')}</span>
              <RightOutlined className="vela-client-mobile-chevron" aria-hidden />
            </Link>;
          })}
        </ClientMobileGroup>
        {!fetched && <p className="vela-quota-note" role="status">{t('loading')}</p>}
        {fetchError && <ClientMobileGroup>
          <p role="alert" className="vela-quota-note">{t('somethingWentWrong')}</p>
          <div className="vela-quota-actions">
            <button type="button" className="vela-quota-action" disabled={loading}
              onClick={() => void refetch()}>{t('velaQuota.retry')}</button>
          </div>
        </ClientMobileGroup>}
      </ManagementMobilePage>
    </main>
  </div>;
}

function NetworkQuotaPanel({ server, invalidScope }: { server?: number; invalidScope: boolean }) {
  const { isMobile } = useMediaQuery();
  const { t, i18n } = useTranslation();
  const { state } = useLocation();
  const [modal, modalContextHolder] = Modal.useModal();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { confirm, dialog } = useInboundConfirmation(isMobile, modal, messageApi, true);
  const { nodes } = useNodesQuery();
  const nodeId = server ?? 0;
  const nodeName = nodes.find((node) => nodeId > 0 && node.id === nodeId && !node.transitive)?.name;
  const localName = readLocalServerName();
  const serverName = nodeId > 0 ? nodeName || `#${nodeId}` :
    localName && localName !== t('velaServers.local') ? localName : t('velaServers.primaryServerName');
  const backTo = server === undefined || (state as PanelBackState | null)?.panelBackTo === directory
    ? directory : serverPath(server);
  const url = nodeId === 0 ? endpoint : `${endpoint}?nodeId=${nodeId}`;
  const queryKey = ['vela-network-quota', nodeId];
  const client = useQueryClient();
  const [draft, setDraft] = useState<Settings>();
  const limitInput = useRef<ComponentRef<typeof InputNumber>>(null);
  const resetTimeInput = useRef<HTMLInputElement>(null);
  const query = useQuery({ queryKey, queryFn: ({ signal }) => fetchQuota(url, signal), enabled: !invalidScope,
    refetchInterval: (current) => current.state.status === 'error' ? false : nodeId === 0 ? 1000 : 5000, retry: false });
  const change = useMutation({
    mutationFn: (request: Request) => changeQuota(url, request),
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: (result, request) => {
      client.setQueryData(queryKey, result);
      if (request.action === 'configure') setDraft(undefined);
    },
    onSettled: () => { void client.invalidateQueries({ queryKey }); },
  });
  const status = query.data;
  const settings = draft ?? (status && { ...status, resetTime: status.resetTime || midnight });
  const edit = (patch: Partial<Settings>) => {
    if (settings) setDraft({ enabled: settings.enabled, limit: settings.limit,
      resetDay: settings.resetDay, resetTime: settings.resetTime, ...patch });
  };
  const unit = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const amount = (bytes: number) => {
    if (bytes >= gigabyte) return `${unit.format(bytes / gigabyte)} GB`;
    if (bytes >= 1_000_000) return `${unit.format(bytes / 1_000_000)} MB`;
    if (bytes >= 1_000) return `${unit.format(bytes / 1_000)} KB`;
    return `${unit.format(bytes)} B`;
  };
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
  });
  const locked = query.isPending || query.isError || change.isPending;
  const used = (status?.sent ?? 0) + (status?.recv ?? 0);
  const hasSample = Boolean(status?.startedAt && !status.startedAt.startsWith('0001-'));
  const displayedAmount = (bytes: number) => hasSample ? amount(bytes) : '—';
  const warning = change.error?.message || status?.problem ||
    (status && !status.available ? t('velaQuota.unavailable') : '');
  const limitRequired = settings?.enabled === true && settings.limit <= 0;
  const resetTimeRequired = Boolean(settings?.resetDay && !settings.resetTime);
  const saveSettings = () => {
    if (limitRequired) {
      limitInput.current?.focus();
    } else if (resetTimeRequired) {
      resetTimeInput.current?.focus();
    } else if (draft) {
      change.mutate({ action: 'configure', settings: { ...draft, resetTime: draft.resetTime || midnight } });
    }
  };
  const save = settings && <button type="button" className="vela-quota-action"
    disabled={locked || (!draft && !limitRequired)} onClick={saveSettings}>{t('save')}</button>;
  const confirmReset = () => confirm({
    title: t('velaQuota.reset'),
    content: t('velaQuota.confirmReset'),
    okText: t('confirm'),
    cancelText: t('cancel'),
    okType: 'danger',
    onOk: async () => { await change.mutateAsync({ action: 'reset' }); },
  });
  return <div className="vela-management-layout">
    {modalContextHolder}
    {messageContextHolder}
    {dialog}
    {!isMobile && <AppSidebar />}
    <main className="content-area vela-management-page">
      <ManagementMobilePage title={t('velaQuota.title')} backTo={backTo} actions={save}>
        {!invalidScope && <ClientMobileGroup>
          <ClientMobileValue label={t('velaQuota.server')}><ServerTitle label={serverName} /></ClientMobileValue>
        </ClientMobileGroup>}
        {invalidScope && <p role="alert" className="vela-quota-note">{t('velaQuota.nodeUnavailable')}</p>}
        {query.isError && <ClientMobileGroup>
          <p role="alert" className="vela-quota-note">{nodeId > 0 && query.error.message === 'Request failed with status 502'
            ? t('velaQuota.remoteUnavailable') : query.error.message || t('somethingWentWrong')}</p>
          <div className="vela-quota-actions">
            <button type="button" className="vela-quota-action" disabled={query.isFetching}
              onClick={() => void query.refetch()}>{t('velaQuota.retry')}</button>
          </div>
        </ClientMobileGroup>}
        {status && settings && <>
          <ClientMobileGroup>
            <div className="vela-quota-usage">
              <dl className="vela-quota-directions">
                <div><dt>{t('pages.index.download')}</dt><dd><TrafficAmount direction="download">{displayedAmount(status.recv)}</TrafficAmount></dd></div>
                <div><dt>{t('pages.index.upload')}</dt><dd><TrafficAmount direction="upload">{displayedAmount(status.sent)}</TrafficAmount></dd></div>
              </dl>
              <div className="vela-quota-row"><span>{t('velaQuota.used')}</span>
                <strong>{displayedAmount(used)}{status.enabled && status.limit > 0 && ` / ${amount(status.limit)}`}</strong>
              </div>
              {status.interface && <div className="vela-quota-row"><span>{t('velaQuota.interface')}</span><span>{status.interface}</span></div>}
              {hasSample && <div className="vela-quota-row">
                <span>{t('velaQuota.since')}</span><span>{dateFormat.format(new Date(status.startedAt))}</span>
              </div>}
              <div className="vela-quota-row"><span>{t(nodeId === 0 ? 'velaQuota.inbounds' : 'velaQuota.nodeInbounds')}</span>
                <strong className={status.paused ? 'vela-quota-warning' : undefined}>
                  {t(status.paused ? 'velaQuota.paused' : 'velaQuota.allowed')}
                </strong>
              </div>
            </div>
          </ClientMobileGroup>
          {warning && <p className="vela-quota-note vela-quota-warning" role="alert">{warning}</p>}
          <ClientMobileGroup>
            <div className="vela-quota-row">
              <label htmlFor="vela-quota-enabled">{t('velaQuota.enable')}</label>
              <Switch id="vela-quota-enabled" checked={settings.enabled} disabled={locked}
                onChange={(enabled) => edit({ enabled })} />
            </div>
            <div className="vela-quota-row">
              <label htmlFor="vela-quota-limit">{t('velaQuota.limit')}</label>
              <InputNumber id="vela-quota-limit" ref={limitInput} min={1} max={1_000_000} step={1} precision={0}
                value={settings.limit > 0 ? settings.limit / gigabyte : null}
                onChange={(value) => edit({ limit: (value ?? 0) * gigabyte })} disabled={locked}
                placeholder={t('velaQuota.limitPlaceholder')} status={limitRequired ? 'error' : undefined}
                aria-invalid={limitRequired} aria-describedby={limitRequired ? 'vela-quota-limit-help' : undefined} />
            </div>
            {limitRequired && <p id="vela-quota-limit-help" className="vela-quota-field-note">{t('velaQuota.limitRequired')}</p>}
            <div className="vela-quota-row">
              <label htmlFor="vela-quota-auto">{t('velaQuota.monthly')}</label>
              <Switch id="vela-quota-auto" checked={settings.resetDay !== 0} disabled={locked}
                onChange={(checked) => edit({ resetDay: checked ? 1 : 0 })} />
            </div>
            {settings.resetDay !== 0 && <>
              <div className="vela-quota-row">
                <label htmlFor="vela-quota-day">{t('velaQuota.day')}</label>
                <InputNumber id="vela-quota-day" min={1} max={31} precision={0} disabled={locked}
                  value={settings.resetDay} onChange={(value) => edit({ resetDay: value ?? 1 })} />
              </div>
              <div className="vela-quota-row">
                <label htmlFor="vela-quota-time">{t('velaQuota.time')}</label>
                <input id="vela-quota-time" ref={resetTimeInput} className="vela-quota-time" type="time" value={settings.resetTime}
                  aria-invalid={resetTimeRequired} aria-describedby={resetTimeRequired ? 'vela-quota-time-help' : undefined}
                  onChange={(event) => edit({ resetTime: event.target.value })} disabled={locked} />
              </div>
              {resetTimeRequired && <p id="vela-quota-time-help" className="vela-quota-field-note">{t('velaQuota.timeRequired')}</p>}
            </>}
          </ClientMobileGroup>
          <ClientMobileGroup><div className="vela-quota-actions">
            <button type="button" className="vela-quota-action" data-danger
              disabled={locked || !status.available} onClick={confirmReset}>{t('velaQuota.reset')}</button>
            {status.paused && <button type="button" className="vela-quota-action"
              disabled={locked || status.enabled && (!status.available || used >= status.limit)}
              onClick={() => change.mutate({ action: 'resume' })}>{t('velaQuota.resume')}</button>}
          </div></ClientMobileGroup>
        </>}
      </ManagementMobilePage>
    </main>
  </div>;
}

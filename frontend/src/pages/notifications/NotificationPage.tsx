import { useEffect, useState } from 'react';
import { Input, InputNumber, Popconfirm, Switch } from 'antd';
import {
  AlertOutlined, ArrowDownOutlined, ArrowUpOutlined, BarChartOutlined, BellOutlined,
  CalendarOutlined, ClockCircleOutlined, DashboardOutlined, DeleteOutlined, HddOutlined,
  KeyOutlined, LinkOutlined, RightOutlined, SafetyCertificateOutlined, SaveOutlined, SyncOutlined, UserOutlined,
} from '@ant-design/icons';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import { ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import PanelLoading from '@/components/feedback/PanelLoading';
import AppSidebar from '@/layouts/AppSidebar';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { PanelBackState } from '@/routes/PanelBackState';
import {
  getNoticeData, noticeKey, saveNoticeData,
  type Notice, type NoticePage, type NoticePreferences,
} from './notificationApi';
import './NotificationPage.css';

const groups = [
  ['security', ['login.success', 'login.failed', 'ssh.login', 'ssh.failed']],
  ['system', ['host.restart', 'host.shutdown', 'vela.restart', 'vela.stop', 'xray.crash', 'cpu.high', 'memory.high']],
  ['connectivity', ['inbound.down', 'inbound.up', 'outbound.down', 'outbound.up', 'node.down', 'node.up']],
  ['expiry', ['tls.expiry', 'user.expiry', 'user.traffic', 'quota.traffic']],
  ['report', ['report.daily', 'backup.local']],
] as const;

function NoticeIcon({ kind }: { kind: string }) {
  const offline = kind.endsWith('.down');
  const online = kind.endsWith('.up');
  const Icon = kind.includes('login') || kind.startsWith('ssh.') ? KeyOutlined :
    kind.endsWith('.restart') ? SyncOutlined :
    kind.startsWith('tls.') ? SafetyCertificateOutlined :
    kind.startsWith('user.') ? UserOutlined :
    kind.startsWith('report.') ? BarChartOutlined :
    kind.startsWith('backup.') ? SaveOutlined :
    kind.endsWith('.high') || kind.endsWith('.crash') ? AlertOutlined : BellOutlined;
  const tone = offline || kind.endsWith('.failed') || kind.endsWith('.crash') ? 'offline' : online || kind === 'vela.restart' ? 'online' :
    kind.startsWith('tls.') || kind.includes('login') ? 'security' :
    kind.includes('expiry') || kind.endsWith('.high') || kind.startsWith('outbound.') ? 'warning' :
    kind.startsWith('report.') || kind.startsWith('backup.') ? 'report' : 'usage';
  return <span className="vela-notice-icon" data-tone={tone}
    aria-hidden="true">{online || offline ? <i /> : <Icon />}</span>;
}

const reportIcons = {
  state: DashboardOutlined, cpu: DashboardOutlined, memory: HddOutlined, disk: HddOutlined,
  clock: ClockCircleOutlined, users: UserOutlined, online: UserOutlined, calendar: CalendarOutlined,
  protocol: LinkOutlined, port: LinkOutlined, download: ArrowDownOutlined, upload: ArrowUpOutlined,
  traffic: BarChartOutlined, limit: AlertOutlined,
};
type ReportRow = { icon: keyof typeof reportIcons; label: string; value: string };
type ReportSection = { title: string; rows: ReportRow[] };

function DailyReport({ detail }: { detail: string }) {
  let report: { sections?: ReportSection[]; omitted?: number };
  try {
    report = JSON.parse(detail);
  } catch {
    return <p>{detail}</p>;
  }
  if (!Array.isArray(report?.sections)) return <p>{detail}</p>;
  return <div className="vela-notice-report">
    {report.sections.map((section, index) => <section className="vela-notice-report-section" key={index}>
      <h3>{section.title}</h3>
      <dl>
        {section.rows.map(({ icon, label, value }) => {
          const Icon = reportIcons[icon] ?? BarChartOutlined;
          return <div key={label} className="vela-notice-report-row" data-report-icon={icon}>
            <dt><Icon aria-hidden /> {label}</dt>
            <dd>{value}</dd>
          </div>;
        })}
      </dl>
    </section>)}
    {Boolean(report.omitted) && <p>另有 {report.omitted} 个入站</p>}
  </div>;
}

function useNoticeTime() {
  const { i18n } = useTranslation();
  return new Intl.DateTimeFormat(i18n.resolvedLanguage || 'zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

function noticeDetailLines(item: Notice): string[] {
  if (item.kind === 'report.daily') return [];
  const detail = item.detail?.trim();
  if (!detail) return [];
  // These event types store separate fields in a single legacy detail string.
  const fields = item.kind === 'ssh.login' || item.kind.startsWith('inbound.') ||
    item.kind === 'quota.traffic' || detail.includes(' · 最近来源 ')
    ? detail.split(' · ') : [detail];
  return fields.filter(Boolean);
}

function NoticePreview({ item, format }: { item: Notice; format: Intl.DateTimeFormat }) {
  const { t } = useTranslation();
  const [summary] = noticeDetailLines(item);
  return <Link to={`/notifications/${item.id}`} state={{ panelBackTo: '/notifications' } satisfies PanelBackState}
    className="vela-notice-preview-link">
    <NoticeIcon kind={item.kind} />
    <span className="vela-notice-copy">
      <strong>{t(`velaNotifications.events.${item.kind.replace('.', '_')}`)}</strong>
      {item.subject && <span>{item.subject}</span>}
      <time dateTime={item.createdAt}>{format.format(new Date(item.createdAt))}</time>
      {summary && <span className="vela-notice-summary">{summary}</span>}
    </span>
    <span className="vela-notice-next" aria-label={item.read ? undefined : t('velaNotifications.new')}>
      {!item.read && <i aria-hidden="true" />}<RightOutlined aria-hidden />
    </span>
  </Link>;
}

function LoadError({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return <ClientMobileGroup><div className="vela-notice-feedback" role="alert">
    <span>{t('somethingWentWrong')}</span>
    <button type="button" className="vela-notice-action" onClick={retry}>{t('refresh')}</button>
  </div></ClientMobileGroup>;
}

function Inbox() {
  const { t } = useTranslation();
  const format = useNoticeTime();
  const client = useQueryClient();
  const { state } = useLocation();
  const backTo = (state as PanelBackState | null)?.panelBackTo === '/notifications/settings'
    ? '/notifications/settings' : '/more';
  const inbox = useInfiniteQuery({
    queryKey: [...noticeKey, 'inbox'],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getNoticeData<NoticePage>(pageParam ? `/inbox?before=${pageParam}` : '/inbox'),
    getNextPageParam: (page) => page.hasMore ? page.items.at(-1)?.id : undefined,
    refetchInterval: 20_000,
    retry: false,
  });
  const readAll = useMutation({
    mutationFn: (through: number) => saveNoticeData(`/inbox/read-all?through=${through}`),
    onSuccess: () => client.invalidateQueries({ queryKey: noticeKey }),
  });
  const remove = useMutation({
    mutationFn: ({ id, through }: { id?: number; through?: number }) =>
      saveNoticeData(id ? `/inbox/${id}/delete` : `/inbox/delete-all?through=${through}`),
    onSuccess: () => client.invalidateQueries({ queryKey: noticeKey }),
  });
  const [deleteThrough, setDeleteThrough] = useState<number>();
  const items = inbox.data?.pages.flatMap((page) => page.items) ?? [];
  const unread = inbox.data?.pages[0]?.unread ?? 0;
  const error = inbox.isError && items.length === 0;
  return <ManagementMobilePage title={t('velaNotifications.inbox')} backTo={backTo}>
    {inbox.isPending && <PanelLoading />}
    {error && <LoadError retry={() => void inbox.refetch()} />}
    {!inbox.isPending && !error && <>
      {items.length > 0 && <div className="vela-notice-inbox-actions">
        <span>{t('velaNotifications.unread', { count: unread })}</span>
        <div className="vela-notice-inbox-buttons">
          <button type="button" className="vela-notice-action" disabled={!unread || readAll.isPending}
            aria-busy={readAll.isPending} onClick={() => readAll.mutate(items[0].id)}>
            {t('velaNotifications.readAll')}
          </button>
          <Popconfirm
            title={t('velaNotifications.confirmDeleteAll')}
            okText={t('delete')} cancelText={t('cancel')}
            okButtonProps={{ danger: true }}
            onOpenChange={(open) => { if (open) setDeleteThrough(items[0].id); }}
            onConfirm={() => { if (deleteThrough) return remove.mutateAsync({ through: deleteThrough }).catch(() => undefined); }}
          >
            <button type="button" className="vela-notice-action vela-notice-delete-button" disabled={remove.isPending}>
              {t('velaNotifications.deleteAll')}
            </button>
          </Popconfirm>
        </div>
      </div>}
      {readAll.isError && <p role="alert">{t('somethingWentWrong')}</p>}
      {remove.isError && <p role="alert">{t('somethingWentWrong')}</p>}
      {items.length === 0 && <ClientMobileGroup><p className="vela-notice-empty">{t('velaNotifications.empty')}</p></ClientMobileGroup>}
      {items.map((item) => (
        <article key={item.id} className="vela-notice-card vela-notice-preview">
          <NoticePreview item={item} format={format} />
          <button type="button" className="vela-notice-delete-button vela-notice-delete-item"
            aria-label={t('velaNotifications.deleteItem', { name: t(`velaNotifications.events.${item.kind.replace('.', '_')}`) })}
            disabled={remove.isPending} onClick={() => remove.mutate({ id: item.id })}>
            <DeleteOutlined aria-hidden />
          </button>
        </article>
      ))}
      {inbox.hasNextPage && <button type="button" className="vela-notice-action" disabled={inbox.isFetchingNextPage}
        aria-busy={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>
        {t('velaNotifications.more')}
      </button>}
    </>}
  </ManagementMobilePage>;
}

function Detail({ id }: { id: string }) {
  const { t } = useTranslation();
  const format = useNoticeTime();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [...noticeKey, 'detail', id],
    queryFn: () => getNoticeData<Notice>(`/inbox/${id}`),
    retry: false,
  });
  const item = query.data;

  useEffect(() => {
    if (!item) return;
    void saveNoticeData(`/inbox/${id}/read`).then(() => {
      void client.invalidateQueries({ queryKey: [...noticeKey, 'inbox'] });
      void client.invalidateQueries({ queryKey: [...noticeKey, 'count'] });
    }).catch(() => undefined);
  }, [item, id, client]);

  return <ManagementMobilePage title={t('velaNotifications.detail')} backTo="/notifications">
    {query.isPending && <PanelLoading />}
    {query.isError && <LoadError retry={() => void query.refetch()} />}
    {item && <article className="vela-notice-card vela-notice-detail">
      <header className="vela-notice-detail-heading">
        <NoticeIcon kind={item.kind} />
        <div className="vela-notice-copy">
          <h2>{t(`velaNotifications.events.${item.kind.replace('.', '_')}`)}</h2>
          {item.subject && <span>{item.subject}</span>}
          <time dateTime={item.createdAt}>{format.format(new Date(item.createdAt))} · {t('velaNotifications.beijing')}</time>
        </div>
      </header>
      <div className="vela-notice-detail-body">
        {item.kind === 'report.daily' ? <DailyReport detail={item.detail} /> : item.kind === 'login.success' || item.kind === 'login.failed' ? (
          <p>{item.detail
            ? t('velaNotifications.loginAddress', { address: item.detail })
            : t('velaNotifications.loginAddressUnavailable')}</p>
        ) : noticeDetailLines(item).map((line, index) => <p key={index}>{line}</p>)}
      </div>
    </article>}
  </ManagementMobilePage>;
}

function Settings() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [draft, setDraft] = useState<NoticePreferences>();
  const query = useQuery({
    queryKey: [...noticeKey, 'preferences'],
    queryFn: () => getNoticeData<{ preferences: NoticePreferences; configured: boolean }>('/preferences'),
    retry: false,
  });
  const prefs = draft ?? query.data?.preferences;
  const configured = query.data?.configured ?? false;
  const save = useMutation({
    mutationFn: (value: NoticePreferences) => saveNoticeData<NoticePreferences>('/preferences', value),
    onSuccess: (saved) => {
      if (!saved) return;
      client.setQueryData([...noticeKey, 'preferences'], { preferences: saved, configured });
      setDraft(undefined);
    },
  });
  function toggle(channel: 'inbox' | 'telegram', kind: string, on: boolean) {
    if (!prefs) return;
    setDraft({ ...prefs, [channel]: on ? [...prefs[channel], kind] : prefs[channel].filter((value) => value !== kind) });
  }
  const selected = (kind: string) => prefs?.inbox.includes(kind) || prefs?.telegram.includes(kind);
  const schedule = selected('report.daily') || selected('backup.local');
  const action = draft && <button type="button" disabled={save.isPending || !draft.reportAt}
    onClick={() => save.mutate(draft)}>{t('pages.settings.save')}</button>;
  return <ManagementMobilePage title={t('velaNotifications.settings')} actions={action}>
    {query.isPending && <PanelLoading />}
    {query.isError && <LoadError retry={() => void query.refetch()} />}
    {prefs && <>
      <ClientMobileGroup>
        <div className="vela-notice-setting">
          <NoticeIcon kind="telegram" />
          <div className="vela-notice-copy"><strong>Telegram</strong>
            <span>{t(configured ? 'velaNotifications.configured' : 'velaNotifications.unconfigured')}</span>
          </div>
        </div>
        <Link className="vela-notice-setting vela-notice-inbox-link" to="/notifications"
          state={{ panelBackTo: '/notifications/settings' } satisfies PanelBackState}><span className="vela-notice-type">
            <NoticeIcon kind="telegram" />{t('velaNotifications.inbox')}
          </span><RightOutlined aria-hidden /></Link>
      </ClientMobileGroup>
      {save.isError && <p role="alert">{t('velaNotifications.saveError')}</p>}
      {groups.map(([name, kinds]) => (
        <ClientMobileGroup key={name} title={t(`velaNotifications.groups.${name}`)}>
          <div className="vela-notice-setting vela-notice-channels" aria-hidden>
            <span>{t('velaNotifications.event')}</span><span>{t('velaNotifications.inbox')}</span><span>Telegram</span>
          </div>
          {kinds.map((kind) => {
            const title = t(`velaNotifications.events.${kind.replace('.', '_')}`);
            return <div className="vela-notice-setting vela-notice-channels" key={kind}>
              <span className="vela-notice-type"><NoticeIcon kind={kind} />{title}</span>
              <div><Switch aria-label={`${title} · ${t('velaNotifications.inbox')}`}
                checked={prefs.inbox.includes(kind)} disabled={save.isPending} onChange={(on) => toggle('inbox', kind, on)} /></div>
              <div><Switch aria-label={`${title} · Telegram`} checked={prefs.telegram.includes(kind)}
                disabled={!configured || save.isPending} onChange={(on) => toggle('telegram', kind, on)} /></div>
            </div>;
          })}
        </ClientMobileGroup>
      ))}
      {(selected('cpu.high') || selected('memory.high') || schedule) && <ClientMobileGroup title={t('velaNotifications.rules')}>
        {(['cpu', 'memory'] as const).filter((metric) => selected(`${metric}.high`)).map((metric) => (
          <label className="vela-notice-setting" key={metric}>
            <span>{t(`velaNotifications.${metric}Threshold`)}</span>
            <InputNumber min={1} max={100} value={prefs[metric]} suffix="%" inputMode="numeric"
              disabled={save.isPending} onChange={(value) => {
                if (typeof value === 'number') setDraft({ ...prefs, [metric]: Math.max(1, Math.min(100, Math.round(value))) });
              }} />
          </label>
        ))}
        {schedule && <label className="vela-notice-setting">
          <span>{t('velaNotifications.schedule')}</span>
          <Input type="time" value={prefs.reportAt} disabled={save.isPending}
            onChange={(event) => setDraft({ ...prefs, reportAt: event.target.value })} />
        </label>}
      </ClientMobileGroup>}
    </>}
  </ManagementMobilePage>;
}

export default function NotificationPage() {
  const { isMobile } = useMediaQuery();
  const { pathname } = useLocation();
  const { id } = useParams();
  return <div className="vela-management-layout vela-notifications">
    {!isMobile && <AppSidebar />}
    <main className="content-area">
      {pathname.endsWith('/settings') ? <Settings /> :
        id && /^[1-9][0-9]{0,15}$/.test(id) ? <Detail key={id} id={id} /> : <Inbox />}
    </main>
  </div>;
}

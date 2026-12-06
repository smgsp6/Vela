import { useState } from 'react';
import { Popconfirm } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ClockCircleOutlined, CheckCircleOutlined, GlobalOutlined } from '@ant-design/icons';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import FormSelect from '@/components/form/FormSelect';
import AppSidebar from '@/layouts/AppSidebar';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { HttpUtil } from '@/utils';
import './SystemClockPage.css';

interface ClockStatus {
  serverTime: string;
  timezone: string;
  ntp: boolean;
  synchronized: boolean;
  canNtp: boolean;
  available: boolean;
  canChange: boolean;
  velaAutostart: string;
}

type ClockAction = { action: 'enable_ntp' } | { action: 'set_timezone'; timezone: string };
const endpoint = '/panel/api/server/velaClock';
const key = ['vela-clock'];
const commonZones = ['Asia/Shanghai', 'Etc/UTC', 'Asia/Hong_Kong', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles'];

async function readClock(signal: AbortSignal) {
  const result = await HttpUtil.get<ClockStatus>(endpoint, undefined, { silent: true, signal });
  if (!result?.success || !result.obj) throw new Error('Clock query failed');
  return result.obj;
}

async function changeClock(action: ClockAction) {
  const result = await HttpUtil.post<ClockStatus>(endpoint, action, { silent: true });
  if (!result?.success || !result.obj) throw new Error('Clock change failed');
  return result.obj;
}

export default function SystemClockPage() {
  const { isMobile } = useMediaQuery();
  const { t } = useTranslation();
  const client = useQueryClient();
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => readClock(signal), refetchInterval: 5000, retry: false });
  const change = useMutation({
    mutationFn: changeClock,
    onMutate: () => client.cancelQueries({ queryKey: key }),
    onSuccess: (result, request) => {
      client.setQueryData(key, result);
      if (request.action === 'set_timezone') setZone(undefined);
    },
  });
  const [zone, setZone] = useState<string>();
  const clock = query.data;
  const zones = Array.from(new Set([
    ...commonZones, ...(clock?.timezone ? [clock.timezone] : []), ...(Intl.supportedValuesOf?.('timeZone') ?? []),
  ]));
  const status = (value: boolean | undefined) => value == null ? '—' : value ? t('enable') : t('disabled');
  const format = (value: string, timeZone: string) => {
    try {
      return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium', timeZone }).format(new Date(value));
    } catch {
      return value;
    }
  };
  const canEdit = !!clock?.available && clock.canChange && !change.isPending;
  const save = <Popconfirm title={t('velaClock.confirm', { zone })} okText={t('confirm')} cancelText={t('cancel')}
    onConfirm={() => { if (zone) return change.mutateAsync({ action: 'set_timezone', timezone: zone }).catch(() => undefined); }}>
    <button type="button" className="vela-clock-save"
      disabled={!canEdit || !zone || zone === clock?.timezone}>{t('save')}</button>
  </Popconfirm>;
  return <div className="vela-management-layout vela-clock-layout">
    {!isMobile && <AppSidebar />}
    <main className="content-area vela-management-page">
      <ManagementMobilePage title={t('velaClock.title')} backTo="/more" actions={save}>
        <ClientMobileGroup>
          <dl className="vela-clock-rows">
            <div><dt><ClockCircleOutlined aria-hidden />{t('velaClock.serverTime')}</dt><dd>{clock ? format(clock.serverTime, clock.timezone) : '—'}</dd></div>
            <div><dt><GlobalOutlined aria-hidden />{t('velaClock.timezone')}</dt><dd>{clock?.timezone || '—'}</dd></div>
            <div><dt><ClockCircleOutlined aria-hidden />{t('velaClock.beijing')}</dt><dd>{clock ? format(clock.serverTime, 'Asia/Shanghai') : '—'}</dd></div>
            <div><dt><CheckCircleOutlined aria-hidden />{t('velaClock.auto')}</dt><dd>{status(clock?.available ? clock.ntp : undefined)}</dd></div>
            <div><dt><CheckCircleOutlined aria-hidden />{t('velaClock.status')}</dt><dd>{clock?.available ? t(clock.synchronized ? 'velaClock.synced' : 'velaClock.unsynced') : '—'}</dd></div>
            <div><dt><CheckCircleOutlined aria-hidden />{t('velaClock.startup')}</dt><dd>{status(clock?.velaAutostart ? clock.velaAutostart === 'enabled' : undefined)}</dd></div>
          </dl>
        </ClientMobileGroup>
        {(query.isError || change.isError) && <p role="alert" className="vela-clock-status">{t('somethingWentWrong')}</p>}
        <ClientMobileGroup>
          {clock?.available && clock.canChange && clock.canNtp && !clock.ntp && (
            <ClientMobileEntry icon={<ClockCircleOutlined />} next={false} disabled={change.isPending}
              onClick={() => change.mutate({ action: 'enable_ntp' })}>{t('velaClock.enable')}</ClientMobileEntry>
          )}
          <div className="vela-clock-controls">
            <label id="vela-clock-timezone-label">{t('velaClock.timezone')}</label>
            <FormSelect<string> showSearch presentation="sheet" aria-labelledby="vela-clock-timezone-label"
              value={zone ?? clock?.timezone} onChange={setZone}
              options={zones.map((name) => ({ value: name, label: name === 'Asia/Shanghai' ? `${t('velaClock.beijing')} · ${name}` : name }))}
              disabled={!canEdit} />
          </div>
        </ClientMobileGroup>
      </ManagementMobilePage>
    </main>
  </div>;
}

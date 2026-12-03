import { Button, Card, ConfigProvider, Layout } from 'antd';
import { DashboardOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import { ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import PanelLoading from '@/components/feedback/PanelLoading';
import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import AppSidebar from '@/layouts/AppSidebar';
import { HttpUtil } from '@/utils';

interface BBRStatus {
  algorithm: string;
  available: boolean;
  enabled: boolean;
  persisted: boolean;
}

const address = '/panel/api/server/velaBbr';
const statusKey = ['server', 'velaBbr'];

async function loadStatus() {
  const result = await HttpUtil.get<BBRStatus>(address, undefined, { silent: true });
  if (!result?.success || !result.obj) throw new Error('bbr-status');
  return result.obj;
}

async function enableAndSave() {
  const result = await HttpUtil.post<BBRStatus>(address, undefined, { silent: true });
  if (!result?.success || !result.obj?.enabled || !result.obj.persisted) throw new Error('bbr-save');
  return result.obj;
}

function BbrSettings() {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const cache = useQueryClient();
  const status = useQuery({ queryKey: statusKey, queryFn: loadStatus, retry: false });
  const save = useMutation({
    mutationFn: enableAndSave,
    onSuccess: (state) => cache.setQueryData(statusKey, state),
    onError: () => cache.invalidateQueries({ queryKey: statusKey, exact: true }),
  });

  const state = status.data;
  const title = t('velaBbr.title');
  let action;
  let content;

  if (status.isPending) {
    content = <PanelLoading />;
  } else if (!state) {
    content = <ClientMobileGroup>
      <ClientMobileValue label={t('velaBbr.status')}>
        <span role="alert">{t('velaBbr.readError')}</span>
      </ClientMobileValue>
    </ClientMobileGroup>;
    action = { text: t('refresh'), busy: status.isFetching, run: () => void status.refetch() };
  } else {
    const statusText = !state.available ? t('velaBbr.unavailable')
      : state.enabled ? t('velaBbr.enabled') : t('velaBbr.disabled');
    const activationFailed = save.isError && !state.enabled;
    const persistenceFailed = save.isError && state.enabled && !state.persisted;
    content = <>
      <ClientMobileGroup>
        <ClientMobileValue label={t('velaBbr.status')}>
          <span role={activationFailed ? 'alert' : undefined}>
            {activationFailed ? t('velaBbr.enableError') : statusText}
          </span>
        </ClientMobileValue>
        <ClientMobileValue label={t('velaBbr.algorithm')}>{state.algorithm || t('none')}</ClientMobileValue>
        <ClientMobileValue label={t('velaBbr.onBoot')}>
          <span role={persistenceFailed ? 'alert' : undefined}>
            {persistenceFailed ? t('velaBbr.persistError') : t(state.persisted ? 'velaBbr.saved' : 'velaBbr.unsaved')}
          </span>
        </ClientMobileValue>
      </ClientMobileGroup>
      <p className="vela-management-note">{t('velaBbr.help')}</p>
    </>;
    if (state.available && !(state.enabled && state.persisted)) {
      action = {
        text: t(state.enabled ? 'velaBbr.persist' : 'velaBbr.enable'),
        busy: save.isPending,
        run: () => save.mutate(),
      };
    }
  }

  if (isMobile) {
    return <div className="vela-management-layout">
      <main className="content-area vela-management-page">
        <ManagementMobilePage title={title} actions={action && (
          <button type="button" onClick={action.run} disabled={action.busy} aria-busy={action.busy}>
            {state && <DashboardOutlined aria-hidden />}{action.text}
          </button>
        )}>
          {content}
        </ManagementMobilePage>
      </main>
    </div>;
  }

  return <Card title={title}>
    {content}
    {action && <Button type="primary" onClick={action.run} loading={action.busy}>{action.text}</Button>}
  </Card>;
}

export default function BBRPage() {
  const { isMobile } = useMediaQuery();
  const { antdThemeConfig } = useTheme();

  if (isMobile) return <BbrSettings />;
  return <ConfigProvider theme={antdThemeConfig}>
    <Layout className="vela-management-layout">
      <AppSidebar />
      <Layout className="content-shell">
        <Layout.Content className="content-area"><BbrSettings /></Layout.Content>
      </Layout>
    </Layout>
  </ConfigProvider>;
}

import { Alert, Button, Card, ConfigProvider, Layout } from 'antd';
import { DashboardOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import PanelLoading from '@/components/feedback/PanelLoading';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import '@/components/ManagementMobile.css';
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

const endpoint = '/panel/api/server/velaBbr';
const queryKey = ['server', 'velaBbr'];

export default function BBRPage() {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const { antdThemeConfig } = useTheme();
  const client = useQueryClient();
  const status = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await HttpUtil.get<BBRStatus>(endpoint, undefined, { silent: true });
      if (!response?.success || !response.obj) throw new Error();
      return response.obj;
    },
    retry: false,
  });
  const enable = useMutation({
    mutationFn: async () => {
      const response = await HttpUtil.post<BBRStatus>(endpoint, undefined, { silent: true });
      if (!response?.success || !response.obj?.enabled) {
        throw new Error(response?.msg || t('velaBbr.enableError'));
      }
      return response.obj;
    },
    onSuccess: (data) => client.setQueryData(queryKey, data),
  });
  const state = status.data;
  const message = status.isError ? t('velaBbr.readError') : enable.error?.message;
  const title = t('velaBbr.title');
  const actionLabel = !state?.enabled ? t('velaBbr.enable') : t('velaBbr.persist');
  const canApply = !!state?.available && !(state.enabled && state.persisted);
  const details = state && (
    <ClientMobileGroup>
      <ClientMobileValue label={t('velaBbr.status')}>
        {t(state.enabled ? 'velaBbr.enabled' : state.available ? 'velaBbr.disabled' : 'velaBbr.unavailable')}
      </ClientMobileValue>
      {state.algorithm && <ClientMobileValue label={t('velaBbr.algorithm')}>{state.algorithm}</ClientMobileValue>}
      {state.enabled && <ClientMobileValue label={t('velaBbr.onBoot')}>
        {t(state.persisted ? 'velaBbr.saved' : 'velaBbr.unsaved')}
      </ClientMobileValue>}
    </ClientMobileGroup>
  );

  function apply() {
    if (canApply && !enable.isPending) enable.mutate();
  }

  if (isMobile) {
    const action = canApply && <button type="button" disabled={enable.isPending}
      aria-busy={enable.isPending || undefined} onClick={apply}>
      <DashboardOutlined aria-hidden />{actionLabel}
    </button>;
    return <div className="vela-management-layout"><main className="content-area vela-management-page">
      <ManagementMobilePage title={title} actions={action}>
        {status.isPending && <PanelLoading />}
        {details}
        <p className="vela-management-note">{t('velaBbr.help')}</p>
        {message && <p className="vela-management-note" role="alert">{message}</p>}
        {status.isError && <button type="button" className="vela-mobile-panel-back"
          onClick={() => void status.refetch()}>{t('refresh')}</button>}
      </ManagementMobilePage>
    </main></div>;
  }

  return <ConfigProvider theme={antdThemeConfig}><Layout className="vela-management-layout">
    <AppSidebar />
    <Layout className="content-shell"><Layout.Content className="content-area">
      <Card title={title}>
        {status.isPending && <PanelLoading />}
        {details}
        <p>{t('velaBbr.help')}</p>
        {message && <Alert type="error" title={message} />}
        {status.isError && <Button onClick={() => void status.refetch()}>{t('refresh')}</Button>}
        {canApply && <Button type="primary" loading={enable.isPending} onClick={apply}>{actionLabel}</Button>}
      </Card>
    </Layout.Content></Layout>
  </Layout></ConfigProvider>;
}

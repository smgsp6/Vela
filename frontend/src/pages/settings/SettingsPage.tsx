import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  FloatButton,
  Layout,
  Modal,
  Row,
  Result,
  Space,
  Spin,
  message,
} from 'antd';

import { HttpUtil, PromiseUtil } from '@/utils';
import { setMessageInstance } from '@/utils/messageBus';
import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAllSettings } from '@/api/queries/useAllSettings';
import { AllSettingSchema } from '@/schemas/setting';
import { PanelRestartSchema } from '@/generated/zod';
import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import MobileSettings from '@/components/form/MobileSettings';
import AppSidebar from '@/layouts/AppSidebar';
import PanelLoading from '@/components/feedback/PanelLoading';
import GeneralTab from './GeneralTab';
import SecurityTab from './SecurityTab';
import EmailTab from './EmailTab';
import DiscordTab from './DiscordTab';
import WechatTab from './WechatTab';
import SubscriptionGeneralTab from './SubscriptionGeneralTab';
import SubscriptionFormatsTab from './SubscriptionFormatsTab';
import SubscriptionBalancersTab from './SubscriptionBalancersTab';
import { panelUrlAfterRestart } from './restart-url';
import './SettingsPage.css';

interface ApiMsg {
  success?: boolean;
  obj?: unknown;
}

const sectionLabels: Record<string, string> = {
  general: 'pages.settings.panelSettings',
  security: 'pages.settings.securitySettings',
  email: 'pages.settings.emailSettings',
  discord: 'pages.settings.discordSettings',
  wechat: 'pages.settings.wechatSettings',
  subscription: 'pages.settings.subSettings',
  'subscription-formats': 'menu.subFormats',
  'subscription-balancers': 'pages.settings.subBalancers.menu',
};
const tabSlugs = Object.keys(sectionLabels);

function scrollTarget() {
  return document.getElementById('content-layout') as HTMLElement;
}

export default function SettingsPage() {
  const { t } = useTranslation();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { isMobile } = useMediaQuery();
  const [modal, modalContextHolder] = Modal.useModal();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { confirm, dialog: mobileConfirmation } = useInboundConfirmation(isMobile, modal, messageApi, true);

  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const {
    allSetting,
    updateSetting,
    fetched,
    fetchError,
    refetch,
    spinning,
    setSpinning,
    panelAccessChanged,
    saveDisabled,
    saveAll,
    savePayload,
  } = useAllSettings();

  const [restartPending, setRestartPending] = useState(false);
  const [alertVisible, setAlertVisible] = useState(true);
  const location = useLocation();
  const slug = location.hash.replace(/^#/, '');
  const activeSlug = tabSlugs.includes(slug) ? slug : 'general';

  async function onSave() {
    const result = AllSettingSchema.safeParse(allSetting);
    if (!result.success) {
      const issue = result.error.issues[0];
      const fieldPath = issue?.path.join('.') ?? 'value';
      const msgKey = issue?.message ?? 'somethingWentWrong';
      messageApi.error(`${fieldPath}: ${t(msgKey, { defaultValue: msgKey })}`);
      return;
    }
    async function persist() {
      const resultMessage = await saveAll();
      if (resultMessage?.success) setRestartPending(true);
    }

    if (isMobile && panelAccessChanged) {
      confirm({
        title: t('appearance.panelAccess', { defaultValue: 'Advanced panel access' }),
        content: t('appearance.panelAccessHint', {
          defaultValue: 'Changing these settings can interrupt access from Telegram.',
        }),
        okText: t('pages.settings.save'),
        cancelText: t('cancel'),
        onOk: persist,
      });
      return;
    }
    await persist();
  }

  function restartPanel() {
    confirm({
      title: t('pages.settings.restartPanel'),
      content: t('pages.settings.restartPanelDesc'),
      okText: t('pages.settings.restartPanel'),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk: async () => {
        setSpinning(true);
        try {
          const msg = (await HttpUtil.post('/panel/api/setting/restartPanel')) as ApiMsg;
          if (!msg?.success) return;
          const restart = PanelRestartSchema.safeParse(msg.obj);
          const target = panelUrlAfterRestart(window.location.href, restart.data, allSetting);
          await PromiseUtil.waitForPanel(target);
          window.location.replace(target);
        } finally {
          setSpinning(false);
        }
      },
    });
  }

  const confAlerts = useMemo<string[]>(() => {
    const out: string[] = [];
    if (window.location.protocol !== 'https:') {
      out.push(t('pages.settings.warnHttp'));
    }
    if (allSetting.webPort === 2053) {
      out.push(t('pages.settings.warnDefaultPort'));
    }
    const segs = window.location.pathname.split('/').length < 4;
    if (segs && allSetting.webBasePath === '/') {
      out.push(t('pages.settings.warnDefaultBasePath'));
    }
    if (allSetting.subEnable) {
      let subPath = allSetting.subPath;
      if (allSetting.subURI) {
        try {
          subPath = new URL(allSetting.subURI).pathname;
        } catch {
          /* noop */
        }
      }
      if (subPath === '/sub/') {
        out.push(t('pages.settings.warnDefaultSubPath'));
      }
    }
    if (allSetting.subJsonEnable) {
      let p = allSetting.subJsonPath;
      if (allSetting.subJsonURI) {
        try {
          p = new URL(allSetting.subJsonURI).pathname;
        } catch {
          /* noop */
        }
      }
      if (p === '/json/') {
        out.push(t('pages.settings.warnDefaultJsonPath'));
      }
    }
    return out;
  }, [allSetting, t]);

  const pageClass = useMemo(() => {
    const classes = ['settings-page'];
    if (isDark) classes.push('is-dark');
    if (isUltra) classes.push('is-ultra');
    return classes.join(' ');
  }, [isDark, isUltra]);

  const categoryBody = useMemo(() => {
    switch (activeSlug) {
      case 'security':
        return <SecurityTab allSetting={allSetting} updateSetting={updateSetting} />;
      case 'email':
        return <EmailTab allSetting={allSetting} updateSetting={updateSetting} />;
      case 'discord':
        return <DiscordTab allSetting={allSetting} updateSetting={updateSetting} />;
      case 'wechat':
        return (
          <WechatTab
            allSetting={allSetting}
            updateSetting={updateSetting}
            hasPendingChanges={!saveDisabled}
          />
        );
      case 'subscription':
        return <SubscriptionGeneralTab allSetting={allSetting} updateSetting={updateSetting} />;
      case 'subscription-formats':
        return <SubscriptionFormatsTab allSetting={allSetting} updateSetting={updateSetting} />;
      case 'subscription-balancers':
        return <SubscriptionBalancersTab allSetting={allSetting} updateSetting={updateSetting} />;
      default:
        return <GeneralTab allSetting={allSetting} updateSetting={updateSetting} />;
    }
  }, [activeSlug, allSetting, updateSetting, savePayload, saveDisabled]);

  const securityWarning =
    confAlerts.length > 0 && alertVisible ? (
      <Alert
        type="error"
        showIcon
        closable={{ onClose: () => setAlertVisible(false) }}
        className="conf-alert"
        title={t('pages.settings.securityWarnings')}
        description={
          <>
            <b>{t('pages.settings.panelExposed')}</b>
            <ul>
              {confAlerts.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
          </>
        }
      />
    ) : null;

  if (slug === 'telegram') return <Navigate to="/notifications/settings" replace state={location.state} />;

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      {modalContextHolder}
      {mobileConfirmation}
      <Layout className={pageClass}>
        {!isMobile && <AppSidebar />}

        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            <Spin
              aria-live="off"
              spinning={spinning || (!isMobile && !fetched && !fetchError)}
              delay={200}
              description={t('loading')}
              size="large"
            >
              {!fetched && fetchError ? (
                <Result
                  status="error"
                  title={t('somethingWentWrong')}
                  extra={<Button onClick={() => void refetch()}>{t('refresh')}</Button>}
                />
              ) : !fetched ? (
                isMobile ? (
                  <PanelLoading />
                ) : (
                  <div className="loading-spacer" />
                )
              ) : (
                <>
                  {!isMobile && securityWarning}

                  {isMobile ? (
                    <MobileSettings
                      label={t('menu.settings')}
                      activeKey={activeSlug}
                      index={!slug}
                      banner={securityWarning}
                      backTo={slug && location.state?.panelBackTo !== '/more' ? '/settings' : '/more'}
                      sections={tabSlugs
                        .filter(
                          (key) =>
                            key === activeSlug ||
                            (key === 'subscription-formats'
                              ? allSetting.subJsonEnable || allSetting.subClashEnable
                              : key === 'subscription-balancers'
                                ? allSetting.subJsonEnable
                                : true),
                        )
                        .map((key) => ({
                          key,
                          label: t(key === 'general' ? 'velaPanelSettings.system' : sectionLabels[key]),
                          to: `/settings#${key}`,
                        }))}
                      saveLabel={t('pages.settings.save')}
                      saveDisabled={saveDisabled}
                      saving={spinning}
                      onSave={onSave}
                      notice={t('pages.settings.infoDesc')}
                      action={
                        saveDisabled && (!slug || restartPending) ? (
                          <Button danger onClick={restartPanel}>
                            {t('pages.settings.restartPanel')}
                          </Button>
                        ) : undefined
                      }
                    >
                      {categoryBody}
                    </MobileSettings>
                  ) : (
                    <Row gutter={[isMobile ? 12 : 16, 12]}>
                      <Col span={24}>
                        <Card hoverable>
                          <Row className="header-row">
                            <Col xs={24} sm={10} className="header-actions">
                              <Space>
                                <Button type="primary" disabled={saveDisabled} onClick={onSave}>
                                  {t('pages.settings.save')}
                                </Button>
                                <Button
                                  type="primary"
                                  danger
                                  disabled={!saveDisabled}
                                  onClick={restartPanel}
                                >
                                  {t('pages.settings.restartPanel')}
                                </Button>
                              </Space>
                            </Col>
                            <Col xs={24} sm={14} className="header-info">
                              <FloatButton.BackTop target={scrollTarget} visibilityHeight={200} />
                              <Alert type="info" showIcon title={t('pages.settings.infoDesc')} />
                            </Col>
                          </Row>
                        </Card>
                      </Col>

                      <Col span={24}>
                        <Card hoverable>{categoryBody}</Card>
                      </Col>
                    </Row>
                  )}
                </>
              )}
            </Spin>
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}

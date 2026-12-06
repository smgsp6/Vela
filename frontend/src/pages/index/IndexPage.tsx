import PanelLoading from '@/components/feedback/PanelLoading';
import { lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, ConfigProvider, Layout, Modal, Result, Spin, Tooltip, message } from 'antd';
import {
  CopyOutlined,
  CloudDownloadOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  HddOutlined,
  InfoCircleOutlined,
  SwapOutlined,
} from '@ant-design/icons';

import { HttpUtil, CPUFormatter, SizeFormatter, ClipboardManager, FileManager } from '@/utils';
import {
  USAGE_CRIT_COLOR,
  USAGE_CRIT_PERCENT,
  USAGE_WARN_COLOR,
  USAGE_WARN_PERCENT,
} from '@/models/status';
import { useTheme } from '@/hooks/useTheme';
import { useOverviewResourcesQuery, useStatusQuery } from '@/api/queries/useStatusQuery';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import AppSidebar from '@/layouts/AppSidebar';
import { LazyMount } from '@/components/utility';
import { setMessageInstance } from '@/utils/messageBus';
import OverviewActionBar from './OverviewActionBar';
import OverviewDialogFooter from './OverviewDialogFooter';
import VitalTile from './VitalTile';
import ThroughputCard from './ThroughputCard';
import ConnectionsCard from './ConnectionsCard';
import SystemStrip from './SystemStrip';
import { mean, peak, useOverviewHistory } from './useOverviewHistory';
import type { OverviewRange } from './OverviewRangeSelect';
import type { PanelUpdateInfo } from './PanelUpdateModal';
const JsonEditor = lazy(() => import('@/components/form/JsonEditor'));
const PanelUpdateModal = lazy(() => import('./PanelUpdateModal'));
const LogModal = lazy(() => import('./LogModal'));
const BackupModal = lazy(() => import('./BackupModal'));
const SystemHistoryModal = lazy(() => import('./SystemHistoryModal'));
const XrayMetricsModal = lazy(() => import('./XrayMetricsModal'));
const XrayLogModal = lazy(() => import('./XrayLogModal'));
const AmneziaWGLogModal = lazy(() => import('./AmneziaWGLogModal'));
const VersionModal = lazy(() => import('./VersionModal'));
import './IndexPage.css';

function metricFoot(label: string, value: string) {
  return (
    <>
      <span>{label}</span>
      <bdi>{value}</bdi>
    </>
  );
}

export default function IndexPage() {
  const { t } = useTranslation();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { status, fetched, fetchError, refresh } = useStatusQuery();
  const { isMobile } = useMediaQuery();
  const { data: resources = status } = useOverviewResourcesQuery(isMobile);
  const loadCapacity = status.logicalPro > 0 ? status.logicalPro : status.cpuCores;
  const cpuDetails = (
    <>
      <div className="ov-cpu-detail">
        {(
          [
            ['system', 'cpuSystem', resources.cpuDetail?.system],
            ['user', 'cpuUser', resources.cpuDetail?.user],
            ['steal', 'cpuSteal', resources.cpuSteal],
            ['wait', 'cpuWait', resources.cpuDetail?.ioWait],
          ] as const
        ).map(([key, label, value]) => (
          <div className="ov-cpu-detail-item" key={key} data-cpu-part={key}>
            <i className="ov-cpu-key" aria-hidden />
            <span className="ov-cpu-detail-label">
              {t(`appearance.${label}`)}
              {key === 'user' && (
                <Tooltip title={t('appearance.cpuUserHint')} trigger={['hover', 'focus', 'click']}>
                  <button type="button" aria-label={t('appearance.cpuUserHint')}>
                    <InfoCircleOutlined aria-hidden />
                  </button>
                </Tooltip>
              )}
            </span>
            <strong>{value === undefined ? '—' : `${Math.round(value)}%`}</strong>
          </div>
        ))}
      </div>
      {!!resources.cpuDetail?.rows?.length && (
        <div className="ov-cpu-rows" aria-hidden>
          {resources.cpuDetail.rows.map((row, rowIndex) => {
            const categories = ['system', 'user', 'steal', 'wait'] as const;
            const cellCount = 34;
            let idealEnd = 0;
            let assignedEnd = 0;
            const bounds = row.map((share, index) => {
              idealEnd += (share * cellCount) / 100;
              if (share > 0) {
                const following = row.slice(index + 1).filter((value) => value > 0).length;
                // Keep one cell for this category and each remaining nonzero category.
                assignedEnd = Math.min(
                  cellCount - following,
                  Math.max(assignedEnd + 1, Math.round(idealEnd)),
                );
              }
              return assignedEnd;
            });
            return (
              <div className="ov-cpu-row" key={rowIndex}>
                {Array.from({ length: cellCount }, (_, index) => (
                  <i
                    key={index}
                    data-cpu-part={categories[bounds.findIndex((end) => index < end)]}
                  />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
  const [messageApi, messageContextHolder] = message.useMessage();
  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const [accessLogEnable, setAccessLogEnable] = useState(false);
  const [devChannelEnable, setDevChannelEnable] = useState(false);
  const [panelUpdateInfo, setPanelUpdateInfo] = useState<PanelUpdateInfo>({
    currentVersion: '',
    latestVersion: '',
    updateAvailable: false,
  });

  const basePath = window.X_UI_BASE_PATH || '';

  const [showIp, setShowIp] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [panelUpdateOpen, setPanelUpdateOpen] = useState(false);
  const [sysHistoryOpen, setSysHistoryOpen] = useState(false);
  const [xrayMetricsOpen, setXrayMetricsOpen] = useState(false);
  const [xrayLogsOpen, setXrayLogsOpen] = useState(false);
  const [amneziawgLogsOpen, setAmneziawgLogsOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [configTextOpen, setConfigTextOpen] = useState(false);
  const [configText, setConfigText] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingTip, setLoadingTip] = useState(t('loading'));

  const [historyRange, setHistoryRange] = useState<OverviewRange>(2);
  const history = useOverviewHistory(status, fetched && !fetchError, historyRange);

  useEffect(() => {
    HttpUtil.post<{ accessLogEnable?: boolean; devChannelEnable?: boolean }>(
      '/panel/api/setting/defaultSettings',
    ).then((msg) => {
      if (msg?.success && msg.obj) {
        setAccessLogEnable(!!msg.obj.accessLogEnable);
        setDevChannelEnable(!!msg.obj.devChannelEnable);
      }
    });
    HttpUtil.get<PanelUpdateInfo>('/panel/api/server/getPanelUpdateInfo').then((msg) => {
      if (msg?.success && msg.obj) setPanelUpdateInfo(msg.obj);
    });
  }, []);

  const displayVersion = useMemo(
    () => window.X_UI_CUR_VER || panelUpdateInfo.currentVersion || '?',
    [panelUpdateInfo.currentVersion],
  );

  const setBusy = useCallback(({ busy, tip }: { busy: boolean; tip?: string }) => {
    setLoading(busy);
    if (tip) setLoadingTip(tip);
  }, []);

  const stopXray = useCallback(async (quiet = false) => {
    const result = await HttpUtil.post('/panel/api/server/stopXrayService', undefined, {
      silent: quiet,
    });
    const refreshing = refresh();
    if (!quiet) await refreshing;
    return result.success;
  }, [refresh]);

  const restartXray = useCallback(async (quiet = false) => {
    const result = await HttpUtil.post('/panel/api/server/restartXrayService', undefined, {
      silent: quiet,
    });
    const refreshing = refresh();
    if (!quiet) await refreshing;
    return result.success;
  }, [refresh]);

  async function handleChannelChange(dev: boolean) {
    const res = await HttpUtil.post('/panel/api/server/setUpdateChannel', { dev });
    if (!res?.success) return;
    setDevChannelEnable(dev);
    const msg = await HttpUtil.get<PanelUpdateInfo>('/panel/api/server/getPanelUpdateInfo');
    if (msg?.success && msg.obj) setPanelUpdateInfo(msg.obj);
  }

  async function openConfig() {
    setLoading(true);
    try {
      const msg = await HttpUtil.get('/panel/api/server/getConfigJson');
      if (!msg?.success) return;
      setConfigText(JSON.stringify(msg.obj, null, 2));
      setConfigTextOpen(true);
    } finally {
      setLoading(false);
    }
  }

  async function copyConfig() {
    const ok = await ClipboardManager.copyText(configText || '');
    if (ok) messageApi.success(t('copied'));
  }

  function downloadConfig() {
    FileManager.downloadTextFile(configText, 'config.json');
  }

  const pageClass = `index-page ${isDark ? 'is-dark' : ''} ${isUltra ? 'is-ultra' : ''}`.trim();
  const totalDisk = status.disk.total;
  const freeDisk = Math.max(0, totalDisk - status.disk.current);

  const health = useMemo(() => {
    const items = [
      { name: t('pages.index.cpu'), value: status.cpu.percent },
      { name: t('pages.index.memory'), value: status.mem.percent },
      { name: t('pages.index.swap'), value: status.swap.percent },
      { name: t('pages.index.storage'), value: status.disk.percent },
    ];
    const list = (xs: typeof items) => xs.map((i) => `${i.name} ${i.value.toFixed(0)}%`).join(', ');
    const crit = items.filter((i) => i.value >= USAGE_CRIT_PERCENT);
    if (crit.length)
      return {
        text: t('pages.index.healthCritical', { list: list(crit) }),
        color: USAGE_CRIT_COLOR,
      };
    const warm = items.filter((i) => i.value >= USAGE_WARN_PERCENT);
    if (warm.length)
      return { text: t('pages.index.healthWarm', { list: list(warm) }), color: USAGE_WARN_COLOR };
    return null;
  }, [status, t]);

  const desktopVitals = !isMobile && (
    <div>
      {(resources.cpuDetail || resources.cpuSteal !== undefined) && cpuDetails}
      <div className="ov-vitals">
        <VitalTile
          icon={<DashboardOutlined aria-hidden />}
          label={t('pages.index.cpu')}
          available={status.metricAvailable('cpu')}
          percent={status.cpu.percent}
          statusColor={status.cpu.color}
          detail={
            status.resourceScope === 'container'
              ? `${status.logicalPro} vCPU`
              : `${CPUFormatter.cpuCoreFormat(status.cpuCores)} / ${status.logicalPro}T · ${CPUFormatter.cpuSpeedFormat(status.cpuSpeedMhz)}`
          }
          footLeft={metricFoot(t('pages.index.avg'), `${mean(history.series.cpu).toFixed(0)}%`)}
          footRight={metricFoot(t('pages.index.peak'), `${peak(history.series.cpu).toFixed(0)}%`)}
          data={history.series.cpu}
          isMobile={isMobile}
          range={historyRange}
          onRangeChange={setHistoryRange}
        />
        <VitalTile
          icon={<DatabaseOutlined aria-hidden />}
          label={t('pages.index.memory')}
          percent={status.mem.percent}
          statusColor={status.mem.color}
          detail={`${SizeFormatter.sizeFormat(status.mem.current)} / ${SizeFormatter.sizeFormat(status.mem.total)}`}
          footLeft={metricFoot(t('pages.index.avg'), `${mean(history.series.mem).toFixed(0)}%`)}
          footRight={metricFoot(t('pages.index.peak'), `${peak(history.series.mem).toFixed(0)}%`)}
          data={history.series.mem}
          isMobile={isMobile}
          range={historyRange}
          onRangeChange={setHistoryRange}
        />
        <VitalTile
          icon={<SwapOutlined aria-hidden />}
          label={t('pages.index.swap')}
          available={status.metricAvailable('swap')}
          percent={status.swap.percent}
          statusColor={status.swap.color}
          detail={`${SizeFormatter.sizeFormat(status.swap.current)} / ${SizeFormatter.sizeFormat(status.swap.total)}`}
          footLeft={metricFoot(t('pages.index.avg'), `${mean(history.series.swap).toFixed(1)}%`)}
          footRight={metricFoot(t('pages.index.peak'), `${peak(history.series.swap).toFixed(0)}%`)}
          data={history.series.swap}
          isMobile={isMobile}
          range={historyRange}
          onRangeChange={setHistoryRange}
        />
        <VitalTile
          icon={<HddOutlined aria-hidden />}
          label={t('pages.index.storage')}
          percent={status.disk.percent}
          statusColor={status.disk.color}
          detail={`${SizeFormatter.sizeFormat(status.disk.current)} / ${SizeFormatter.sizeFormat(totalDisk)}`}
          footLeft={metricFoot(t('pages.index.free'), SizeFormatter.sizeFormat(freeDisk))}
          footRight={metricFoot(
            t('pages.index.avg'),
            `${mean(history.series.diskUsage).toFixed(1)}%`,
          )}
          data={history.series.diskUsage}
          isMobile={isMobile}
          range={historyRange}
          onRangeChange={setHistoryRange}
        />
      </div>
    </div>
  );

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      <Layout className={pageClass}>
        <AppSidebar />

        <Layout className="content-shell">
          <Layout.Content className="content-area">
            <Spin
              aria-live="off"
              spinning={loading || (!isMobile && !fetched)}
              delay={200}
              description={loading ? loadingTip : t('loading')}
              size="large"
            >
              {!fetched ? (
                isMobile ? (
                  <PanelLoading />
                ) : (
                  <div className="loading-spacer" />
                )
              ) : fetchError ? (
                <Result
                  status="error"
                  title={t('somethingWentWrong')}
                  subTitle={fetchError}
                  extra={
                    <Button type="primary" onClick={refresh}>
                      {t('refresh')}
                    </Button>
                  }
                />
              ) : (
                <div className={isMobile ? 'ov-page ov-page-mobile' : 'ov-page'}>
                  <OverviewActionBar
                    status={status}
                    isMobile={isMobile}
                    accessLogEnable={accessLogEnable}
                    panelVersion={displayVersion}
                    latestVersion={panelUpdateInfo.latestVersion}
                    updateAvailable={panelUpdateInfo.updateAvailable}
                    onStopXray={stopXray}
                    onRestartXray={restartXray}
                    onOpenLogs={() => setLogsOpen(true)}
                    onOpenXrayLogs={() => setXrayLogsOpen(true)}
                    onOpenAmneziaWGLogs={() => setAmneziawgLogsOpen(true)}
                    onOpenConfig={openConfig}
                    onOpenBackup={() => setBackupOpen(true)}
                    onOpenSystemHistory={() => setSysHistoryOpen(true)}
                    onOpenXrayMetrics={() => setXrayMetricsOpen(true)}
                    onOpenPanelUpdate={() => setPanelUpdateOpen(true)}
                    onOpenVersionSwitch={() => setVersionOpen(true)}
                  />

                  {health && (
                    <div className="ov-health" style={{ color: health.color }}>
                      <span className="ov-health-mark" />
                      {health.text}
                    </div>
                  )}

                  <hr className="ov-rule" />

                  {isMobile && (
                    <Card className="ov-resource-summary" styles={{ body: { padding: 14 } }}>
                      <div className="ov-resource-grid">
                        {[
                          ['cpu', resources.cpu.percent, resources.metricAvailable('cpu')],
                          ['memory', resources.mem.percent, true],
                          ['load', status.loads[0], status.metricAvailable('load')],
                          ['storage', resources.disk.percent, true],
                        ].map(([key, value, available]) => {
                          const reading = Number(value);
                          const isLoad = key === 'load';
                          const hasReading = available && Number.isFinite(reading);
                          // A load equal to the available CPU count fills the gauge.
                          const capacity = isLoad ? loadCapacity : 100;
                          const fillRatio = hasReading && capacity > 0
                            ? Math.max(0, Math.min(1, reading / capacity))
                            : 0;
                          const arcLength = fillRatio * 70;
                          const label = isLoad
                            ? t('appearance.load')
                            : key === 'storage'
                              ? t('appearance.disk')
                              : t(`pages.index.${key}`);
                          return (
                            <div
                              className="ov-resource-reading"
                              key={String(key)}
                              data-resource={key}
                              data-above-half={fillRatio > 0.5 || undefined}
                            >
                              <span title={isLoad ? t('appearance.oneMinute') : undefined}>{label}</span>
                              <div className="ov-resource-gauge">
                                <svg viewBox="0 0 48 48" aria-hidden="true">
                                  <circle
                                    className="ov-gauge-track"
                                    cx="24"
                                    cy="24"
                                    r="20"
                                    pathLength="100"
                                    strokeDasharray="70 100"
                                  />
                                  {hasReading && arcLength > 0 && (
                                    <circle
                                      className="ov-gauge-progress"
                                      cx="24"
                                      cy="24"
                                      r="20"
                                      pathLength="100"
                                      strokeDasharray={`${arcLength} 100`}
                                    />
                                  )}
                                </svg>
                                <strong>
                                  {hasReading ? reading.toFixed(isLoad ? 2 : 0) : '—'}
                                  {hasReading && !isLoad && <small>%</small>}
                                </strong>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {cpuDetails}
                      {resources.cpuSteal !== undefined && resources.cpuSteal >= 10 && (
                        <div className="ov-cpu-steal">
                          {t('pages.index.cpuStealHigh', { value: resources.cpuSteal.toFixed(1) })}
                        </div>
                      )}
                    </Card>
                  )}

                  {isMobile && (
                    <ThroughputCard
                      status={status}
                      up={history.series.netUp}
                      down={history.series.netDown}
                      labels={history.labels}
                      isMobile={isMobile}
                      range={historyRange}
                      onRangeChange={setHistoryRange}
                    />
                  )}

                  {desktopVitals}

                  <div className="ov-mid">
                    {!isMobile && (
                      <ThroughputCard
                        status={status}
                        up={history.series.netUp}
                        down={history.series.netDown}
                        labels={history.labels}
                        isMobile={isMobile}
                        range={historyRange}
                        onRangeChange={setHistoryRange}
                      />
                    )}
                    <ConnectionsCard
                      status={status}
                      tcp={history.series.tcpCount}
                      udp={history.series.udpCount}
                      labels={history.labels}
                      isMobile={isMobile}
                      range={historyRange}
                      onRangeChange={setHistoryRange}
                    />
                  </div>

                  <SystemStrip
                    status={status}
                    showIp={showIp}
                    onToggleIp={() => setShowIp((v) => !v)}
                  />
                </div>
              )}
            </Spin>
          </Layout.Content>
        </Layout>

        <LazyMount when={panelUpdateOpen}>
          <PanelUpdateModal
            open={panelUpdateOpen}
            info={panelUpdateInfo}
            devChannelEnable={devChannelEnable}
            onChannelChange={handleChannelChange}
            onClose={() => setPanelUpdateOpen(false)}
            onBusy={setBusy}
          />
        </LazyMount>
        <LazyMount when={logsOpen}>
          <LogModal open={logsOpen} onClose={() => setLogsOpen(false)} />
        </LazyMount>
        <LazyMount when={backupOpen}>
          <BackupModal
            open={backupOpen}
            basePath={basePath}
            onClose={() => setBackupOpen(false)}
            onBusy={setBusy}
          />
        </LazyMount>
        <LazyMount when={sysHistoryOpen}>
          <SystemHistoryModal
            open={sysHistoryOpen}
            status={status}
            onClose={() => setSysHistoryOpen(false)}
          />
        </LazyMount>
        <LazyMount when={xrayMetricsOpen}>
          <XrayMetricsModal open={xrayMetricsOpen} onClose={() => setXrayMetricsOpen(false)} />
        </LazyMount>
        <LazyMount when={xrayLogsOpen}>
          <XrayLogModal open={xrayLogsOpen} onClose={() => setXrayLogsOpen(false)} />
        </LazyMount>
        <LazyMount when={amneziawgLogsOpen}>
          <AmneziaWGLogModal open={amneziawgLogsOpen} onClose={() => setAmneziawgLogsOpen(false)} />
        </LazyMount>
        <LazyMount when={versionOpen}>
          <VersionModal
            open={versionOpen}
            status={status}
            fixed={panelUpdateInfo.channel === 'manual'}
            onClose={() => setVersionOpen(false)}
            onBusy={setBusy}
          />
        </LazyMount>

        <LazyMount when={configTextOpen}>
          <Modal
            open={configTextOpen}
            title={t('pages.index.config')}
            width={isMobile ? '100%' : 900}
            rootClassName={isMobile ? 'ov-config-mobile' : undefined}
            closable={!isMobile}
            style={isMobile ? undefined : { top: 20 }}
            onCancel={() => setConfigTextOpen(false)}
            footer={isMobile ? (
              <OverviewDialogFooter onBack={() => setConfigTextOpen(false)}>
                <button type="button" onClick={downloadConfig}>{t('download')}</button>
                <button type="button" onClick={copyConfig}>{t('copy')}</button>
              </OverviewDialogFooter>
            ) : [
              <Button
                key="download"
                onClick={downloadConfig}
                icon={<CloudDownloadOutlined aria-hidden />}
              >
                config.json
              </Button>,
              <Button
                key="copy"
                type="primary"
                onClick={copyConfig}
                icon={<CopyOutlined aria-hidden />}
              >
                {t('copy')}
              </Button>,
            ]}
          >
            <JsonEditor
              value={configText}
              minHeight={isMobile ? '0' : 'calc(100vh - 220px)'}
              maxHeight={isMobile ? '100%' : 'calc(100vh - 220px)'}
              readOnly
            />
          </Modal>
        </LazyMount>
      </Layout>
    </ConfigProvider>
  );
}

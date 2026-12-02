import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dropdown, Modal, Tag, Tooltip } from 'antd';
import {
  ApiOutlined,
  ArrowUpOutlined,
  AreaChartOutlined,
  BarsOutlined,
  CloudDownloadOutlined,
  CloudServerOutlined,
  ControlOutlined,
  EllipsisOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  PoweroffOutlined,
  ReloadOutlined,
} from '@ant-design/icons';

import { formatPanelVersion } from '@/lib/panel-version';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import { activateOnKey } from '@/utils/a11y';
import type { Status } from '@/models/status';

interface OverviewActionBarProps {
  status: Status;
  isMobile: boolean;
  accessLogEnable: boolean;
  panelVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  onStopXray: (quiet?: boolean) => void | Promise<boolean>;
  onRestartXray: (quiet?: boolean) => void | Promise<boolean>;
  onOpenLogs: () => void;
  onOpenXrayLogs: () => void;
  onOpenAmneziaWGLogs: () => void;
  onOpenConfig: () => void;
  onOpenBackup: () => void;
  onOpenSystemHistory: () => void;
  onOpenXrayMetrics: () => void;
  onOpenPanelUpdate: () => void;
  onOpenVersionSwitch: () => void;
}

interface BarAction {
  key: string;
  icon: ReactNode;
  text: string;
  onClick: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}

const XRAY_STATE_KEYS: Record<string, string> = {
  running: 'pages.index.xrayStatusRunning',
  stop: 'pages.index.xrayStatusStop',
  error: 'pages.index.xrayStatusError',
};

const XRAY_FLASH_DURATION_MS = { running: 900, stop: 450 };

let slideAudio: AudioContext | undefined;

function playXrayStartSound() {
  try {
    const audio = (slideAudio ??= new AudioContext());
    const duration = 0.042;
    const secondTapStart = 0.052;
    const sound = audio.createBuffer(
      1,
      Math.ceil(audio.sampleRate * (secondTapStart + duration)),
      audio.sampleRate,
    );
    const samples = sound.getChannelData(0);
    for (const [start, frequency, volume] of [[0, 670, 0.13], [secondTapStart, 440, 0.16]]) {
      const offset = Math.round(start * audio.sampleRate);
      for (let i = 0; i < Math.floor(duration * audio.sampleRate); i++) {
        const time = i / audio.sampleRate;
        const envelope = Math.min(time / 0.003, 1) * Math.exp(-time * 105) * (1 - time / duration);
        const phase = 2 * Math.PI * (frequency * time - 550 * time * time);
        samples[offset + i] = volume * envelope * (Math.sin(phase) + 0.22 * Math.sin(2 * phase));
      }
    }

    const source = audio.createBufferSource();
    source.buffer = sound;
    source.connect(audio.destination);
    source.start();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch {
    // Audio can be unavailable in an embedded browser.
  }
}

interface XrayTransition {
  from: string;
  to: 'running' | 'stop';
  accepted: boolean;
}

function formatXrayUptime(uptime: number): string {
  const days = Math.floor(uptime / 86400);
  const clock = [Math.floor(uptime / 3600) % 24, Math.floor(uptime / 60) % 60, Math.floor(uptime) % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  return days ? `${days}d ${clock}` : clock;
}

export default function OverviewActionBar({
  status,
  isMobile,
  accessLogEnable,
  panelVersion,
  latestVersion,
  updateAvailable,
  onStopXray,
  onRestartXray,
  onOpenLogs,
  onOpenXrayLogs,
  onOpenAmneziaWGLogs,
  onOpenConfig,
  onOpenBackup,
  onOpenSystemHistory,
  onOpenXrayMetrics,
  onOpenPanelUpdate,
  onOpenVersionSwitch,
}: OverviewActionBarProps) {
  const { t } = useTranslation();
  const [modal, modalContextHolder] = Modal.useModal();
  const [transition, setTransition] = useState<XrayTransition | null>(null);
  const [flash, setFlash] = useState<{ to: XrayTransition['to']; sequence: number } | null>(null);
  const [failedTransition, setFailedTransition] = useState<XrayTransition | null>(null);
  const latestRequest = useRef<XrayTransition | null>(null);
  const pageFlash = useRef<HTMLSpanElement>(null);
  if (transition?.accepted && transition.from !== status.xray.state) {
    setTransition(null);
  }

  useLayoutEffect(() => {
    const layer = pageFlash.current;
    if (!layer || !flash) return;
    layer.style.setProperty('--ov-page-flash-duration', `${XRAY_FLASH_DURATION_MS[flash.to]}ms`);
    if (flash.to === 'running') {
      playXrayStartSound();
      return;
    }
    const thumb = layer.parentElement?.querySelector('.vela-slide-add-thumb');
    if (!thumb) return;
    const { left, top, width, height } = thumb.getBoundingClientRect();
    layer.style.setProperty('--ov-page-flash-x', `${left + width / 2}px`);
    layer.style.setProperty('--ov-page-flash-y', `${top + height / 2}px`);
  }, [flash]);

  useEffect(() => {
    if (!failedTransition) return;
    const timeout = window.setTimeout(() => setFailedTransition(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [failedTransition]);

  useEffect(() => {
    if (!flash) return;
    const timeout = window.setTimeout(
      () => setFlash((current) => current === flash ? null : current),
      XRAY_FLASH_DURATION_MS[flash.to],
    );
    return () => window.clearTimeout(timeout);
  }, [flash]);

  useEffect(() => {
    if (!transition?.accepted) return;
    // The status endpoint returns a snapshot sampled every two seconds.
    const timeout = window.setTimeout(() => setTransition(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [transition]);
  const stateText = t(XRAY_STATE_KEYS[status.xray.state] ?? 'pages.index.xrayStatusUnknown');
  const hasVersion = !!status.xray.version && status.xray.version !== 'Unknown';
  const isStopped = status.xray.state === 'stop';
  const isRunning = status.xray.state === 'running';

  function confirmStopXray() {
    modal.confirm({
      title: t('pages.index.stopXrayConfirmTitle'),
      content: t('pages.index.stopXrayConfirmContent'),
      okText: t('pages.index.stopXrayConfirmOk'),
      okType: 'danger',
      cancelText: t('cancel'),
      focusable: { autoFocusButton: 'cancel' },
      onOk: async () => { await onStopXray(); },
    });
  }

  async function toggleXray() {
    if (transition) return;
    const request: XrayTransition = { from: status.xray.state, to: isRunning ? 'stop' : 'running', accepted: false };
    latestRequest.current = request;
    setFailedTransition(null);
    setTransition(request);
    setFlash((previous) => ({ to: request.to, sequence: (previous?.sequence ?? 0) + 1 }));
    let success: boolean | void;
    try {
      success = await (isRunning ? onStopXray(true) : onRestartXray(true));
    } catch {
      success = false;
    }
    if (latestRequest.current !== request) return;
    if (success === false) setFailedTransition(request);
    setTransition((current) => current === request
      ? success === false ? null : { ...request, accepted: true }
      : current);
  }

  const actionGroups: BarAction[][] = [
    [
      {
        key: 'restart',
        icon: isStopped ? <PlayCircleOutlined aria-hidden /> : <ReloadOutlined aria-hidden />,
        text: t(isStopped ? 'pages.index.startXray' : 'pages.index.restartXray'),
        onClick: () => { void onRestartXray(); },
        primary: true,
      },
      {
        key: 'stop',
        icon: <PoweroffOutlined aria-hidden />,
        text: t('pages.index.stopXray'),
        danger: true,
        disabled: isStopped,
        hint: isStopped ? t('pages.index.stopXrayDisabledHint') : undefined,
        onClick: () => confirmStopXray(),
      },
    ],
    [
      {
        key: 'logs',
        icon: <BarsOutlined aria-hidden />,
        text: t('pages.index.logs'),
        onClick: onOpenLogs,
      },
      ...(accessLogEnable
        ? [
            {
              key: 'accessLogs',
              icon: <FileTextOutlined aria-hidden />,
              text: t('pages.index.accessLogs'),
              onClick: onOpenXrayLogs,
            },
          ]
        : []),
      ...(status.amneziawg.configured
        ? [
            {
              key: 'amneziawgLogs',
              icon: <ApiOutlined aria-hidden />,
              text: t('pages.index.amneziawgLogs'),
              onClick: onOpenAmneziaWGLogs,
            },
          ]
        : []),
      {
        key: 'config',
        icon: <ControlOutlined aria-hidden />,
        text: t('pages.index.config'),
        onClick: onOpenConfig,
      },
      {
        key: 'backup',
        icon: <CloudServerOutlined aria-hidden />,
        text: t('pages.index.backupTitle'),
        onClick: onOpenBackup,
      },
    ],
    [
      {
        key: 'history',
        icon: <AreaChartOutlined aria-hidden />,
        text: t('pages.index.systemHistoryTitle'),
        onClick: onOpenSystemHistory,
      },
      {
        key: 'metrics',
        icon: <ArrowUpOutlined aria-hidden />,
        text: t('pages.index.xrayMetricsTitle'),
        onClick: onOpenXrayMetrics,
      },
    ],
  ];

  if (isMobile) {
    const statusLabel = `${t('pages.index.xrayStatus')} · ${stateText}`;
    const sliderState = transition?.to ?? status.xray.state;
    const sliderRunning = sliderState === 'running';
    const failureCaption = failedTransition
      ? t(failedTransition.to === 'running' ? 'pages.xray.restartError' : 'pages.xray.stopError')
      : undefined;
    const extraActions: BarAction[] = [
      ...(hasVersion ? [{
        key: 'version',
        text: t('pages.index.xraySwitch'),
        icon: <ApiOutlined aria-hidden />,
        onClick: onOpenVersionSwitch,
      }] : []),
      {
        key: 'panel-update',
        text: updateAvailable
          ? `${t('update')} ${formatPanelVersion(latestVersion)}`
          : t('pages.index.updatePanel'),
        icon: <CloudDownloadOutlined aria-hidden />,
        onClick: onOpenPanelUpdate,
      },
    ];
    return (
      <div
        className="ov-mobile-slider-anchor"
        data-xray-state={sliderState}
        data-xray-transition={transition?.to}
        data-xray-flash={flash?.to}
        data-xray-failed={failedTransition ? '' : undefined}
        aria-busy={transition !== null}
      >
        {modalContextHolder}
        <span className="ov-mobile-power-announcement" role="status">{failureCaption}</span>
        <MobileSlideAdd
          variant="xray"
          label={t('pages.index.xrayStatus')}
          caption={failureCaption ?? (transition?.to === 'running'
            ? t('appearance.xrayStarting', { defaultValue: 'Starting Xray…' })
            : transition?.to === 'stop'
            ? t('appearance.xrayStopping', { defaultValue: 'Stopping Xray…' })
            : sliderRunning
            ? t('appearance.xrayRunningSlideToStop', { defaultValue: 'Running · Slide left to stop' })
            : t('appearance.slideToStartXray', { defaultValue: 'Slide right to start Xray' }))}
          detail={sliderRunning && (
            <span className="ov-mobile-power-uptime" data-state={transition ? 'starting' : 'running'}>
              <span className="ov-state-dot" data-status-pulse={!transition || undefined} />
              <span role="timer">{formatXrayUptime(transition ? 0 : status.appStats.uptime)}</span>
            </span>
          )}
          reversed={sliderRunning}
          editorOpen={transition !== null}
          onAdd={isRunning || isStopped || status.xray.state === 'error' ? toggleXray : undefined}
        />
        {flash && <span key={flash.sequence} ref={pageFlash} className="ov-page-power-flash" aria-hidden="true" />}
        <Dropdown
          trigger={['click']}
          placement={isRunning ? 'bottomLeft' : 'bottomRight'}
          autoFocus
          popupRender={(menu) => (
            <div className="ov-system-actions">
              <div className="ov-system-actions-status" role="status">
                <span className="ov-state" data-state={status.xray.state}>
                  <span className="ov-state-dot" data-status-pulse={isRunning || undefined} aria-hidden />
                  <span>{statusLabel}</span>
                  {hasVersion && <span className="ov-mobile-version">{`v${status.xray.version}`}</span>}
                </span>
                {status.xray.errorMsg && <span className="ov-system-actions-error">{status.xray.errorMsg}</span>}
              </div>
              {menu}
            </div>
          )}
          menu={{
            items: [
              ...(isRunning ? [actionGroups[0].filter((action) => action.key === 'restart')] : []),
              ...actionGroups.slice(1),
              extraActions,
            ].flatMap((group, index) => [
              ...(index > 0 ? [{ type: 'divider' as const, key: `divider-${index}` }] : []),
              ...group.map((action) => ({
                key: action.key,
                label: action.text,
                icon: action.icon,
                danger: action.danger,
                disabled: action.disabled,
                onClick: action.onClick,
              })),
            ]),
          }}
        >
          <Button
            className="ov-mobile-power-actions"
            type="text"
            shape="circle"
            icon={<EllipsisOutlined aria-hidden />}
            aria-label={t('pages.index.actions', { defaultValue: 'Actions' })}
            disabled={transition !== null}
          />
        </Dropdown>
      </div>
    );
  }

  const statePill = (
    <span className="ov-state" data-state={status.xray.state}>
      <span className="ov-state-dot" data-status-pulse={isRunning || undefined} aria-hidden />
      <span>{`${t('pages.index.xrayStatus')} · ${stateText}`}</span>
      {hasVersion && (
        <Tooltip title={t('pages.index.xraySwitch')}>
          <button type="button" className="ov-state-version" onClick={onOpenVersionSwitch}>
            {`v${status.xray.version}`}
          </button>
        </Tooltip>
      )}
    </span>
  );

  return (
    <div className="ov-bar">
      {modalContextHolder}
      {status.xray.errorMsg ? (
        <Tooltip title={<span className="ov-error-detail">{status.xray.errorMsg}</span>}>
          {statePill}
        </Tooltip>
      ) : (
        statePill
      )}

      {status.xray.state === 'running' && status.xray.errorMsg ? (
        <Tooltip title={<span className="ov-error-detail">{status.xray.errorMsg}</span>}>
          <Tag color="error">{t('pages.index.xrayStatusError')}</Tag>
        </Tooltip>
      ) : null}

      {updateAvailable ? (
        <Tag
          className="ov-update-tag"
          color="warning"
          icon={<CloudDownloadOutlined aria-hidden />}
          role="button"
          tabIndex={0}
          onClick={onOpenPanelUpdate}
          onKeyDown={activateOnKey(onOpenPanelUpdate)}
        >
          {`${t('update')} ${formatPanelVersion(latestVersion)}`}
        </Tag>
      ) : (
        <Tooltip title={t('pages.index.updatePanel')}>
          <button type="button" className="ov-panel-version ov-mono" onClick={onOpenPanelUpdate}>
            {formatPanelVersion(panelVersion)}
          </button>
        </Tooltip>
      )}

      <div className="ov-bar-actions">
          {actionGroups.map((group, groupIndex) => (
            <Fragment key={group[0].key}>
              {groupIndex > 0 && <span className="ov-bar-sep" />}
              {group.map((action) => (
                <Tooltip key={action.key} title={action.hint}>
                  <Button
                    type={action.primary ? undefined : 'text'}
                    color={action.primary ? 'primary' : undefined}
                    variant={action.primary ? 'outlined' : undefined}
                    danger={action.danger}
                    disabled={action.disabled}
                    icon={action.icon}
                    aria-label={action.text}
                    onClick={action.onClick}
                  >
                    {action.text}
                  </Button>
                </Tooltip>
              ))}
            </Fragment>
          ))}
      </div>
    </div>
  );
}

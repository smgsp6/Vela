import {
  ApartmentOutlined, CodeOutlined, ExclamationCircleOutlined, LeftOutlined, LoadingOutlined, RadarChartOutlined,
  RightOutlined, SafetyCertificateOutlined, SettingOutlined, SwapOutlined,
} from '@ant-design/icons';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import InboundMobileFailure from '../InboundMobileFailure';
import type { MobileInboundIssue } from './mobileValidation';
import './InboundMobileSettings.css';

interface InboundMobileSettingsProps {
  title: string;
  activeKey: string;
  detail?: { key: string; label: string; complete?: () => Promise<void>; back: () => void };
  sections: { key: string; label: ReactNode; children: ReactNode }[];
  onSectionChange: (key: string) => void;
  onClose: () => void;
  saveLabel: string;
  saving: boolean;
  onSave: () => Promise<void>;
  issues?: MobileInboundIssue[];
  onOpenIssue: (issue: MobileInboundIssue) => void;
  failure: { text: string; saving: boolean } | null;
  onDismissFailure: () => void;
}

const detailLink = '[data-basic-link], [data-protocol-link], [data-stream-link], [data-security-link]';
const sectionIcons = new Map([
  ['basic', SettingOutlined],
  ['protocol', ApartmentOutlined],
  ['stream', SwapOutlined],
  ['security', SafetyCertificateOutlined],
  ['sniffing', RadarChartOutlined],
  ['advanced', CodeOutlined],
]);

export default function InboundMobileSettings({
  title,
  activeKey,
  detail,
  sections,
  onSectionChange,
  onClose,
  saveLabel,
  saving,
  onSave,
  issues,
  onOpenIssue,
  failure,
  onDismissFailure,
}: InboundMobileSettingsProps) {
  const { t } = useTranslation();
  const feedbackLabel = 'pages.inbounds.form.mobileFeedback';
  const validationId = useId();
  const validationRef = useRef<HTMLElement>(null);
  const pendingTarget = useRef<MobileInboundIssue | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savingNow = useRef(false);
  const directoryOffsets = useRef(new Map<string, number>());
  const opened = sections.find(({ key }) => key === activeKey);
  const detailKey = detail?.key;
  const visibleIssues = detail
    ? issues?.filter((issue) => issue.section === activeKey && issue.detail === detailKey)
    : issues;
  const showValidation = Boolean(visibleIssues?.length);

  useLayoutEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = detailKey ? 0 : directoryOffsets.current.get(activeKey) ?? 0;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [activeKey, detailKey]);

  function focusIssue(issue: MobileInboundIssue) {
    const field = issue.field && [...(scrollRef.current?.querySelectorAll<HTMLElement>(
      `[data-inbound-field="${CSS.escape(issue.field)}"]`,
    ) ?? [])].find((candidate) => candidate.getClientRects().length > 0);
    const destination = field || validationRef.current;
    destination?.scrollIntoView({ block: 'nearest' });
    destination?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    const issue = pendingTarget.current;
    if (issue && issue.section === activeKey && issue.detail === detailKey) {
      pendingTarget.current = null;
      focusIssue(issue);
    } else if (showValidation) {
      validationRef.current?.scrollIntoView({ block: 'nearest' });
      validationRef.current?.focus({ preventScroll: true });
    }
  }, [activeKey, detailKey, showValidation]);

  function locateIssue(issue: MobileInboundIssue) {
    if (activeKey === issue.section && detailKey === issue.detail) {
      focusIssue(issue);
    } else {
      pendingTarget.current = issue;
      onOpenIssue(issue);
    }
  }

  function hideKeyboard() {
    if (!dismissMobileKeyboard()) return false;
    requestTelegramHideKeyboard();
    return true;
  }

  async function save() {
    if (savingNow.current || saving || hideKeyboard()) return;
    savingNow.current = true;
    try {
      await (detail ? detail.complete?.() : onSave());
    } finally {
      savingNow.current = false;
    }
  }

  function back() {
    if (savingNow.current || saving || hideKeyboard()) return;
    if (detail) detail.back();
    else if (activeKey) onSectionChange('');
    else onClose();
  }

  return (
    <main
      className="vela-inbound-settings"
      aria-labelledby="vela-inbound-settings-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) back();
      }}
    >
      <div
        className="vela-inbound-settings-scroll"
        ref={scrollRef}
        onClickCapture={(event) => {
          if (event.target instanceof Element && event.target.closest(`${detailLink}, [data-section-link]`)) {
            directoryOffsets.current.set(activeKey, event.currentTarget.scrollTop);
          }
        }}
      >
        <header className="vela-inbound-flow-heading">
          <h1 id="vela-inbound-settings-title" ref={headingRef} tabIndex={-1}>{detail?.label ?? opened?.label ?? title}</h1>

        </header>
        {showValidation && (
          <section className="vela-inbound-validation" data-inbound-validation
            aria-labelledby={validationId} ref={validationRef} tabIndex={-1}>
            <h2 id={validationId}>
              <ExclamationCircleOutlined aria-hidden />
              {t(feedbackLabel + '.checkSettings')}
            </h2>
            <ul aria-live="polite">
              {visibleIssues?.map((issue, index) => {
                const section = sections.find(({ key }) => key === issue.section);
                const current = issue.section === activeKey && issue.detail === detailKey;
                const destination = issue.detail === 'certificates'
                  ? <>{section?.label} › {t('certificate')}</> : section?.label;
                return (
                  <li key={`${issue.section}:${issue.field || index}:${issue.text}`}>
                    {section ? (
                      <button type="button" data-validation-target={issue.field}
                        onClick={() => locateIssue(issue)}>
                        <span>
                          <span>{issue.text}</span>
                          <small>{current ? t(feedbackLabel + '.locateField') : <>{t(feedbackLabel + '.goTo')} · {destination}</>}</small>
                        </span>
                        <RightOutlined aria-hidden />
                      </button>
                    ) : <p>{issue.text}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {!opened && (
          <nav className="vela-inbound-flow-directory" aria-label={title}>
            {sections.map(({ key, label }) => {
              const Icon = sectionIcons.get(key) ?? SettingOutlined;
              return (
                <button key={key} type="button" data-section-link={key} disabled={saving} onClick={() => onSectionChange(key)}>
                  <Icon className="vela-inbound-section-icon" aria-hidden />
                  <span>{label}</span>
                  <RightOutlined aria-hidden />
                </button>
              );
            })}
          </nav>
        )}
        {sections.map(({ key, children }) => (
          <section className="vela-inbound-app-fields" key={key} data-section={key} hidden={opened?.key !== key}>
            {children}
          </section>
        ))}
      </div>
      <footer className="vela-inbound-settings-actions vela-mobile-bottom-bar">
        <button
          type="button"
          className="vela-inbound-settings-back"
          onMouseDown={(event) => event.preventDefault()}
          onClick={back}
          disabled={saving}
        >
          <LeftOutlined aria-hidden />
          <span>{t('appearance.back', { defaultValue: 'Back' })}</span>
        </button>
        <button
          type="button"
          className="vela-inbound-settings-save"
          data-keyboard-only={Boolean(detail && !detail.complete) || undefined}
          disabled={saving}
          aria-busy={saving}
          aria-label={saving ? t('loading') : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={save}
        >
          <span className="vela-inbound-settings-save-label">
            {saving ? <LoadingOutlined aria-hidden /> : detail ? t('done') : saveLabel}
          </span>
          <span className="vela-inbound-settings-done-label">{t('done')}</span>
        </button>
      </footer>
      {failure && (
        <InboundMobileFailure text={failure.text} onClose={onDismissFailure}
          onRetry={failure.saving ? () => { void save(); } : undefined} />
      )}
    </main>
  );
}

import { LeftOutlined, LoadingOutlined, RightOutlined } from '@ant-design/icons';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import './InboundMobileSettings.css';

interface InboundMobileSettingsProps {
  title: string;
  activeKey: string;
  creating: boolean;
  detail?: { key: string; label: string; complete?: () => Promise<void>; back: () => void };
  sections: { key: string; label: ReactNode; children: ReactNode }[];
  onSectionChange: (key: string) => void;
  onClose: () => void;
  saveLabel: string;
  saving: boolean;
  onSave: () => Promise<void>;
  error: { text: string; section?: string; basicField?: string } | null;
}

const detailLink = '[data-basic-link], [data-protocol-link], [data-stream-link], [data-security-link]';

export default function InboundMobileSettings({
  title,
  activeKey,
  creating,
  detail,
  sections,
  onSectionChange,
  onClose,
  saveLabel,
  saving,
  onSave,
  error,
}: InboundMobileSettingsProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savingNow = useRef(false);
  const directoryOffsets = useRef(new Map<string, number>());
  const activeIndex = sections.findIndex(({ key }) => key === activeKey);
  const opened = sections[activeIndex];
  const inFlow = ['basic', 'protocol', 'stream', 'security', 'sniffing', 'advanced'].includes(activeKey) || (creating && !opened);
  const detailKey = detail?.key;
  const errorSection = sections.find(({ key }) => key === error?.section && key !== activeKey);

  useLayoutEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = detailKey ? 0 : directoryOffsets.current.get(activeKey) ?? 0;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [activeKey, detailKey]);

  useLayoutEffect(() => {
    if (activeKey !== 'basic' || detailKey || !error?.basicField) return;
    const invalid = scrollRef.current?.querySelector(
      `[data-basic-field="${error.basicField}"] [aria-invalid="true"]`,
    );
    invalid?.scrollIntoView({ block: 'nearest' });
  }, [activeKey, detailKey, error]);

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

  const backButton = (
    <button
      type="button"
      className="vela-inbound-settings-back"
      aria-label={t('appearance.back', { defaultValue: 'Back' })}
      onMouseDown={(event) => event.preventDefault()}
      onClick={back}
      disabled={saving}
    >
      <LeftOutlined aria-hidden />
      {inFlow && <span>{t('appearance.back', { defaultValue: 'Back' })}</span>}
    </button>
  );
  const heading = (
    <>
      <h1 id="vela-inbound-settings-title" ref={headingRef} tabIndex={-1}>{detail?.label ?? opened?.label ?? title}</h1>
      {error && (
        <div className="vela-inbound-settings-feedback" role="alert" tabIndex={0}>
          {errorSection && <>{errorSection.label} · </>}
          {error.text}
        </div>
      )}
    </>
  );

  return (
    <main
      className="vela-inbound-settings"
      data-vela-inbound-flow={inFlow || undefined}
      aria-labelledby="vela-inbound-settings-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) back();
      }}
    >
      {!inFlow && (
        <header className="vela-inbound-settings-header">
          {backButton}
          <div className="vela-inbound-settings-title">{heading}</div>
        </header>
      )}
      <div
        className="vela-inbound-settings-scroll"
        ref={scrollRef}
        onClickCapture={(event) => {
          if (event.target instanceof Element && event.target.closest(`${detailLink}, [data-section-link]`)) {
            directoryOffsets.current.set(activeKey, event.currentTarget.scrollTop);
          }
        }}
      >
        {inFlow && <header className="vela-inbound-flow-heading">{heading}</header>}
        {!opened && (
          <nav className={inFlow ? 'vela-inbound-flow-directory' : 'vela-inbound-settings-directory'} aria-label={title}>
            {sections.map(({ key, label }) => (
              <button key={key} type="button" data-section-link={key} disabled={saving} onClick={() => onSectionChange(key)}>
                <span>{label}</span>
                <RightOutlined aria-hidden />
              </button>
            ))}
          </nav>
        )}
        {sections.map(({ key, children }) => (
          <section className="vela-inbound-app-fields" key={key} data-section={key} hidden={opened?.key !== key}>
            {children}
          </section>
        ))}
      </div>
      <footer className="vela-inbound-settings-actions vela-mobile-bottom-bar">
        {inFlow && backButton}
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
    </main>
  );
}

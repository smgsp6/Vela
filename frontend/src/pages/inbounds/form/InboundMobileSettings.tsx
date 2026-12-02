import {
  ApartmentOutlined, CodeOutlined, LeftOutlined, LoadingOutlined, RadarChartOutlined,
  RightOutlined, SafetyCertificateOutlined, SettingOutlined, SwapOutlined,
} from '@ant-design/icons';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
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
  error: { text: string; section?: string; basicField?: string } | null;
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
  error,
}: InboundMobileSettingsProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savingNow = useRef(false);
  const directoryOffsets = useRef(new Map<string, number>());
  const opened = sections.find(({ key }) => key === activeKey);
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
          {error && (
            <div className="vela-inbound-settings-feedback" role="alert" tabIndex={0}>
              {errorSection && <>{errorSection.label} · </>}
              {error.text}
            </div>
          )}
        </header>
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
    </main>
  );
}

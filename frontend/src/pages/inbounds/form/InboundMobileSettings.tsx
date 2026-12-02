import { LeftOutlined, LoadingOutlined, RightOutlined } from '@ant-design/icons';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, type ReactNode } from 'react';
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

interface SectionDrag {
  surface: HTMLElement;
  startX: number;
  startY: number;
  offset: number;
}

const formControl = 'button, a, input, select, textarea, [role="button"], [contenteditable="true"]';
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

  const sectionAtOffset = useEffectEvent((offset: number) => sections[activeIndex - Math.sign(offset)]);
  const selectSection = useEffectEvent((key: string) => onSectionChange(key));

  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport || detailKey) return;
    let drag: SectionDrag | undefined;

    function start(event: TouchEvent) {
      drag = undefined;
      const target = event.target;
      if (event.touches.length !== 1 || savingNow.current ||
          document.documentElement.hasAttribute('data-vela-keyboard') ||
          !(target instanceof Element)) return;
      if (target.closest(formControl) && !target.closest(detailLink)) return;
      const surface = target.closest<HTMLElement>('.vela-inbound-app-fields');
      const touch = event.touches[0];
      if (!surface || touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
      drag = { surface, startX: touch.clientX, startY: touch.clientY, offset: 0 };
    }

    function move(event: TouchEvent) {
      if (!drag || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const offset = touch.clientX - drag.startX;
      const vertical = Math.abs(touch.clientY - drag.startY);
      if (!drag.offset && vertical > 10 && vertical >= Math.abs(offset)) {
        drag = undefined;
        return;
      }
      if (!drag.offset && (Math.abs(offset) < 12 || Math.abs(offset) < vertical * 1.4)) return;
      if (!event.cancelable) return;
      event.preventDefault();
      drag.offset = offset;
      const visualOffset = sectionAtOffset(offset) ? offset : offset / 6;
      drag.surface.style.translate = `${visualOffset}px 0`;
    }

    function finish(event: TouchEvent) {
      const ended = drag;
      drag = undefined;
      if (!ended?.offset) return;
      const { surface, offset } = ended;
      const visualOffset = surface.style.translate;
      surface.style.removeProperty('translate');

      const section = sectionAtOffset(offset);
      const threshold = Math.min(96, surface.clientWidth * 0.25);
      if (event.type === 'touchend' && section && Math.abs(offset) >= threshold) {
        selectSection(section.key);
      } else if (visualOffset && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        surface.animate([{ translate: visualOffset }, { translate: '0 0' }], {
          duration: 160, easing: 'ease-out',
        });
      }
    }

    viewport.addEventListener('touchstart', start, { passive: true });
    viewport.addEventListener('touchmove', move, { passive: false });
    viewport.addEventListener('touchend', finish);
    viewport.addEventListener('touchcancel', finish);
    return () => {
      drag?.surface.style.removeProperty('translate');
      viewport.removeEventListener('touchstart', start);
      viewport.removeEventListener('touchmove', move);
      viewport.removeEventListener('touchend', finish);
      viewport.removeEventListener('touchcancel', finish);
    };
  }, [activeKey, detailKey]);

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
      <footer className="vela-inbound-settings-actions">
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

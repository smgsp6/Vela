import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import './InboundMobileEditor.css';

interface InboundMobileSettingsProps {
  title: string;
  activeKey: string;
  sections: { key: string; label: ReactNode; children: ReactNode }[];
  onSectionChange: (key: string) => void;
  onClose: () => void;
  saveLabel: string;
  saving: boolean;
  onSave: () => Promise<void>;
}

interface SectionDrag {
  pointer: number;
  startX: number;
  startY: number;
  horizontal: boolean;
}

const formControl = 'button, a, input, select, textarea, [role="button"], [contenteditable="true"]';

export default function InboundMobileSettings({
  title,
  activeKey,
  sections,
  onSectionChange,
  onClose,
  saveLabel,
  saving,
  onSave,
}: InboundMobileSettingsProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savingNow = useRef(false);
  const drag = useRef<SectionDrag | null>(null);
  const activeIndex = sections.findIndex(({ key }) => key === activeKey);
  const opened = sections[activeIndex];

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  }, [activeKey]);

  function hideKeyboard() {
    if (!dismissMobileKeyboard()) return false;
    requestTelegramHideKeyboard();
    return true;
  }

  async function save() {
    if (savingNow.current || saving || hideKeyboard()) return;
    savingNow.current = true;
    try {
      await onSave();
    } finally {
      savingNow.current = false;
    }
  }

  function back() {
    if (savingNow.current || saving || hideKeyboard()) return;
    if (activeKey) onSectionChange('');
    else onClose();
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'touch' || !event.isPrimary || savingNow.current ||
        document.documentElement.hasAttribute('data-vela-keyboard') ||
        event.clientX < 24 || event.clientX > window.innerWidth - 24 ||
        (event.target instanceof Element && event.target.closest(formControl))) return;

    drag.current = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      horizontal: false,
    };
  }

  function dragSection(event: PointerEvent<HTMLElement>) {
    const movement = drag.current;
    if (!movement || movement.pointer !== event.pointerId) return;
    const delta = event.clientX - movement.startX;
    if (!movement.horizontal) {
      const vertical = Math.abs(event.clientY - movement.startY);
      if (vertical > 10 && vertical >= Math.abs(delta)) {
        drag.current = null;
        return;
      }
      if (Math.abs(delta) < 12 || Math.abs(delta) < vertical * 1.4) return;
      movement.horizontal = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const nextSection = sections[activeIndex - Math.sign(delta)];
    const offset = nextSection ? delta : delta / 6;
    event.currentTarget.style.translate = `${offset}px 0`;
  }

  function finishDrag(event: PointerEvent<HTMLElement>, cancelled = false) {
    const movement = drag.current;
    if (!movement || movement.pointer !== event.pointerId) return;
    drag.current = null;
    const surface = event.currentTarget;
    const offset = surface.style.translate;
    surface.style.removeProperty('translate');
    if (!movement.horizontal) return;

    const delta = event.clientX - movement.startX;
    const nextSection = sections[activeIndex - Math.sign(delta)];
    const threshold = Math.min(96, surface.clientWidth * 0.25);
    if (!cancelled && nextSection && Math.abs(delta) >= threshold) {
      onSectionChange(nextSection.key);
    } else if (offset && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      surface.animate([{ translate: offset }, { translate: '0 0' }], {
        duration: 160, easing: 'ease-out',
      });
    }
  }

  return (
    <main
      className="vela-inbound-settings"
      aria-labelledby="vela-inbound-settings-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) back();
      }}
    >
      <header className="vela-inbound-settings-header">
        <button
          type="button"
          className="vela-inbound-settings-back"
          aria-label={t('appearance.back', { defaultValue: 'Back' })}
          onMouseDown={(event) => event.preventDefault()}
          onClick={back}
          disabled={saving}
        >
          <LeftOutlined aria-hidden />
        </button>
        <h1 id="vela-inbound-settings-title" ref={headingRef} tabIndex={-1}>{opened?.label ?? title}</h1>
        <button
          type="button"
          className="vela-inbound-settings-save"
          disabled={saving}
          onMouseDown={(event) => event.preventDefault()}
          onClick={save}
        >
          <span className="vela-inbound-settings-save-label">{saving ? t('loading') : saveLabel}</span>
          <span className="vela-inbound-settings-done-label">{t('done')}</span>
        </button>
      </header>
      <div className="vela-inbound-settings-scroll" ref={scrollRef}>
        <nav className="vela-inbound-settings-directory" aria-label={title} hidden={!!opened}>
          {sections.map(({ key, label }) => (
            <button key={key} type="button" onClick={() => onSectionChange(key)}>
              <span>{label}</span>
              <RightOutlined aria-hidden />
            </button>
          ))}
        </nav>
        {sections.map(({ key, children }) => (
          <section
            className="vela-inbound-app-fields"
            key={key}
            hidden={opened?.key !== key}
            onPointerDown={startDrag}
            onPointerMove={dragSection}
            onPointerUp={finishDrag}
            onPointerCancel={(event) => finishDrag(event, true)}
            onLostPointerCapture={(event) => finishDrag(event, true)}
          >
            {children}
          </section>
        ))}
      </div>
    </main>
  );
}

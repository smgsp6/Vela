import { RightOutlined } from '@ant-design/icons';
import { useEffect, useEffectEvent, useRef, type PointerEvent, type ReactNode } from 'react';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import {
  isTelegramWebView,
  requestTelegramHideKeyboard,
  setTelegramMainAction,
} from '@/utils/telegramViewport';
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

function isTopLayer(layer: HTMLDivElement) {
  return !layer.inert &&
    !document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open');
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
  const native = isTelegramWebView();
  const layerRef = useRef<HTMLDivElement>(null);
  const savingNow = useRef(false);
  const configuration = useRef<string | undefined>(undefined);
  const drag = useRef<SectionDrag | null>(null);
  const activeIndex = sections.findIndex(({ key }) => key === activeKey);
  const opened = sections[activeIndex];

  async function save() {
    if (savingNow.current || saving) return;
    savingNow.current = true;
    try {
      await onSave();
    } finally {
      savingNow.current = false;
    }
  }

  const saveFromTelegram = useEffectEvent(() => {
    const layer = layerRef.current;
    if (!layer || !isTopLayer(layer)) return;
    if (dismissMobileKeyboard()) {
      requestTelegramHideKeyboard();
      return;
    }
    void save();
  });

  const syncMainAction = useEffectEvent((layer: HTMLDivElement) => {
    const visible = isTopLayer(layer);
    const style = getComputedStyle(layer);
    const color = style.getPropertyValue('--vela-main-button').trim();
    const textColor = style.getPropertyValue('--vela-main-ink').trim();
    const next = visible ? JSON.stringify([saveLabel, saving, color, textColor]) : '';
    if (next === configuration.current) return;
    configuration.current = next;
    setTelegramMainAction(visible ? {
      text: saveLabel, color, textColor, busy: saving, onPress: () => saveFromTelegram(),
    } : undefined);
  });

  useEffect(() => {
    const layer = layerRef.current;
    if (!native || !layer) return;

    const changes = new MutationObserver(() => syncMainAction(layer));
    changes.observe(layer, { attributes: true, attributeFilter: ['inert'] });
    changes.observe(document.body, { childList: true });
    changes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vi-theme'] });
    return () => {
      changes.disconnect();
      configuration.current = undefined;
      setTelegramMainAction();
    };
  }, [native]);

  useEffect(() => {
    if (native && layerRef.current) syncMainAction(layerRef.current);
  }, [native, saving, saveLabel]);

  function back() {
    if (savingNow.current || saving) return;
    if (opened) onSectionChange('');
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
    <MobilePanelSurface
      className="vela-inbound-app-editor vela-inbound-settings"
      id="vela-inbound-settings"
      layerRef={layerRef}
      mode="screen"
      title={opened?.label ?? title}
      nativeNavigation={native}
      onClose={back}
      scrollKey={opened?.key}
      footer={!native && (
        <button type="button" className="vela-inbound-settings-save" disabled={saving} onClick={save}>
          {saveLabel}
        </button>
      )}
    >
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
    </MobilePanelSurface>
  );
}

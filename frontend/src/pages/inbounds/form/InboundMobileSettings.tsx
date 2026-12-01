import { RightOutlined } from '@ant-design/icons';
import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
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
  const opened = sections.find(({ key }) => key === activeKey);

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
        <section className="vela-inbound-app-fields" key={key} hidden={opened?.key !== key}>
          {children}
        </section>
      ))}
    </MobilePanelSurface>
  );
}

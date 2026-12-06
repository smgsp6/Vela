import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import './MobileEditor.css';

function editorPopupContainer(trigger?: HTMLElement): HTMLElement {
  return trigger?.closest<HTMLElement>('.vela-mobile-panel-scroll') ?? trigger?.parentElement ?? document.body;
}

export interface MobileEditorSection {
  key: string;
  label: ReactNode;
  children: ReactNode;
}

interface MobileEditorProps {
  open: boolean;
  title: string;
  footer: ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
  afterClose?: () => void;
  zIndex?: number;
  className?: string;
  dismissKeyboardOnBack?: boolean;
  sections: MobileEditorSection[];
  activeKey?: string;
  onSectionChange?: (key: string) => void;
}

export default function MobileEditor({
  open,
  title,
  footer,
  onClose,
  closeDisabled,
  afterClose,
  zIndex,
  className,
  sections,
  activeKey,
  onSectionChange,
}: MobileEditorProps) {
  const headingId = useId();
  const wasOpen = useRef(false);
  const resetClosed = useEffectEvent(() => afterClose?.());
  const visibleKey = sections.find(({ key }) => key === activeKey)?.key ?? sections[0]?.key;

  useEffect(() => {
    if (wasOpen.current && !open) resetClosed();
    wasOpen.current = open;
  }, [open]);

  if (!open) return null;

  return (
    <MobilePanelSurface
      mode="screen"
      bottomBack
      className={['vela-mobile-editor', 'vela-management-task', 'vela-keyboard-stable-editor', className].filter(Boolean).join(' ')}
      title={title}
      onClose={onClose}
      closeDisabled={closeDisabled}
      footer={footer}
      zIndex={zIndex}
      scrollKey={visibleKey}
      navigation={onSectionChange && (
        <nav className="vela-mobile-editor-sections" aria-label={title}>
          {sections.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={visibleKey === key}
              onClick={() => onSectionChange(key)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
    >
      <ConfigProvider getPopupContainer={editorPopupContainer}>
        {sections.map(({ key, label, children }) => (
          <section
            className="vela-mobile-editor-card"
            key={key}
            aria-labelledby={`${headingId}-${key}`}
            hidden={!!onSectionChange && visibleKey !== key}
          >
            <h2 id={`${headingId}-${key}`}>{label}</h2>
            {children}
          </section>
        ))}
      </ConfigProvider>
    </MobilePanelSurface>
  );
}

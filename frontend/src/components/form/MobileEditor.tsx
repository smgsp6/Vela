import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from 'react';
import { ConfigProvider, Drawer } from 'antd';
import { LeftOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { registerTelegramBackAction } from '@/utils/telegramViewport';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import './MobileEditor.css';

function editorPopupContainer(trigger?: HTMLElement): HTMLElement {
  return (
    trigger?.closest<HTMLElement>('.vela-mobile-editor-scroll') ??
    trigger?.parentElement ??
    document.body
  );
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
  afterClose?: () => void;
  zIndex?: number;
  className?: string;
  dismissKeyboardOnBack?: boolean;
  pinSections?: boolean;
  sections: MobileEditorSection[];
  activeKey?: string;
  onSectionChange?: (key: string) => void;
}

export default function MobileEditor({
  open,
  title,
  footer,
  onClose,
  afterClose,
  zIndex,
  className,
  dismissKeyboardOnBack,
  pinSections,
  sections,
  activeKey,
  onSectionChange,
}: MobileEditorProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const visibleKey = sections.find(({ key }) => key === activeKey)?.key ?? sections[0]?.key;
  const closeFromTelegram = useEffectEvent(() => {
    if (dismissKeyboardOnBack && dismissMobileKeyboard()) return;
    // A nested confirmation keeps the editor mounted until it is answered.
    if (!document.querySelector('.ant-modal-wrap:not([style*="display: none"])')) onClose();
  });
  const closeFromHeader = () => {
    if (dismissKeyboardOnBack && dismissMobileKeyboard()) return;
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    return registerTelegramBackAction(() => closeFromTelegram(), 1);
  }, [open]);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [visibleKey]);

  const sectionNavigation = onSectionChange && (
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
  );

  return (
    <Drawer
      open={open}
      aria-label={title}
      closable={false}
      placement="bottom"
      size="100dvh"
      rootClassName={['vela-mobile-editor', className].filter(Boolean).join(' ')}
      zIndex={zIndex}
      onClose={onClose}
      afterOpenChange={(next) => {
        if (!next) afterClose?.();
      }}
      destroyOnHidden
      mask={{ closable: false }}
      footer={footer}
    >
      <header className="vela-editor-header">
        <button type="button" aria-label={t('close')} onClick={closeFromHeader}>
          <LeftOutlined aria-hidden />
        </button>
        <h1>{title}</h1>
      </header>
      {pinSections && sectionNavigation}
      <div className="vela-mobile-editor-scroll" ref={scroll}>
        {!pinSections && sectionNavigation}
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
      </div>
    </Drawer>
  );
}

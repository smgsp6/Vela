import { useId, type ReactNode } from 'react';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import './InboundMobileEditor.css';

interface InboundMobileEditorProps {
  title: string;
  activeKey: string;
  sections: { key: string; label: ReactNode; children: ReactNode }[];
  onSectionChange: (key: string) => void;
  onClose: () => void;
  footer: ReactNode;
}

export default function InboundMobileEditor({
  title,
  activeKey,
  sections,
  onSectionChange,
  onClose,
  footer,
}: InboundMobileEditorProps) {
  const id = useId();
  const selected = sections.find(({ key }) => key === activeKey) ?? sections[0];

  return (
    <MobilePanelSurface
      className="vela-inbound-app-editor"
      mode="screen"
      title={title}
      onClose={onClose}
      scrollKey={selected?.key}
      footer={footer}
      navigation={
        <nav className="vela-inbound-app-sections" aria-label={title}>
          {sections.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={selected?.key === key}
              aria-controls={`${id}-${key}`}
              onClick={() => onSectionChange(key)}
            >
              {label}
            </button>
          ))}
        </nav>
      }
    >
      {sections.map(({ key, children }) => (
        <section
          className="vela-inbound-app-fields"
          id={`${id}-${key}`}
          key={key}
          hidden={selected?.key !== key}
        >
          {children}
        </section>
      ))}
    </MobilePanelSurface>
  );
}

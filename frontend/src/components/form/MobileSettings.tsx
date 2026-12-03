import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { RightOutlined } from '@ant-design/icons';
import { Link, useLocation } from 'react-router';
import PanelBackLink, { type PanelBackState } from '@/components/PanelBackLink';
import './MobileSettings.css';

interface SettingsSection {
  key: string;
  label: string;
  to: string;
}

interface MobileSettingsProps {
  label: string;
  activeKey: string;
  sections: SettingsSection[];
  index?: boolean;
  backTo: string;
  saveLabel: string;
  saveDisabled: boolean;
  onSave: () => void;
  banner?: ReactNode;
  action?: ReactNode;
  notice: string;
  children: ReactNode;
}

export default function MobileSettings({
  label,
  activeKey,
  sections,
  index = false,
  backTo,
  saveLabel,
  saveDisabled,
  onSave,
  banner,
  action,
  notice,
  children,
}: MobileSettingsProps) {
  const { pathname } = useLocation();
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    root.current?.closest('.content-area')?.scrollTo(0, 0);
  }, [activeKey, index]);

  const selected = sections.find(({ key }) => key === activeKey);
  const heading = index ? label : (selected?.label ?? label);

  return (
    <div className="vela-mobile-settings" ref={root}>
      <header className="vela-settings-header">
        <PanelBackLink to={backTo} />
        <h1 className="vela-settings-title">{heading}</h1>
      </header>
      {banner}
      {index ? (
        <nav className="vela-management-card vela-settings-sections vela-management-section-links" aria-label={label}>
          {sections.map(({ key, label: sectionLabel, to }) => (
            <Link key={key} className="vela-management-section-row" to={to} state={{ panelBackTo: pathname } satisfies PanelBackState}>
              <span>{sectionLabel}</span>
              <RightOutlined aria-hidden />
            </Link>
          ))}
        </nav>
      ) : (
        <section className="vela-settings-content" aria-label={heading}>
          {children}
        </section>
      )}
      {(!saveDisabled || action) && (
        <div className="vela-settings-actions">
          <p>{notice}</p>
          <div className="vela-settings-action-row">
            {!saveDisabled && (
              <button type="button" onClick={onSave}>
                {saveLabel}
              </button>
            )}
            {action}
          </div>
        </div>
      )}
    </div>
  );
}

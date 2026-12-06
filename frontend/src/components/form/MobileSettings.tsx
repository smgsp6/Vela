import type { ReactNode } from 'react';
import { RightOutlined } from '@ant-design/icons';
import ManagementMobilePage, { ManagementSectionLink } from '@/components/ManagementMobilePage';
import { ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import './MobileSettings.css';

interface SettingsSection {
  key: string;
  label: string;
  to: string;
  icon: ReactNode;
}

interface MobileSettingsProps {
  label: string;
  activeKey: string;
  sections: SettingsSection[];
  index?: boolean;
  backTo: string;
  saveLabel: string;
  saveDisabled: boolean;
  saving?: boolean;
  onSave: () => void;
  banner?: ReactNode;
  action?: ReactNode;
  notice: string;
  children: ReactNode;
}

export default function MobileSettings({
  label, activeKey, sections, index = false, backTo, saveLabel, saveDisabled, saving,
  onSave, banner, action, notice, children,
}: MobileSettingsProps) {
  const heading = index ? label : (sections.find(({ key }) => key === activeKey)?.label ?? label);
  const footer = saveDisabled ? action : (
    <button type="button" onClick={onSave} disabled={saving} aria-busy={saving || undefined}>
      {saveLabel}
    </button>
  );

  return (
    <ManagementMobilePage title={heading} backTo={backTo} actions={footer}>
      {banner}
      {index ? (
        <nav className="vela-management-section-links" aria-label={label}>
          <ClientMobileGroup>
            {sections.map(({ key, label: sectionLabel, to, icon }) => (
              <ManagementSectionLink key={key} to={to}>
                <span className="vela-client-mobile-entry-icon" aria-hidden>{icon}</span>
                <span className="vela-client-mobile-entry-label">{sectionLabel}</span>
                <RightOutlined className="vela-client-mobile-chevron" aria-hidden />
              </ManagementSectionLink>
            ))}
          </ClientMobileGroup>
        </nav>
      ) : (
        <section className="vela-managed-settings" aria-label={heading}>{children}</section>
      )}
      {footer && <p className="vela-management-note">{notice}</p>}
    </ManagementMobilePage>
  );
}

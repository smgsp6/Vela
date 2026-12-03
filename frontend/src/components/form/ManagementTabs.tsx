import { useContext, useState } from 'react';
import { Tabs, type TabsProps } from 'antd';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { ManagementPageActions } from '@/components/ManagementMobilePage';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import './MobileSettings.css';

type Props = TabsProps & { mobileInitialKey?: string };

function MobileManagementSections({ items = [], onChange, destroyOnHidden, mobileInitialKey }: Props) {
  const actions = useContext(ManagementPageActions);
  const [openKey, setOpenKey] = useState(mobileInitialKey);
  const [visited, setVisited] = useState<string[]>(mobileInitialKey ? [mobileInitialKey] : []);
  const available = items.filter((item) => !item.disabled);

  if (!available.length) return null;
  if (items.length === 1) return <>{available[0].children}</>;

  function open(key: string) {
    setOpenKey(key);
    setVisited((previous) => previous.includes(key) ? previous : [...previous, key]);
    onChange?.(key);
  }

  return (
    <>
      <div className="vela-managed-section-directory">
        <ClientMobileGroup>
          {items.map(({ key, label, disabled }) => (
            <ClientMobileEntry key={key} disabled={disabled} onClick={() => open(key)}>
              {label}
            </ClientMobileEntry>
          ))}
        </ClientMobileGroup>
      </div>
      {available.map((item) => {
        const visible = openKey === item.key;
        const preserve = !(item.destroyOnHidden ?? destroyOnHidden);
        if (!visible && !item.forceRender && !(preserve && visited.includes(item.key))) return null;
        return (
          <MobilePanelSurface key={item.key} mode="screen" title={item.label} visible={visible}
            className="vela-management-task vela-managed-section" bottomBack
            footer={actions} onClose={() => setOpenKey(undefined)}>
            {item.children}
          </MobilePanelSurface>
        );
      })}
    </>
  );
}

export default function ManagementTabs({ mobileInitialKey, ...props }: Props) {
  const { isMobile } = useMediaQuery();
  return isMobile ? <MobileManagementSections {...props} mobileInitialKey={mobileInitialKey} /> : <Tabs {...props} />;
}

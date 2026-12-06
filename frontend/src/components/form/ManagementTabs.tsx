import { useContext, useState, type ReactNode } from 'react';
import { Tabs, type TabsProps } from 'antd';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { ManagementPageActions } from '@/components/ManagementMobilePage';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { catTabLabel } from '@/pages/settings/catTabLabel';
import './MobileSettings.css';

type ManagementTabItem = NonNullable<TabsProps['items']>[number] & { icon?: ReactNode };
type Props = Omit<TabsProps, 'items'> & { items?: ManagementTabItem[]; mobileInitialKey?: string };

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
          {items.map(({ key, label, icon, disabled }) => (
            <ClientMobileEntry key={key} icon={icon} disabled={disabled} onClick={() => open(key)}>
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

export default function ManagementTabs({ mobileInitialKey, items, ...props }: Props) {
  const { isMobile } = useMediaQuery();
  if (isMobile) return <MobileManagementSections {...props} items={items} mobileInitialKey={mobileInitialKey} />;
  return <Tabs {...props} items={items?.map(({ icon, label, ...item }) => ({
    ...item, label: icon ? catTabLabel(icon, label, false) : label,
  }))} />;
}

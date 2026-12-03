import { useId, useState, type KeyboardEvent } from 'react';
import { Tabs, type TabsProps } from 'antd';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import '../ManagementMobile.css';

function MobileManagementTabs({
  activeKey, defaultActiveKey, items = [], onChange, destroyOnHidden, className,
}: TabsProps) {
  const id = useId();
  const [local, setLocal] = useState(defaultActiveKey);
  const current = items.find((item) => item.key === (activeKey ?? local) && !item.disabled) ??
    items.find((item) => !item.disabled);
  const [visited, setVisited] = useState(() => new Set(current ? [current.key] : []));
  if (current && !visited.has(current.key)) setVisited(new Set([...visited, current.key]));

  function activate(key: string) {
    if (key === current?.key) return;
    setLocal(key);
    onChange?.(key);
  }

  function onKey(event: KeyboardEvent<HTMLButtonElement>, key: string) {
    const enabled = items.filter((item) => !item.disabled);
    const index = enabled.findIndex((item) => item.key === key);
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 :
      event.key === 'ArrowLeft' ? (index + enabled.length - 1) % enabled.length :
        event.key === 'ArrowRight' ? (index + 1) % enabled.length : -1;
    const next = enabled[nextIndex];
    if (!next) return;
    event.preventDefault();
    activate(next.key);
    document.getElementById(id + '-tab-' + next.key)?.focus({ preventScroll: true });
  }

  return (
    <div className={['vela-management-tabs', className].filter(Boolean).join(' ')}>
      <div className="vela-management-tab-list" role="tablist">
        {items.map((item) => {
          const selected = item.key === current?.key;
          return (
            <button key={item.key} id={id + '-tab-' + item.key} type="button"
              role="tab" aria-selected={selected} tabIndex={selected ? 0 : -1}
              aria-controls={id + '-panel-' + item.key} disabled={item.disabled}
              onClick={() => activate(item.key)} onKeyDown={(event) => onKey(event, item.key)}>
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) => {
        const selected = item.key === current?.key;
        const render = selected || item.forceRender || (!(item.destroyOnHidden ?? destroyOnHidden) && visited.has(item.key));
        return (
          <section key={item.key} role="tabpanel" hidden={!selected}
            id={id + '-panel-' + item.key} aria-labelledby={id + '-tab-' + item.key}>
            {render ? item.children : null}
          </section>
        );
      })}
    </div>
  );
}

export default function ManagementTabs(props: TabsProps) {
  const { isMobile } = useMediaQuery();
  return isMobile ? <MobileManagementTabs {...props} /> : <Tabs {...props} />;
}

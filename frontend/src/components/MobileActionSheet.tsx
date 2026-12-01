import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CloseOutlined } from '@ant-design/icons';
import { Drawer, type MenuProps } from 'antd';
import { useTranslation } from 'react-i18next';
import { registerTelegramBackAction } from '@/utils/telegramViewport';
import './MobileActionSheet.css';

interface MobileActionSheetProps {
  title: string;
  items: MenuProps['items'];
  onSelect: (key: string) => void;
  onClose: () => void;
}

export default function MobileActionSheet({
  title,
  items,
  onSelect,
  onClose,
}: MobileActionSheetProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const pending = useRef<string | undefined>(undefined);
  const close = useEffectEvent(() => setOpen(false));
  useEffect(() => {
    if (open) return registerTelegramBackAction(() => close(), 2);
  }, [open]);

  return (
    <Drawer
      open={open}
      aria-label={title}
      placement="bottom"
      rootClassName="vela-action-sheet"
      size="auto"
      closable={false}
      onClose={() => setOpen(false)}
      afterOpenChange={(visible) => {
        if (visible) return;
        const key = pending.current;
        pending.current = undefined;
        onClose();
        if (key !== undefined) onSelect(key);
      }}
    >
      <header className="vela-action-sheet-header">
        <h2>{title}</h2>
        <button type="button" aria-label={t('close')} onClick={() => setOpen(false)}>
          <CloseOutlined aria-hidden />
        </button>
      </header>
      <ul className="vela-action-sheet-list">
        {items?.map((item, index) => {
          if (!item) return null;
          if (item.type === 'divider') {
            return <li key={item.key ?? index} aria-hidden="true" className="vela-action-sheet-divider" />;
          }
          if (item.type === 'group' || ('children' in item && item.children)) return null;
          return (
            <li key={item.key}>
              <button
                type="button"
                disabled={item.disabled || !open}
                data-danger={item.danger || undefined}
                onClick={() => {
                  pending.current = String(item.key);
                  setOpen(false);
                }}
              >
                {item.icon && <span aria-hidden="true">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Drawer>
  );
}

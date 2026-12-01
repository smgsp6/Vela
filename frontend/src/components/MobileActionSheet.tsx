import type { MenuProps } from 'antd';

import MobilePanelSurface from './MobilePanelSurface';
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
  return (
    <MobilePanelSurface className="vela-action-sheet" mode="sheet" title={title} onClose={onClose} telegramBack={false}>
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
                disabled={item.disabled}
                data-danger={('danger' in item && item.danger) || undefined}
                onClick={() => {
                  onClose();
                  onSelect(String(item.key));
                }}
              >
                {item.icon && <span aria-hidden="true">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </MobilePanelSurface>
  );
}

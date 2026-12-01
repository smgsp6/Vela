import type { ReactNode } from 'react';
import { CloseOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import './MobileDirectory.css';

export function MobileDirectorySearch({
  placeholder,
  value,
  onChange,
  children,
}: {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="vela-phone-search" role="search">
      <SearchOutlined aria-hidden />
      <input
        type="search"
        aria-label={t('search')}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button type="button" aria-label={t('clear')} onClick={() => onChange('')}>
          <CloseOutlined aria-hidden />
        </button>
      )}
      {children}
    </div>
  );
}

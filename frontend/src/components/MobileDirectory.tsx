import type { ReactNode, Ref } from 'react';
import { CloseOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import './MobileDirectory.css';

export function MobileDirectorySearch({
  placeholder,
  value,
  onChange,
  children,
  inputRef,
  clearable = true,
}: {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  children?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  clearable?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="vela-phone-search" role="search">
      <SearchOutlined aria-hidden />
      <input
        ref={inputRef}
        type="search"
        aria-label={t('search')}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && clearable && (
        <button type="button" aria-label={t('clear')} onClick={() => onChange('')}>
          <CloseOutlined aria-hidden />
        </button>
      )}
      {children}
    </div>
  );
}

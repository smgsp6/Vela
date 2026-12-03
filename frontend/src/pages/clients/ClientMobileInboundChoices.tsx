import { useState } from 'react';
import { CheckOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';

export default function ClientMobileInboundChoices({ options, value, onChange, label }: {
  options: { value: number; label: string }[];
  value: number[];
  onChange: (value: number[]) => void;
  label: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const visible = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));
  const allSelected = options.every((option) => value.includes(option.value));

  return (
    <div className="vela-client-mobile-stack" data-client-inbound-choices>
      <label className="vela-client-choice-search">
        <SearchOutlined aria-hidden />
        <input type="search" aria-label={label} placeholder={t('search')} value={search}
          onChange={(event) => setSearch(event.currentTarget.value)} />
      </label>
      <ClientMobileGroup title={label}>
        <ClientMobileEntry next={false} pressed={allSelected} endIcon={allSelected && <CheckOutlined />}
          onClick={() => onChange(allSelected ? [] : options.map((option) => option.value))}>
          {t('pages.clients.selectAll')}
        </ClientMobileEntry>
        {visible.map((option) => {
          const selected = value.includes(option.value);
          return (
            <ClientMobileEntry key={option.value} next={false} pressed={selected}
              endIcon={selected && <CheckOutlined />}
              onClick={() => onChange(selected ? value.filter((id) => id !== option.value) : [...value, option.value])}>
              {option.label}
            </ClientMobileEntry>
          );
        })}
        {visible.length === 0 && <p className="vela-client-mobile-hint" role="status">{t('noData')}</p>}
      </ClientMobileGroup>
    </div>
  );
}

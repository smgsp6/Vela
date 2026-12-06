import { CheckOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import SelectAllClearButtons from '@/components/form/SelectAllClearButtons';

interface Props {
  options: { label: string; value: number }[];
  value: number[];
  onChange: (value: number[]) => void;
  inline?: boolean;
  describedBy?: string;
}

export default function ClientInboundChoices({ options, value, onChange, inline = false, describedBy }: Props) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const term = search.trim().toLocaleLowerCase();
  const shown = options.length > 1
    ? options.filter(({ label }) => label.toLocaleLowerCase().includes(term))
    : options;

  return (
    <div className={inline ? 'vela-client-inbound-choices vela-client-inline-choices' : 'vela-client-inbound-choices vela-form-picker'}
      role="group" aria-label={t('pages.clients.attachedInbounds')} aria-describedby={describedBy}>
      {!inline && options.length > 1 && <SelectAllClearButtons options={options} value={value} onChange={onChange} />}
      {options.length > 1 && (
        <input type="search" enterKeyHint="search" aria-label={t('search')}
          placeholder={t('search')} value={search} onChange={(event) => setSearch(event.target.value)} />
      )}
      <ClientMobileGroup>
        {shown.map(({ label, value: id }) => {
          const selected = value.includes(id);
          return (
            <ClientMobileEntry key={id} next={false} pressed={selected}
              endIcon={inline && <span className="vela-client-inbound-indicator">{selected && <CheckOutlined />}</span>}
              detail={selected ? t('pages.clients.inboundRemoveAction') : inline ? t('pages.clients.inboundAddAction') : undefined}
              onClick={() => onChange(selected ? value.filter((entry) => entry !== id) : [...value, id])}>
              {label}
            </ClientMobileEntry>
          );
        })}
        {shown.length === 0 && <p className="vela-client-mobile-hint" role="status">{t('noData')}</p>}
      </ClientMobileGroup>
    </div>
  );
}

import { CheckOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MobileDirectorySearch } from '@/components/MobileDirectory';
import './InboundSettingChoices.css';

interface InboundSettingChoicesProps<Value extends string | number> {
  options: readonly { value: Value; label: string; disabled?: boolean }[];
  value: Value;
  label: string;
  readOnly: boolean;
  searchable?: boolean;
  onChoose: (value: Value) => void;
}

export default function InboundSettingChoices<Value extends string | number>({
  options,
  value,
  label,
  readOnly,
  searchable = true,
  onChoose,
}: InboundSettingChoicesProps<Value>) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const choices = readOnly
    ? options.filter((option) => option.value === value)
    : options.filter((option) => option.label.toLowerCase().includes(search));

  return (
    <div className="vela-inbound-setting-choices">
      {!readOnly && searchable && (
        <MobileDirectorySearch placeholder={t('search')} value={query} onChange={setQuery} />
      )}
      <div className="vela-inbound-setting-options" aria-label={label} role="group">
        {choices.map((choice) => (
          <button
            key={choice.value}
            type="button"
            data-setting-option={choice.value}
            disabled={readOnly || choice.disabled}
            aria-pressed={choice.value === value}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChoose(choice.value)}
          >
            <span>{choice.label}</span>
            {choice.value === value && <CheckOutlined aria-hidden />}
          </button>
        ))}
        {choices.length === 0 && <p role="status">{readOnly ? value : t('noData')}</p>}
      </div>
    </div>
  );
}

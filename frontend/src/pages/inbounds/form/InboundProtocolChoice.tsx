import { CheckOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MobileDirectorySearch } from '@/components/MobileDirectory';

interface InboundProtocolChoiceProps {
  options: readonly { value: string; label: string }[];
  value: string;
  readOnly: boolean;
  onChoose: (value: string) => void;
}

export default function InboundProtocolChoice({
  options,
  value,
  readOnly,
  onChoose,
}: InboundProtocolChoiceProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const choices = readOnly
    ? options.filter((option) => option.value === value)
    : options.filter((option) => option.label.toLowerCase().includes(search));

  return (
    <div className="vela-inbound-protocol-choice">
      {!readOnly && (
        <MobileDirectorySearch placeholder={t('search')} value={query} onChange={setQuery} />
      )}
      <div className="vela-inbound-protocol-options" aria-label={t('pages.inbounds.protocol')} role="group">
        {choices.map((choice) => (
          <button
            key={choice.value}
            type="button"
            data-protocol-option={choice.value}
            disabled={readOnly}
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

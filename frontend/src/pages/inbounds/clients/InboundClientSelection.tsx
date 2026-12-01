import { Checkbox } from 'antd';
import { useTranslation } from 'react-i18next';

interface Entry {
  email: string;
  enable: boolean;
  comment?: string;
  group?: string;
  alreadyAttached?: boolean;
}

export default function InboundClientSelection({
  rows,
  selected,
  onChange,
}: {
  rows: readonly Entry[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const checked = new Set(selected);
  const available = rows.filter((row) => !row.alreadyAttached).map((row) => row.email);
  const all = available.length > 0 && available.every((email) => checked.has(email));

  function toggle(emails: readonly string[], add: boolean) {
    const next = new Set(checked);
    for (const email of emails) {
      if (add) next.add(email);
      else next.delete(email);
    }
    onChange([...next]);
  }

  if (!rows.length) return <p className="vela-inbound-selection-empty">{t('noData')}</p>;

  return (
    <div className="vela-inbound-selection">
      <Checkbox
        checked={all}
        disabled={available.length === 0}
        indeterminate={!all && available.some((email) => checked.has(email))}
        onChange={(event) => toggle(available, event.target.checked)}
      >
        {t('pages.inbounds.selectAll')}
      </Checkbox>
      {rows.map((row) => (
        <Checkbox
          key={row.email}
          checked={checked.has(row.email)}
          disabled={row.alreadyAttached}
          onChange={(event) => toggle([row.email], event.target.checked)}
        >
          <span className="vela-inbound-selection-name">{row.email}</span>
          <small>{[
            row.comment ?? row.group,
            row.alreadyAttached
              ? t('pages.inbounds.attachExistingStatusAttached')
              : t(row.enable ? 'enable' : 'pages.inbounds.attachClientsStatusDisabled'),
          ].filter(Boolean).join(' · ')}</small>
        </Checkbox>
      ))}
    </div>
  );
}

import { PlusOutlined } from '@ant-design/icons';
import { Controller, useFieldArray, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { HeaderMapEditor } from '@/components/form';
import { RandomUtil } from '@/utils';
import InboundSettingField from '../InboundSettingField';

export function ProtocolAccounts() {
  const { t } = useTranslation();
  const { control } = useFormContext();
  const { fields, append, remove } = useFieldArray({ control, name: 'settings.accounts' });
  return (
    <div className="vela-protocol-list">
      {fields.length === 0 && <p className="vela-protocol-note">{t('noData')}</p>}
      {fields.map((field, index) => (
        <section className="vela-basic-fields vela-protocol-account" key={field.id} data-protocol-account>
          <InboundSettingField name={`settings.accounts.${index}.user`} label={t('username')} kind="text" technical />
          <InboundSettingField name={`settings.accounts.${index}.pass`} label={t('password')} kind="text" secret />
          <button type="button" className="vela-protocol-action" onClick={() => remove(index)}>{t('remove')}</button>
        </section>
      ))}
      <button
        type="button"
        className="vela-protocol-action"
        onClick={() => append({
          user: RandomUtil.randomLowerAndNum(8),
          pass: RandomUtil.randomLowerAndNum(12),
        })}
      >
        <PlusOutlined aria-hidden /> {t('add')}
      </button>
    </div>
  );
}

export function ProtocolStringList({
  name,
  label,
  hint,
  placeholder,
  suggestions = [],
  separator,
  emptyFallback,
  secret,
}: {
  name: string;
  label: string;
  hint?: string;
  placeholder?: (index: number) => string;
  suggestions?: string[];
  separator?: RegExp;
  emptyFallback?: string[];
  secret?: boolean;
}) {
  const { t } = useTranslation();
  const { control } = useFormContext();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => {
        const values: string[] = Array.isArray(field.value) ? field.value : [];
        const replace = (index: number, replacement: string[]) => {
          const next = [...values.slice(0, index), ...replacement, ...values.slice(index + 1)];
          field.onChange(next.length ? next : emptyFallback ?? []);
        };
        return (
          <div className="vela-basic-fields vela-protocol-list-item" role="group" aria-label={label}>
            <h2>{label}</h2>
            {hint && <p className="vela-protocol-note">{hint}</p>}
            {values.map((value, index) => (
              <div className="vela-protocol-edit-line" key={index}>
                <input
                  aria-label={`${label} ${index + 1}`}
                  type={secret ? 'password' : 'text'}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={placeholder?.(index)}
                  value={value}
                  onChange={(event) => replace(index, [event.currentTarget.value])}
                  onBlur={(event) => {
                    if (separator) {
                      const tokens = event.currentTarget.value.split(separator).map((part) => part.trim()).filter(Boolean);
                      if (tokens.length !== 1 || tokens[0] !== value) replace(index, tokens);
                    }
                    field.onBlur();
                  }}
                />
                <button type="button" className="vela-protocol-action" onClick={() => replace(index, [])}>{t('remove')}</button>
              </div>
            ))}
            {suggestions.length > 0 && (
              <div className="vela-protocol-actions">
                {suggestions.map((suggestion) => (
                  <button type="button" className="vela-protocol-action" key={suggestion}
                    disabled={values.includes(suggestion)} onClick={() => field.onChange([...values, suggestion])}>
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="vela-protocol-action" onClick={() => field.onChange([...values, ''])}>
              <PlusOutlined aria-hidden /> {t('add')}
            </button>
          </div>
        );
      }}
    />
  );
}

export function ProtocolPortMap() {
  const { control } = useFormContext();
  return (
    <Controller name="settings.portMap" control={control} render={({ field }) => (
      <HeaderMapEditor mobile mode="v1" value={field.value} onChange={field.onChange} />
    )} />
  );
}

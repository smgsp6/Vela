import { CloseOutlined, DownOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { useController, useFormContext, type ControllerRenderProps, type FieldPath, type UseControllerProps } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import FormSelect from '@/components/form/FormSelect';
import type { InboundFormValues } from '@/schemas/forms/inbound-form';
import { IntlUtil } from '@/utils';

type FieldName = FieldPath<InboundFormValues>;

export type SettingFieldProps = {
  name: FieldName | `settings.${string}` | `streamSettings.${string}`;
  label: string;
  note?: string;
  rules?: UseControllerProps<InboundFormValues, FieldName>['rules'];
  disabled?: boolean;
} & (
  | { kind: 'text'; placeholder?: string; technical?: boolean; secret?: boolean; suggestions?: string[]; multiline?: boolean; onTextChange?: (value: string) => void; transformText?: (value: string) => unknown; formatText?: (value: unknown) => string }
  | { kind: 'number'; min?: number; max?: number; step?: number; scale?: number; placeholder?: string; initial?: number; constrainOnBlur?: boolean; trimLeadingZeros?: boolean }
  | { kind: 'select'; options: readonly { value: string; label: string; disabled?: boolean }[]; onSelect?: (value: string) => void; clearOnEmpty?: boolean; presentation?: 'sheet' }
  | { kind: 'toggle'; defaultOn?: boolean; onToggle?: (value: boolean) => void }
  | { kind: 'date' }
);

function SettingTextInput({
  field, common, label, placeholder, technical, secret, suggestions, multiline, onTextChange, transformText, formatText,
}: Extract<SettingFieldProps, { kind: 'text' }> & {
  field: ControllerRenderProps<InboundFormValues, FieldName>;
  common: ComponentProps<'input'> & { id: string };
}) {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  const value = formatText?.(field.value) ??
    (typeof field.value === 'number' || typeof field.value === 'string' ? String(field.value) : '');
  const change = (value: string) => {
    field.onChange(transformText ? transformText(value) : value);
    onTextChange?.(value);
  };
  if (multiline) {
    const { id, name, disabled } = common;
    return <textarea id={id} name={name} disabled={disabled} onBlur={field.onBlur} ref={field.ref}
      aria-describedby={common['aria-describedby']} aria-invalid={common['aria-invalid']}
      value={value} rows={4} placeholder={placeholder} onChange={(event) => change(event.currentTarget.value)} />;
  }
  const control = (
    <input
      {...common}
      ref={field.ref}
      type={secret && !revealed ? 'password' : 'text'}
      list={suggestions?.length ? `${common.id}-suggestions` : undefined}
      value={value}
      placeholder={placeholder}
      autoCapitalize={technical || secret ? 'none' : undefined}
      autoComplete={secret ? 'new-password' : technical ? 'off' : undefined}
      spellCheck={technical || secret ? false : undefined}
      onChange={(event) => change(event.currentTarget.value)}
    />
  );
  if (secret) {
    return (
      <div className="vela-protocol-edit-line">
        {control}
        <button type="button" className="vela-protocol-action" aria-controls={common.id}
          aria-label={t(revealed ? 'pages.inbounds.protocolMobile.hideSecret' : 'pages.inbounds.protocolMobile.showSecret', { field: label })}
          onClick={() => setRevealed(!revealed)}>
          {t(revealed ? 'pages.inbounds.protocolMobile.hide' : 'pages.inbounds.protocolMobile.show')}
        </button>
      </div>
    );
  }
  return (
    <>
      {control}
      {suggestions && (
        <datalist id={`${common.id}-suggestions`}>
          {suggestions.map((value) => <option key={value} value={value} />)}
        </datalist>
      )}
    </>
  );
}

export default function InboundSettingField(props: SettingFieldProps) {
  const { name, label, note, rules } = props;
  const { t } = useTranslation();
  const id = useId();
  const { control } = useFormContext<InboundFormValues>();
  const { field, fieldState } = useController({
    name: name as FieldName,
    control,
    rules,
    defaultValue: props.kind === 'number' ? props.initial : undefined,
  });
  const error = fieldState.error?.message;
  const describedBy = [note && `${id}-note`, error && `${id}-error`].filter(Boolean).join(' ');
  const common = {
    id,
    name,
    disabled: props.disabled,
    onBlur: field.onBlur,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': error ? true : undefined,
  };

  let input: ReactNode;
  switch (props.kind) {
    case 'text':
      input = <SettingTextInput {...props} common={common} field={field} />;
      break;
    case 'number': {
      const scale = props.scale ?? 1;
      const value = typeof field.value === 'number' ? field.value : null;
      input = (
        <input
          {...common}
          ref={field.ref}
          type="number"
          inputMode={props.step && props.step < 1 ? 'decimal' : 'numeric'}
          min={props.min}
          max={props.max}
          step={props.step ?? 1}
          placeholder={props.placeholder}
          onBlur={(event) => {
            const next = event.currentTarget.valueAsNumber;
            if (props.constrainOnBlur && Number.isFinite(next)) {
              const constrained = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, next));
              if (next !== constrained) field.onChange(constrained);
            }
            field.onBlur();
          }}
          value={value === null ? '' : scale === 1 ? value : Math.round(value / scale * 100) / 100}
          onChange={(event) => {
            const input = event.currentTarget;
            if (props.trimLeadingZeros && /^0\d/.test(input.value)) {
              input.value = input.value.replace(/^0+(?=\d)/, '');
            }
            const next = input.valueAsNumber;
            if (Number.isNaN(next)) field.onChange(props.scale ? 0 : null);
            else field.onChange(scale === 1 ? next : Math.round(next * scale));
          }}
        />
      );
      break;
    }
    case 'select': {
      const value = typeof field.value === 'string' ? field.value : '';
      const change = (next: string) => {
        field.onChange(props.clearOnEmpty && !next ? undefined : next);
        props.onSelect?.(next);
      };
      if (props.presentation === 'sheet') {
        input = (
          <FormSelect
            {...common}
            ref={field.ref}
            value={value}
            options={[...props.options]}
            onChange={change}
            presentation="sheet"
          />
        );
        break;
      }
      input = (
        <div className="vela-basic-select">
          <select
            {...common}
            ref={field.ref}
            value={value}
            onChange={(event) => change(event.currentTarget.value)}
          >
            {!props.options.some((option) => option.value === value) && <option value={value}>{value}</option>}
            {props.options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
          </select>
          <DownOutlined aria-hidden />
        </div>
      );
      break;
    }
    case 'toggle': {
      const checked = field.value == null ? Boolean(props.defaultOn) : Boolean(field.value);
      input = (
        <button
          {...common}
          ref={field.ref}
          type="button"
          role="switch"
          aria-checked={checked}
          onClick={() => {
            field.onChange(!checked);
            props.onToggle?.(!checked);
          }}
        >
          <span aria-hidden />
        </button>
      );
      break;
    }
    case 'date': {
      const selected = typeof field.value === 'number' && field.value > 0 ? dayjs(field.value) : null;
      input = (
        <div className="vela-basic-date">
          <div className="vela-basic-date-control">
            <span className="vela-basic-date-value" data-empty={!selected || undefined} aria-hidden="true">
              {selected ? IntlUtil.formatDate(selected.valueOf()) : t('pages.settings.datepickerPlaceholder')}
            </span>
            <input
              {...common}
              ref={field.ref}
              type="datetime-local"
              step={1}
              value={selected?.format('YYYY-MM-DD[T]HH:mm:ss') ?? ''}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (!value) field.onChange(0);
                else if (event.currentTarget.validity.valid) field.onChange(dayjs(value).valueOf());
              }}
            />
          </div>
          {selected && (
            <button type="button" aria-label={t('clear')} aria-controls={id} disabled={props.disabled}
              onClick={() => field.onChange(0)}>
              <CloseOutlined aria-hidden />
            </button>
          )}
        </div>
      );
      break;
    }
  }

  return (
    <div className="vela-basic-field" data-kind={props.kind} data-inbound-field={name} tabIndex={-1}>
      <label htmlFor={id}>{label}</label>
      {input}
      {note && <p id={`${id}-note`}>{note}</p>}
      {error && <p id={`${id}-error`} role="alert">{t(error, { defaultValue: error })}</p>}
    </div>
  );
}

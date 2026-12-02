import { CloseOutlined, DownOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useId } from 'react';
import { useController, useFormContext, type UseControllerProps } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { InboundFormValues } from '@/schemas/forms/inbound-form';

type FieldName =
  | 'enable' | 'remark' | 'listen' | 'port' | 'shareAddrStrategy' | 'shareAddr'
  | 'subSortIndex' | 'excludeFromSub' | 'disableFlow' | 'total' | 'trafficReset'
  | 'trafficResetDay' | 'preserveClientTraffic' | 'expiryTime';

type FieldProperties = {
  name: FieldName;
  label: string;
  note?: string;
  rules?: UseControllerProps<InboundFormValues, FieldName>['rules'];
} & (
  | { kind: 'text'; placeholder?: string; technical?: boolean }
  | { kind: 'number'; min?: number; max?: number; step?: number; scale?: number }
  | { kind: 'select'; options: readonly { value: string; label: string }[] }
  | { kind: 'toggle' }
  | { kind: 'date' }
);

export default function InboundBasicField(props: FieldProperties) {
  const { name, label, note, rules } = props;
  const { t } = useTranslation();
  const id = useId();
  const { control } = useFormContext<InboundFormValues>();
  const { field, fieldState } = useController({ name, control, rules });
  const error = fieldState.error?.message;
  const describedBy = [note && `${id}-note`, error && `${id}-error`].filter(Boolean).join(' ');
  const common = {
    id,
    name,
    onBlur: field.onBlur,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': error ? true : undefined,
  };

  let input;
  switch (props.kind) {
    case 'text':
      input = (
        <input
          {...common}
          ref={field.ref}
          type="text"
          value={typeof field.value === 'string' ? field.value : ''}
          placeholder={props.placeholder}
          autoCapitalize={props.technical ? 'none' : undefined}
          autoComplete={props.technical ? 'off' : undefined}
          spellCheck={props.technical ? false : undefined}
          onChange={(event) => field.onChange(event.currentTarget.value)}
        />
      );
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
          value={value === null ? '' : scale === 1 ? value : Math.round(value / scale * 100) / 100}
          onChange={(event) => {
            const next = event.currentTarget.valueAsNumber;
            if (Number.isNaN(next)) field.onChange(props.scale ? 0 : null);
            else field.onChange(scale === 1 ? next : Math.round(next * scale));
          }}
        />
      );
      break;
    }
    case 'select': {
      const value = typeof field.value === 'string' ? field.value : '';
      input = (
        <div className="vela-basic-select">
          <select
            {...common}
            ref={field.ref}
            value={value}
            onChange={(event) => field.onChange(event.currentTarget.value)}
          >
            {!props.options.some((option) => option.value === value) && <option value={value}>{value}</option>}
            {props.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <DownOutlined aria-hidden />
        </div>
      );
      break;
    }
    case 'toggle':
      input = (
        <button
          {...common}
          ref={field.ref}
          type="button"
          role="switch"
          aria-checked={Boolean(field.value)}
          onClick={() => field.onChange(!field.value)}
        >
          <span aria-hidden />
        </button>
      );
      break;
    case 'date': {
      const selected = typeof field.value === 'number' && field.value > 0 ? dayjs(field.value) : null;
      input = (
        <div className="vela-basic-date">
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
          {selected && (
            <button type="button" aria-label={t('clear')} onClick={() => field.onChange(0)}>
              <CloseOutlined aria-hidden />
            </button>
          )}
        </div>
      );
      break;
    }
  }

  return (
    <div className="vela-basic-field" data-kind={props.kind}>
      <label htmlFor={id}>{label}</label>
      {input}
      {note && <p id={`${id}-note`}>{note}</p>}
      {error && <p id={`${id}-error`} role="alert">{t(error, { defaultValue: error })}</p>}
    </div>
  );
}

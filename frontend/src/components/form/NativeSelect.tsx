import type { ComponentPropsWithRef } from 'react';

import './NativeSelect.css';

export interface NativeSelectProps<Value extends string | number> extends Omit<
  ComponentPropsWithRef<'select'>,
  'value' | 'defaultValue' | 'onChange' | 'multiple' | 'children' | 'size'
> {
  value?: Value | null;
  onChange?: (value: Value) => void;
  options: readonly { value: Value; label: string | number; disabled?: boolean }[];
  placeholder?: string;
  size?: 'small' | 'middle' | 'large';
}

export function NativeSelect<Value extends string | number>({
  value,
  options,
  onChange,
  placeholder,
  disabled,
  className,
  style,
  size,
  ...props
}: NativeSelectProps<Value>) {
  const selected = options.findIndex((option) => Object.is(option.value, value));
  const hasUnlistedValue = selected < 0 && value != null;
  return (
    <select
      {...props}
      className={['native-select', className].filter(Boolean).join(' ')}
      data-size={size}
      disabled={disabled}
      value={selected < 0 ? '' : String(selected)}
      onChange={(event) => {
        const option = options[Number(event.target.value)];
        if (event.target.value !== '' && option && !option.disabled) onChange?.(option.value);
      }}
      style={style}
    >
      {selected < 0 && (
        <option value="" disabled={!hasUnlistedValue} hidden={!hasUnlistedValue}>
          {hasUnlistedValue ? String(value) : (placeholder ?? '')}
        </option>
      )}
      {options.map((option, index) => (
        <option key={String(index)} value={String(index)} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

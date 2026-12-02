import {
  AutoComplete as DesktopAutoComplete,
  Button as DesktopButton,
  ConfigProvider,
  Divider as DesktopDivider,
  Form as AntForm,
  Input as DesktopInput,
  InputNumber as DesktopNumber,
  Space as DesktopSpace,
  Switch as DesktopSwitch,
  Typography as DesktopTypography,
} from 'antd';
import { CloseOutlined, DeleteOutlined } from '@ant-design/icons';
import {
  Children, cloneElement, createContext, isValidElement, useContext, useId,
  type ComponentProps, type ReactElement, type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

const MobileMask = createContext(false);
export const MobileMaskControls = MobileMask.Provider;

function useDisabled(disabled?: boolean) {
  const { componentDisabled } = ConfigProvider.useConfig();
  return disabled ?? componentDisabled;
}

export function Button(props: ComponentProps<typeof DesktopButton>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled(props.disabled);
  if (!mobile) return <DesktopButton {...props} />;
  return (
    <button type="button" className="vela-protocol-action vela-mask-icon"
      data-primary={props.type === 'primary' || undefined}
      disabled={disabled} aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']} onClick={props.onClick}>
      {props.icon}
    </button>
  );
}

export function Switch(props: ComponentProps<typeof DesktopSwitch> & Pick<ControlProps, 'aria-describedby'>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled(props.disabled);
  if (!mobile) return <DesktopSwitch {...props} />;
  return (
    <button type="button" role="switch" id={props.id} aria-checked={!!props.checked}
      aria-describedby={props['aria-describedby']} disabled={disabled}
      onClick={(event) => props.onChange?.(!props.checked, event)}>
      <span aria-hidden />
    </button>
  );
}

type ControlProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean | 'true' | 'false' };

function FieldLayout({
  control, children, label, note, fieldId, hintId, ...binding
}: ControlProps & {
  control?: ReactElement<ControlProps>;
  children?: ReactNode;
  label: ReactNode;
  note: ReactNode;
  fieldId: string;
  hintId: string;
}) {
  const { errors, warnings } = AntForm.Item.useStatus();
  const kind = control?.type === Switch ? 'toggle'
    : control?.type === Button || control?.type === Space ? 'action' : 'stack';
  return (
    <div className="vela-basic-field vela-mask-field" data-kind={kind}>
      {control && kind !== 'action' && control.type !== Compact
        ? <label htmlFor={fieldId}>{label}</label>
        : label && <span className="vela-mask-label">{label}</span>}
      {control ? cloneElement(control, {
        ...binding,
        id: fieldId,
        'aria-invalid': errors.length > 0 || undefined,
        'aria-describedby': [
          control.props['aria-describedby'], note && hintId, errors.length > 0 && fieldId + '-error',
        ].filter(Boolean).join(' ') || undefined,
      }) : null}
      {children}
      {note && <p id={hintId}>{note}</p>}
      {errors.length > 0 && <p id={fieldId + '-error'} role="alert">{errors.join(' · ')}</p>}
      {warnings.length > 0 && <p>{warnings.join(' · ')}</p>}
    </div>
  );
}

function Item(props: ComponentProps<typeof AntForm.Item>) {
  const mobile = useContext(MobileMask);
  const id = useId();
  if (!mobile || props.noStyle) return <AntForm.Item {...props} />;
  const { children, label, tooltip, extra, htmlFor, ...field } = props;
  const contents = Array.isArray(children) ? Children.toArray(children) : [];
  const candidate = htmlFor && contents.length ? contents[0] : children;
  const control = isValidElement<ControlProps>(candidate) ? candidate : undefined;
  const remaining = control ? contents.slice(1) : children as ReactNode;
  const note = extra ?? (typeof tooltip === 'string' ? tooltip : undefined);
  const row = (
    <FieldLayout label={label} note={note} hintId={id + '-hint'}
      fieldId={htmlFor ?? control?.props.id ?? id} control={control}>
      {remaining}
    </FieldLayout>
  );
  return field.name === undefined ? row : <AntForm.Item {...field} label={label} noStyle>{row}</AntForm.Item>;
}

export const MaskItem = Item;

function TextInput(props: ComponentProps<typeof DesktopInput>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled(props.disabled);
  const { t } = useTranslation();
  if (!mobile) return <DesktopInput {...props} />;
  const { id, placeholder, value, onChange, onBlur, onFocus, suffix, allowClear } = props;
  const input = (
    <input type="text" id={id} value={typeof value === 'bigint' ? String(value) : value ?? ''} placeholder={placeholder}
      disabled={disabled} autoCapitalize="none" spellCheck={false}
      aria-label={props['aria-label']} aria-describedby={props['aria-describedby']}
      aria-invalid={props['aria-invalid']} onChange={onChange} onBlur={onBlur} onFocus={onFocus} />
  );
  if (!suffix && !allowClear) return input;
  return (
    <div className="vela-protocol-edit-line">
      {input}
      {suffix}
      {allowClear && value && (
        <button type="button" className="vela-protocol-action vela-mask-icon"
          disabled={disabled} aria-label={t('clear')}
          onClick={() => {
            // Form fields accept a direct value as well as an input event.
            (onChange as ((next: string) => void) | undefined)?.('');
          }}>
          <CloseOutlined aria-hidden />
        </button>
      )}
    </div>
  );
}

function TextArea(props: ComponentProps<typeof DesktopInput.TextArea>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled(props.disabled);
  if (!mobile) return <DesktopInput.TextArea {...props} />;
  return (
    <textarea id={props.id} value={typeof props.value === 'bigint' ? String(props.value) : props.value ?? ''} placeholder={props.placeholder}
      rows={typeof props.autoSize === 'object' ? props.autoSize.minRows : 3}
      disabled={disabled} autoCapitalize="none" spellCheck={false}
      aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']}
      onChange={props.onChange} onBlur={props.onBlur} />
  );
}

export const Input = Object.assign(TextInput, { TextArea });

export function InputNumber(props: ComponentProps<typeof DesktopNumber>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled(props.disabled);
  if (!mobile) return <DesktopNumber {...props} />;
  const { id, value, min, max, placeholder, onChange, prefix, precision } = props;
  const input = (
    <input type="number" id={id} value={value ?? ''} min={min} max={max} placeholder={placeholder}
      inputMode={precision === 0 ? 'numeric' : 'decimal'} step={precision === 0 ? 1 : 'any'}
      disabled={disabled} aria-label={props['aria-label']}
      aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']}
      onChange={(event) => onChange?.(Number.isFinite(event.currentTarget.valueAsNumber)
        ? event.currentTarget.valueAsNumber : null)}
      onBlur={(event) => {
        const number = event.currentTarget.valueAsNumber;
        if (Number.isFinite(number)) {
          const bounded = Math.min(Number(max ?? Infinity), Math.max(Number(min ?? -Infinity), number));
          const next = precision === 0 ? Math.round(bounded) : bounded;
          if (number !== next) onChange?.(next);
        }
        props.onBlur?.(event);
      }} />
  );
  return prefix ? <label className="vela-mask-number-prefix">{prefix}{input}</label> : input;
}

export function AutoComplete(props: ComponentProps<typeof DesktopAutoComplete>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled(props.disabled);
  const id = useId();
  if (!mobile) return <DesktopAutoComplete {...props} />;
  return (
    <>
      <input id={props.id} value={typeof props.value === 'string' ? props.value : ''}
        list={id} placeholder={typeof props.placeholder === 'string' ? props.placeholder : undefined} disabled={disabled}
        aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']}
        autoCapitalize="none" spellCheck={false}
        onChange={(event) => props.onChange?.(event.currentTarget.value)}
        onBlur={props.onBlur} />
      <datalist id={id}>
        {props.options?.map(({ value }) => <option key={value} value={value} />)}
      </datalist>
    </>
  );
}

export function Divider(props: ComponentProps<typeof DesktopDivider>) {
  const mobile = useContext(MobileMask);
  if (!mobile) return <DesktopDivider {...props} />;
  return <h3 className="vela-mask-heading">{props.children}</h3>;
}

export function RemoveIcon(props: ComponentProps<typeof DeleteOutlined>) {
  const mobile = useContext(MobileMask);
  const disabled = useDisabled();
  if (!mobile) return <DeleteOutlined {...props} />;
  return (
    <button type="button" className="vela-protocol-action vela-mask-icon" data-danger
      aria-label={props['aria-label']} disabled={disabled}
      onClick={props.onClick as ComponentProps<'button'>['onClick']}>
      <DeleteOutlined aria-hidden />
    </button>
  );
}

function Compact(props: ComponentProps<typeof DesktopSpace.Compact>) {
  const mobile = useContext(MobileMask);
  if (!mobile) return <DesktopSpace.Compact {...props} />;
  return <div className="vela-mask-compact">{props.children}</div>;
}

function SpaceControl(props: ComponentProps<typeof DesktopSpace>) {
  const mobile = useContext(MobileMask);
  if (!mobile) return <DesktopSpace {...props} />;
  return <div className="vela-protocol-actions">{props.children}</div>;
}

function DangerText(props: ComponentProps<typeof DesktopTypography.Text>) {
  const mobile = useContext(MobileMask);
  if (!mobile) return <DesktopTypography.Text {...props} />;
  return <p role="alert">{props.children}</p>;
}

export const Space = Object.assign(SpaceControl, { Compact });
export const Typography = { Text: DangerText };

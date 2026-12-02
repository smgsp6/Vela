import { useId, type ReactNode } from 'react';
import { useController, type ControllerRenderProps } from 'react-hook-form';

export default function MobileSecurityChoice({
  name, label, note, render,
}: {
  name: string;
  label: string;
  note?: string;
  render: (props: Pick<ControllerRenderProps, 'value' | 'onChange' | 'onBlur'> & {
    id: string;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const { field, fieldState } = useController({ name });
  return (
    <div className="vela-basic-field">
      <label htmlFor={id}>{label}</label>
      {render({
        id, value: field.value, onChange: field.onChange, onBlur: field.onBlur,
        'aria-describedby': note ? id + '-hint' : undefined,
      })}
      {note && <p id={id + '-hint'}>{note}</p>}
      {fieldState.error?.message && <p role="alert">{fieldState.error.message}</p>}
    </div>
  );
}

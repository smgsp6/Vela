import { useId, type ReactNode } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { HeaderMapEditor } from '@/components/form';
import type { HeaderMapMode } from '@/components/form/HeaderMapEditor';
import InboundSettingField, { type SettingFieldProps } from '../InboundSettingField';
import { ProtocolStringList } from '../protocols/MobileProtocolLists';

export type StreamFieldPath = `streamSettings.${string}`;
type FieldOptions<Kind extends SettingFieldProps['kind']> = Partial<
  Omit<Extract<SettingFieldProps, { kind: Kind }>, 'kind' | 'name' | 'label'>
>;

export const streamOptions = (...items: string[]) => items.map((value) => ({ value, label: value }));

export function streamText(name: StreamFieldPath, label: string, options?: FieldOptions<'text'>) {
  return <InboundSettingField name={name} kind="text" label={label} technical {...options} />;
}

export function streamNumber(name: StreamFieldPath, label: string, options?: FieldOptions<'number'>) {
  return <InboundSettingField name={name} kind="number" label={label} constrainOnBlur {...options} />;
}

export function streamToggle(name: StreamFieldPath, label: string, options?: FieldOptions<'toggle'>) {
  return <InboundSettingField name={name} kind="toggle" label={label} {...options} />;
}

export function streamSelect(
  name: StreamFieldPath, label: string,
  options: Extract<SettingFieldProps, { kind: 'select' }>['options'],
  extra?: FieldOptions<'select'>,
) {
  return <InboundSettingField name={name} kind="select" label={label} options={options} {...extra} />;
}

export function StreamFieldCard({ children }: { children: ReactNode }) {
  return <div className="vela-basic-fields">{children}</div>;
}

export function StreamToggleRow({
  label, checked, onChange, disabled,
}: { label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="vela-basic-field" data-kind="toggle">
      <label htmlFor={id}>{label}</label>
      <button id={id} type="button" role="switch" aria-checked={checked}
        disabled={disabled} onClick={() => onChange(!checked)}>
        <span aria-hidden />
      </button>
    </div>
  );
}

export function StreamHeaders({ name, mode = 'v1' }: { name: StreamFieldPath; mode?: HeaderMapMode }) {
  const { control } = useFormContext();
  return (
    <Controller name={name} control={control} render={({ field }) => (
      <HeaderMapEditor mobile mode={mode} value={field.value} onChange={field.onChange} />
    )} />
  );
}

export function RawStreamFields({ section }: { section: 'connection' | 'request' | 'response' }) {
  const { t } = useTranslation();
  const { control, setValue } = useFormContext();
  const prefix = 'streamSettings.tcpSettings.header';
  const type = useWatch({ control, name: `${prefix}.type` });
  const proxyProtocol = t('pages.inbounds.form.proxyProtocol');
  if (section === 'connection') {
    return (
      <StreamFieldCard>
        {streamToggle('streamSettings.tcpSettings.acceptProxyProtocol', proxyProtocol)}
        <StreamToggleRow label={`HTTP ${t('camouflage')}`} checked={type === 'http'} onChange={(on) => {
          setValue(prefix, on ? {
            type: 'http',
            request: { version: '1.1', method: 'GET', path: ['/'], headers: {} },
            response: { version: '1.1', status: '200', reason: 'OK', headers: {} },
          } : { type: 'none' });
        }} />
      </StreamFieldCard>
    );
  }
  const label = (field: string) => t(`pages.inbounds.form.${field}`);
  return (
    <div className="vela-protocol-list">
      <StreamFieldCard>
        {streamText(`${prefix}.${section}.version`, label(`${section}Version`), { placeholder: '1.1' })}
        {section === 'request'
          ? streamText(`${prefix}.request.method`, label('requestMethod'), { placeholder: 'GET' })
          : <>{streamText(`${prefix}.response.status`, label('responseStatus'), { placeholder: '200' })}
            {streamText(`${prefix}.response.reason`, label('responseReason'), { placeholder: 'OK' })}</>}
      </StreamFieldCard>
      {section === 'request' &&
        <ProtocolStringList name={`${prefix}.request.path`} label={label('requestPath')}
          placeholder={() => '/'} separator={/,/} emptyFallback={['/']} />}
      <section aria-label={label(`${section}Headers`)}>
        <h2 className="vela-stream-subtitle">{label(`${section}Headers`)}</h2>
        <StreamHeaders name={`${prefix}.${section}.headers`} mode="v2" />
      </section>
    </div>
  );
}

export function HysteriaPage() {
  const { t } = useTranslation();
  const { control, setValue } = useFormContext();
  const label = (field: string) => t(`pages.inbounds.form.${field}`);
  const prefix = 'streamSettings.hysteriaSettings.masquerade';
  const masquerade = useWatch({ control, name: prefix });
  const type = useWatch({ control, name: `${prefix}.type` });

  return (
    <div className="vela-protocol-list">
      <StreamFieldCard>
        <StreamToggleRow label={label('masquerade')} checked={Boolean(masquerade)} onChange={(on) =>
          setValue(prefix, on ? {
            type: '', dir: '', url: '', rewriteHost: false, insecure: false,
            content: '', headers: {}, statusCode: 0,
          } : undefined)} />
        {masquerade && streamSelect(`${prefix}.type`, label('type'), [
          { value: '', label: label('mobileStream.hysteriaDefault') }, ...streamOptions('proxy', 'file', 'string'),
        ])}
        {type === 'proxy' && (
          <>
            {streamText(`${prefix}.url`, label('upstreamUrl'))}
            {streamToggle(`${prefix}.rewriteHost`, label('rewriteHost'))}
            {streamToggle(`${prefix}.xForwarded`, label('xForwarded'))}
            {streamToggle(`${prefix}.insecure`, label('skipTlsVerify'))}
          </>
        )}
        {type === 'file' && streamText(`${prefix}.dir`, label('directory'), { placeholder: '/var/www/html' })}
        {type === 'string' && (
          <>
            {streamNumber(`${prefix}.statusCode`, label('statusCode'), { min: 0, max: 599 })}
            {streamText(`${prefix}.content`, label('body'), { multiline: true })}
          </>
        )}
      </StreamFieldCard>
      {type === 'string' && <StreamHeaders name={`${prefix}.headers`} />}
    </div>
  );
}

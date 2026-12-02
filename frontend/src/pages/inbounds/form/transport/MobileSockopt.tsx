import { useFieldArray, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { TCP_CONGESTION_OPTION } from '@/schemas/primitives';
import InboundSettingChoices from '../InboundSettingChoices';
import { ProtocolStringList } from '../protocols/MobileProtocolLists';
import { useSockoptSettings } from './sockopt';
import { StreamFieldCard, StreamToggleRow, streamNumber, streamOptions, streamSelect, streamText, streamToggle } from './MobileStreamFields';

function CustomSocketOptions() {
  const { t } = useTranslation();
  const { control } = useFormContext();
  const name = 'streamSettings.sockopt.customSockopt';
  const { fields, append, remove } = useFieldArray({ control, name });
  return (
    <section className="vela-protocol-list" aria-label={t('pages.inbounds.form.customSockopt')}>
      <h2 className="vela-stream-subtitle">{t('pages.inbounds.form.customSockopt')}</h2>
      {fields.map(({ id }, index) => (
        <StreamFieldCard key={id}>
          {streamSelect(`${name}.${index}.system`, 'System',
            [{ value: '', label: 'all' }, ...streamOptions('linux', 'windows', 'darwin')], { clearOnEmpty: true })}
          {streamText(`${name}.${index}.level`, 'Level')}
          {streamText(`${name}.${index}.opt`, 'Opt')}
          {streamSelect(`${name}.${index}.type`, 'Type', streamOptions('int', 'str'))}
          {streamText(`${name}.${index}.value`, 'Value')}
          <div className="vela-protocol-actions">
            <button type="button" className="vela-protocol-action" onClick={() => remove(index)}>{t('remove')}</button>
          </div>
        </StreamFieldCard>
      ))}
      <button type="button" className="vela-protocol-action"
        onClick={() => append({ type: 'int', level: '6', opt: '', value: '' })}>
        {t('pages.inbounds.form.addCustomOption')}
      </button>
    </section>
  );
}

export default function MobileSockopt({
  network, toggleSockopt,
}: { network: string; toggleSockopt: (on: boolean) => void }) {
  const { t } = useTranslation();
  const { on, presetValue, applyRealClientIpPreset, trustedMismatch, proxyMismatch } =
    useSockoptSettings({ network, toggleSockopt });
  const label = (key: string) => t(`pages.inbounds.form.${key}`);
  const prefix = 'streamSettings.sockopt';
  return (
    <div className="vela-protocol-list">
      <StreamFieldCard>
        <StreamToggleRow label="Sockopt" checked={on} onChange={toggleSockopt} />
      </StreamFieldCard>
      {on && (
        <>
          <section className="vela-protocol-list" aria-label={label('realClientIp')}>
            <h2 className="vela-stream-subtitle">{label('realClientIp')}</h2>
            <p className="vela-protocol-note">{label('realClientIpHint')}</p>
            <InboundSettingChoices
              options={[
                { value: 'off', label: label('realClientIpPresetOff') },
                { value: 'cloudflare', label: label('realClientIpPresetCloudflare') },
                { value: 'proxy', label: label('realClientIpPresetProxyProtocol') },
              ]}
              value={presetValue}
              label={label('realClientIp')}
              searchable={false}
              readOnly={false}
              onChoose={applyRealClientIpPreset}
            />
            {trustedMismatch && <p className="vela-protocol-note" role="alert">{label('realClientIpTrustedHeaderTransportWarn')}</p>}
            {proxyMismatch && <p className="vela-protocol-note" role="alert">{label('realClientIpProxyProtocolTransportWarn')}</p>}
          </section>
          <StreamFieldCard>
            {streamNumber(`${prefix}.mark`, label('routeMark'), { min: 0 })}
            {['tcpKeepAliveInterval', 'tcpKeepAliveIdle', 'tcpMaxSeg', 'tcpUserTimeout', 'tcpWindowClamp'].map((key) => (
              <div key={key} className="vela-protocol-field">
                {streamNumber(`${prefix}.${key}`, label(key), {
                  min: 0, note: key === 'tcpWindowClamp' ? label('tcpWindowClampHint') : undefined,
                })}
              </div>
            ))}
            {streamToggle(`${prefix}.acceptProxyProtocol`, label('proxyProtocol'), { note: label('proxyProtocolHint') })}
            {streamToggle(`${prefix}.tcpFastOpen`, label('tcpFastOpen'))}
            {streamToggle(`${prefix}.penetrate`, label('penetrate'))}
            {streamToggle(`${prefix}.V6Only`, label('v6Only'))}
            {streamSelect(`${prefix}.tcpcongestion`, label('tcpCongestion'), streamOptions(...Object.values(TCP_CONGESTION_OPTION)))}
            {streamSelect(`${prefix}.tproxy`, 'TProxy', [
              { value: 'off', label: 'Off' }, { value: 'redirect', label: 'Redirect' }, { value: 'tproxy', label: 'TProxy' },
            ])}
          </StreamFieldCard>
          <ProtocolStringList name={`${prefix}.trustedXForwardedFor`} label={label('trustedXForwardedFor')}
            hint={label('trustedXForwardedForHint')} separator={/,/}
            suggestions={['CF-Connecting-IP', 'X-Real-IP', 'True-Client-IP', 'X-Client-IP']} />
          <CustomSocketOptions />
        </>
      )}
    </div>
  );
}

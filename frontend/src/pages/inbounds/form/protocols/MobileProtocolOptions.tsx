import { useState } from 'react';
import { ClipboardManager } from '@/utils';
import { useTranslation } from 'react-i18next';
import { Controller, useWatch } from 'react-hook-form';
import { useOutboundTags } from '@/api/queries/useOutboundTags';
import { useAmneziawgAvailability } from './amneziawg';
import InboundSettingField from '../InboundSettingField';
import InboundSettingChoices from '../InboundSettingChoices';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';

export function MtprotoRoutingFields() {
  const { t } = useTranslation();
  const routeThroughXray = useWatch({ name: 'settings.routeThroughXray' });
  const { data: outboundTags } = useOutboundTags({ excludeBlackhole: true });
  return (
    <>
      <InboundSettingField name="settings.routeThroughXray" kind="toggle"
        label={t('pages.inbounds.form.mtgRouteThroughXray')} note={t('pages.inbounds.form.mtgRouteThroughXrayHint')} />
      {routeThroughXray && (
        <div className="vela-protocol-list-item">
          <h2>{t('pages.inbounds.form.mtgRouteOutbound')}</h2>
          <p className="vela-protocol-note">{t('pages.inbounds.form.mtgRouteOutboundHint')}</p>
          <Controller name="settings.outboundTag" render={({ field }) => (
            <InboundSettingChoices
              label={t('pages.inbounds.form.mtgRouteOutbound')}
              value={field.value ?? ''}
              options={[
                { value: '', label: t('pages.inbounds.form.mtgRouteOutboundPlaceholder') },
                ...(outboundTags ?? []).map((tag) => ({ value: tag, label: tag })),
              ]}
              readOnly={false}
              searchable={(outboundTags?.length ?? 0) > 5}
              onChoose={(value) => {
                field.onChange(value || undefined);
                if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
              }}
            />
          )} />
        </div>
      )}
    </>
  );
}

export function AmneziawgKernelField() {
  const { t } = useTranslation();
  const { kernelModeOn, readiness, hostReady, toggleDisabled } = useAmneziawgAvailability();
  const [copyStatus, setCopyStatus] = useState('');
  return (
    <>
      <InboundSettingField name="settings.server.kernelMode" kind="toggle" disabled={toggleDisabled}
        label={t('pages.xray.amneziawg.kernelMode')} note={t('pages.xray.amneziawg.kernelModeHint')} />
      {!hostReady && (
        <div className="vela-basic-detail-note" role={kernelModeOn ? 'alert' : 'status'}>
          <strong>{t('pages.xray.amneziawg.kernelUnavailable')}</strong>
          <ul>
            {(readiness?.blockers ?? []).map(({ code, detail }) => (
              <li key={`${code}:${detail ?? ''}`}>
                {t(`pages.xray.amneziawg.kernelBlocker.${code}`, { defaultValue: code })}
                {detail ? ` (${detail})` : ''}
              </li>
            ))}
          </ul>
          {readiness?.installCommand && (
            <>
              <code>{readiness.installCommand}</code>
              <div className="vela-protocol-actions">
                <button type="button" className="vela-protocol-action" onClick={async () => {
                  setCopyStatus(await ClipboardManager.copyText(readiness.installCommand) ? t('copied') : t('somethingWentWrong'));
                }}>{t('copy')}</button>
                {copyStatus && <span role="status">{copyStatus}</span>}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

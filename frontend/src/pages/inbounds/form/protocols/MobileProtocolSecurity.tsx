import { useId, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormContext } from 'react-hook-form';
import type VlessFields from './vless';
import { useTuicCertificate } from './tuic';
import InboundSettingField from '../InboundSettingField';
import { VLESS_AUTH_LABEL_KEYS, type VlessAuthKind } from '@/lib/xray/vless-encryption';
import { RandomUtil } from '@/utils';

export function ProtocolKeyPair({
  privateName,
  publicLabel,
  privateLabel,
  publicKey,
  regenerate,
}: {
  privateName: `settings.${string}`;
  publicLabel: string;
  privateLabel: string;
  publicKey: string;
  regenerate: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="vela-basic-fields">
      <InboundSettingField name={privateName} label={privateLabel} kind="text" technical secret />
      <label className="vela-basic-field" data-kind="text">
        <span>{publicLabel}</span>
        <input readOnly value={publicKey} />
      </label>
      <div className="vela-protocol-actions">
        <button type="button" className="vela-protocol-action" onClick={regenerate}>{t('regenerate')}</button>
      </div>
    </div>
  );
}

export function VlessMobileKeys({
  saving, selectedVlessAuth, vlessAuthKind, getNewVlessEnc, clearVlessEnc,
}: Omit<ComponentProps<typeof VlessFields>, 'network' | 'security'>) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<{ current: VlessAuthKind | null; next: VlessAuthKind }>();
  const authKind = choice?.current === vlessAuthKind ? choice.next : vlessAuthKind ?? 'x25519';

  return (
    <div className="vela-basic-fields">
      <InboundSettingField name="settings.decryption" label={t('pages.inbounds.decryption')} kind="text" technical />
      <InboundSettingField name="settings.encryption" label={t('pages.inbounds.encryption')} kind="text" technical />
      <p className="vela-basic-detail-note">{t('pages.inbounds.vlessAuthSelected', { auth: selectedVlessAuth === 'None' ? t('none') : selectedVlessAuth })}</p>
      <label className="vela-basic-field" data-kind="select">
        <span>{t('pages.inbounds.vlessAuthGenerate')}</span>
        <select value={authKind} onChange={(event) => {
          setChoice({ current: vlessAuthKind, next: event.currentTarget.value as VlessAuthKind });
        }}>
          {Object.entries(VLESS_AUTH_LABEL_KEYS).map(([value, label]) => (
            <option key={value} value={value}>{t(label)}</option>
          ))}
        </select>
      </label>
      <div className="vela-protocol-actions">
        <button type="button" className="vela-protocol-action" disabled={saving} onClick={() => getNewVlessEnc(authKind)}>
          {t('pages.inbounds.vlessAuthGenerateButton')}
        </button>
        <button type="button" className="vela-protocol-action" disabled={saving} onClick={clearVlessEnc}>{t('clear')}</button>
      </div>
    </div>
  );
}

export function ShadowsocksMobilePassword() {
  const { t } = useTranslation();
  const { getValues, setValue } = useFormContext();
  return (
    <div className="vela-basic-fields">
      <InboundSettingField name="settings.password" label={t('password')} kind="text" technical secret />
      <div className="vela-protocol-actions">
        <button type="button" className="vela-protocol-action" onClick={() => {
          setValue('settings.password', RandomUtil.randomShadowsocksPassword(getValues('settings.method')));
        }}>{t('regenerate')}</button>
      </div>
    </div>
  );
}

export function TuicMobileCertificate() {
  const { t } = useTranslation();
  const managedId = useId();
  const {
    messageContextHolder, loadingPanelCert, certOptions, keyOptions,
    autofillFromSni, setCertFromPanel, clearCertificate, managedOptions, selectedManaged, useManaged,
  } = useTuicCertificate();
  return (
    <div className="vela-basic-fields">
      {messageContextHolder}
      {managedOptions.length > 0 && <label className="vela-basic-field" data-kind="select" htmlFor={managedId}>
        <span>{t('pages.certificates.select')}</span>
        <select id={managedId} value={selectedManaged ?? ''} onChange={(event) => useManaged(event.currentTarget.value)}>
          <option value="" disabled>{t('pages.certificates.select')}</option>
          {managedOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      <InboundSettingField name="settings.server.sni" kind="text" technical
        label={t('pages.xray.tuic.sni')} note={t('pages.xray.tuic.sniHint')} placeholder="example.com" />
      <InboundSettingField name="settings.server.certificate" kind="text" technical
        label={t('pages.inbounds.publicKey')} suggestions={certOptions.map(({ value }) => value)} />
      <InboundSettingField name="settings.server.private_key" kind="text" technical
        label={t('pages.inbounds.privatekey')} suggestions={keyOptions.map(({ value }) => value)} />
      <div className="vela-protocol-actions">
        <button type="button" className="vela-protocol-action" disabled={loadingPanelCert} onClick={setCertFromPanel}>
          {loadingPanelCert ? t('loading') : t('pages.inbounds.setDefaultCert')}
        </button>
        <button type="button" className="vela-protocol-action" disabled={loadingPanelCert} onClick={autofillFromSni}>
          {t('pages.inbounds.form.autoFill')}
        </button>
        <button type="button" className="vela-protocol-action" disabled={loadingPanelCert} onClick={clearCertificate}>
          {t('clear')}
        </button>
      </div>
    </div>
  );
}

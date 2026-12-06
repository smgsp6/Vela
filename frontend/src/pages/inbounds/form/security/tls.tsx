import { useNodeCertificates } from '@/api/queries/useNodeCertificates';
import { NativeSelect } from '@/components/form/NativeSelect';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Radio,
  Space,
  Switch,
  Typography,
} from 'antd';
import Select from '@/components/form/FormSelect';
import {
  CloudDownloadOutlined,
  DownOutlined,
  FileProtectOutlined,
  MinusOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';

import { CipherSuitesSelect, selectTagRender } from '@/components/form';
import DynamicEchHelper from '@/components/form/DynamicEchHelper';
import { FormField } from '@/components/form/rhf';
import {
  ALPN_OPTION,
  DOMAIN_STRATEGY_OPTION,
  TLS_VERSION_OPTION,
  USAGE_OPTION,
  UTLS_FINGERPRINT,
} from '@/schemas/primitives';
import { SockoptStreamSettingsSchema } from '@/schemas/protocols/stream/sockopt';
import { StreamFieldCard, streamNumber, StreamToggleRow, streamSelect, streamText, streamToggle } from '../transport/MobileStreamFields';
import MobileSecurityChoice from './MobileSecurityChoice';
import MobileSecurityPanels, { type SecurityNavigation } from './MobileSecurityPanels';

const { TextArea } = Input;

const CERT_LINES_TRANSFORM = {
  input: (v: unknown) => (Array.isArray(v) ? v.join('\n') : v),
  output: (raw: unknown) => (typeof raw === 'string' ? raw.split('\n') : raw),
};

interface TlsFormProps {
  navigation?: SecurityNavigation;
  saving: boolean;
  setCertFromPanel: (certName: number) => void;
  clearCertFiles: (certName: number) => void;
  pinFromCert: () => void;
  pinFromRemote: () => void;
  getNewEchCert: () => void;
  clearEchCert: () => void;
}

interface CertRowProps {
  mobile: boolean;
  index: number;
  total: number;
  saving: boolean;
  onRemove: () => void;
  setCertFromPanel: (certName: number) => void;
  clearCertFiles: (certName: number) => void;
}

function CertRow({
  mobile,
  index,
  total,
  saving,
  onRemove,
  setCertFromPanel,
  clearCertFiles,
}: CertRowProps) {
  const { t } = useTranslation();
  const { control, setValue } = useFormContext();
  const managedCertId = useId();
  const pathsId = useId();
  const [showPaths, setShowPaths] = useState(false);
  const certPath = `streamSettings.tlsSettings.certificates.${index}` as const;
  const nodeId = useWatch({ control, name: 'nodeId' });
  const useFile = useWatch({
    control,
    name: `streamSettings.tlsSettings.certificates.${index}.useFile`,
  });
  const usage = useWatch({
    control,
    name: `streamSettings.tlsSettings.certificates.${index}.usage`,
  });
  const certificatesQuery = useNodeCertificates(
    typeof nodeId === 'number' ? nodeId : null,
    !!useFile,
  );
  const ready = certificatesQuery.data?.flatMap(({ domain, path, ip }) =>
    path ? [{ domain, path, ip }] : [],
  ) ?? [];
  const certificateFile = useWatch({ control, name: `${certPath}.certificateFile` });
  const selectedManaged = ready?.find((cert) => cert.path === certificateFile)?.domain;
  const useManagedCertificate = (domain: string) => {
    const cert = ready?.find((entry) => entry.domain === domain);
    if (!cert?.path) return;
    setValue(`${certPath}.certificateFile`, cert.path, { shouldDirty: true });
    setValue(`${certPath}.keyFile`, cert.path, { shouldDirty: true });
    setValue(`${certPath}.oneTimeLoading`, false, { shouldDirty: true });
    setValue('streamSettings.tlsSettings.serverName', domain, { shouldDirty: true });
    if (cert.ip) setValue('streamSettings.tlsSettings.rejectUnknownSni', false, { shouldDirty: true });
  };
  if (mobile) {
    const certificateLabel = `${t('certificate')} ${index + 1}`;
    const textOptions = {
      multiline: true,
      transformText: CERT_LINES_TRANSFORM.output,
      formatText: (value: unknown) => {
        const text = CERT_LINES_TRANSFORM.input(value);
        return typeof text === 'string' ? text : '';
      },
    };
    return (
      <section aria-label={certificateLabel} className="vela-protocol-list">
        {total > 1 && <h2 className="vela-stream-subtitle">{certificateLabel}</h2>}
        <div className="vela-basic-fields vela-security-modes" role="group" aria-label={certificateLabel}>
          {[true, false].map((file) => (
            <button key={String(file)} type="button" className="vela-protocol-action"
              data-certificate-source={file ? 'file' : 'content'}
              aria-pressed={file === Boolean(useFile)}
              onClick={() => setValue(`${certPath}.useFile`, file, { shouldDirty: true })}>
              {t(file ? 'pages.inbounds.certificatePath' : 'pages.inbounds.certificateContent')}
            </button>
          ))}
        </div>
        <div className={useFile ? 'vela-inline-settings' : undefined}>
          <StreamFieldCard>
            {streamText(`${certPath}.${useFile ? 'certificateFile' : 'certificate'}`,
              t('pages.inbounds.publicKey'), useFile ? undefined : textOptions)}
            {streamText(`${certPath}.${useFile ? 'keyFile' : 'key'}`,
              t('pages.inbounds.privatekey'), useFile ? undefined : textOptions)}
            {useFile && ready.length > 0 && (
              <div className="vela-basic-field" data-kind="select">
                <label htmlFor={managedCertId}>{t('pages.certificates.select')}</label>
                <div className="vela-basic-select">
                  <select id={managedCertId} value={selectedManaged ?? ''} onChange={(event) =>
                    useManagedCertificate(event.currentTarget.value)}>
                    <option value="" disabled>{t('pages.certificates.select')}</option>
                    {ready.map(({ domain, ip }) => <option key={domain} value={domain}>{ip ? `${domain} · ${t('velaCertificates.ip')}` : domain}</option>)}
                  </select>
                  <DownOutlined aria-hidden />
                </div>
              </div>
            )}
            {useFile && <div className="vela-protocol-actions">
              <button type="button" className="vela-protocol-action" disabled={saving}
                aria-expanded={showPaths} aria-controls={showPaths ? pathsId : undefined}
                onClick={() => {
                  if (!showPaths) void certificatesQuery.refetch();
                  setShowPaths(!showPaths);
                }}>
                {t('pages.certificates.viewPaths')}
              </button>
              <button type="button" className="vela-protocol-action" disabled={saving} onClick={() => clearCertFiles(index)}>
                {t('clear')}
              </button>
            </div>}
            {useFile && showPaths && (
              <div id={pathsId} role="status" className="vela-basic-detail-note">
                {ready.length > 0 ? (
                  <dl className="vela-cert-paths">
                    {ready.map(({ domain, path }) => (
                      <div key={domain}>
                        <dt>{domain}</dt>
                        <dd><code>{path}</code></dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  certificatesQuery.isFetching ? t('loading') : certificatesQuery.isError
                    ? t('pages.certificates.loadFailed') : t('pages.certificates.empty')
                )}
              </div>
            )}
          </StreamFieldCard>
        </div>
        <StreamFieldCard>
          {streamNumber(`${certPath}.ocspStapling`, 'OCSP Stapling (s)', { min: 0 })}
          {streamToggle(`${certPath}.oneTimeLoading`, t('pages.inbounds.form.oneTimeLoading'))}
          {streamSelect(`${certPath}.usage`, t('pages.inbounds.form.usageOption'),
            Object.values(USAGE_OPTION).map((value) => ({ value, label: value })))}
          {usage === 'issue' && streamToggle(`${certPath}.buildChain`, t('pages.inbounds.form.buildChain'))}
        </StreamFieldCard>
        {total > 1 && <button type="button" className="vela-protocol-action" onClick={onRemove}>{t('remove')}</button>}
      </section>
    );
  }
  return (
    <div>
      <FormField
        name={['streamSettings', 'tlsSettings', 'certificates', index, 'useFile']}
        label={`${t('certificate')} ${index + 1}`}
      >
        <Radio.Group buttonStyle="solid">
          <Radio.Button value={true}>{t('pages.inbounds.certificatePath')}</Radio.Button>
          <Radio.Button value={false}>{t('pages.inbounds.certificateContent')}</Radio.Button>
        </Radio.Group>
      </FormField>
      {total > 1 && (
        <Form.Item className="vela-inbound-inline-actions" label=" ">
          <Button size="small" danger onClick={onRemove}>
            <MinusOutlined aria-hidden /> {t('remove')}
          </Button>
        </Form.Item>
      )}
      {useFile ? (
        <>
          <FormField
            name={['streamSettings', 'tlsSettings', 'certificates', index, 'certificateFile']}
            label={t('pages.inbounds.publicKey')}
          >
            <Input />
          </FormField>
          <FormField
            name={['streamSettings', 'tlsSettings', 'certificates', index, 'keyFile']}
            label={t('pages.inbounds.privatekey')}
          >
            <Input />
          </FormField>
          {ready && ready.length > 0 && (
            <Form.Item label={t('pages.certificates.select')} htmlFor={managedCertId}>
              <NativeSelect
                id={managedCertId}
                value={selectedManaged}
                placeholder={t('pages.certificates.select')}
                options={ready.map((cert) => ({ value: cert.domain, label: cert.ip ? `${cert.domain} · ${t('velaCertificates.ip')}` : cert.domain }))}
                onChange={useManagedCertificate}
              />
            </Form.Item>
          )}
          <Form.Item className="vela-inbound-inline-actions" label=" ">
            <Space>
              <Button type="primary" loading={saving} onClick={() => setCertFromPanel(index)}>
                {t('pages.inbounds.setDefaultCert')}
              </Button>
              <Button danger onClick={() => clearCertFiles(index)}>
                {t('clear')}
              </Button>
            </Space>
          </Form.Item>
        </>
      ) : (
        <>
          <FormField
            name={['streamSettings', 'tlsSettings', 'certificates', index, 'certificate']}
            label={t('pages.inbounds.publicKey')}
            transform={CERT_LINES_TRANSFORM}
          >
            <TextArea autoSize={{ minRows: 3, maxRows: 8 }} />
          </FormField>
          <FormField
            name={['streamSettings', 'tlsSettings', 'certificates', index, 'key']}
            label={t('pages.inbounds.privatekey')}
            transform={CERT_LINES_TRANSFORM}
          >
            <TextArea autoSize={{ minRows: 3, maxRows: 8 }} />
          </FormField>
        </>
      )}
      <FormField
        name={['streamSettings', 'tlsSettings', 'certificates', index, 'ocspStapling']}
        label="OCSP Stapling"
      >
        <InputNumber min={0} suffix="s" style={{ width: '50%' }} />
      </FormField>
      <FormField
        name={['streamSettings', 'tlsSettings', 'certificates', index, 'oneTimeLoading']}
        label={t('pages.inbounds.form.oneTimeLoading')}
        valueProp="checked"
      >
        <Switch />
      </FormField>
      <FormField
        name={['streamSettings', 'tlsSettings', 'certificates', index, 'usage']}
        label={t('pages.inbounds.form.usageOption')}
      >
        <NativeSelect
          style={{ width: '50%' }}
          options={Object.values(USAGE_OPTION).map((u) => ({ value: u, label: u }))}
        />
      </FormField>
      {usage === 'issue' && (
        <FormField
          name={['streamSettings', 'tlsSettings', 'certificates', index, 'buildChain']}
          label={t('pages.inbounds.form.buildChain')}
          valueProp="checked"
        >
          <Switch />
        </FormField>
      )}
    </div>
  );
}

function EchSockoptSection({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation();
  const uid = useId();
  const { control, setValue } = useFormContext();
  const echSockopt = useWatch({ control, name: 'streamSettings.tlsSettings.echSockopt' });
  const on = !!echSockopt;
  const toggle = (value: boolean) => setValue('streamSettings.tlsSettings.echSockopt',
    value ? SockoptStreamSettingsSchema.parse({}) : undefined, { shouldDirty: true });
  if (mobile) {
    const prefix = 'streamSettings.tlsSettings.echSockopt';
    return (
      <StreamFieldCard>
        <StreamToggleRow label={t('pages.inbounds.form.echSockopt')} checked={on} onChange={toggle} />
        <p className="vela-basic-detail-note">{t('pages.inbounds.form.echSockoptTip')}</p>
        {on && (
          <>
            {streamText(`${prefix}.dialerProxy`, t('pages.inbounds.form.dialerProxy'))}
            {streamSelect(`${prefix}.domainStrategy`, t('pages.xray.wireguard.domainStrategy'),
              Object.values(DOMAIN_STRATEGY_OPTION).map((value) => ({ value, label: value })))}
            {streamToggle(`${prefix}.tcpFastOpen`, t('pages.inbounds.form.tcpFastOpen'))}
            {streamToggle(`${prefix}.tcpMptcp`, t('pages.inbounds.form.multipathTcp'))}
          </>
        )}
      </StreamFieldCard>
    );
  }
  return (
    <>
      <Form.Item
        htmlFor={`${uid}-echSockopt`}
        label={t('pages.inbounds.form.echSockopt')}
        tooltip={t('pages.inbounds.form.echSockoptTip')}
      >
        <Switch
          id={`${uid}-echSockopt`}
          aria-describedby={`${uid}-echSockopt-hint`}
          checked={on}
          onChange={toggle}
        />
        <span id={`${uid}-echSockopt-hint`} hidden>
          {t('pages.inbounds.form.echSockoptTip')}
        </span>
      </Form.Item>
      {on && (
        <>
          <FormField
            name={['streamSettings', 'tlsSettings', 'echSockopt', 'dialerProxy']}
            label={t('pages.inbounds.form.dialerProxy')}
          >
            <Input />
          </FormField>
          <FormField
            name={['streamSettings', 'tlsSettings', 'echSockopt', 'domainStrategy']}
            label={t('pages.xray.wireguard.domainStrategy')}
          >
            <NativeSelect
              options={Object.values(DOMAIN_STRATEGY_OPTION).map((v) => ({ value: v, label: v }))}
            />
          </FormField>
          <FormField
            name={['streamSettings', 'tlsSettings', 'echSockopt', 'tcpFastOpen']}
            label={t('pages.inbounds.form.tcpFastOpen')}
            valueProp="checked"
          >
            <Switch />
          </FormField>
          <FormField
            name={['streamSettings', 'tlsSettings', 'echSockopt', 'tcpMptcp']}
            label={t('pages.inbounds.form.multipathTcp')}
            valueProp="checked"
          >
            <Switch />
          </FormField>
        </>
      )}
    </>
  );
}

interface EchKeySectionProps {
  mobile?: boolean;
  saving: boolean;
  getNewEchCert: () => void;
  clearEchCert: () => void;
}

function EchKeySection({ mobile = false, saving, getNewEchCert, clearEchCert }: EchKeySectionProps) {
  const { t } = useTranslation();
  const { control, setValue } = useFormContext();
  const localKeys = useWatch({ control, name: 'streamSettings.tlsSettings.echServerKeys' });
  const echConfig = useWatch({
    control,
    name: 'streamSettings.tlsSettings.settings.echConfigList',
  });
  const serverName: string =
    useWatch({ control, name: 'streamSettings.tlsSettings.serverName' }) ?? '';
  const helper = (
    <DynamicEchHelper
      mobile={mobile}
      disabled={mobile && saving}
      value={echConfig ?? ''}
      sni={serverName}
      hasLocalKeys={!!localKeys}
      onApply={(next) =>
        setValue('streamSettings.tlsSettings.settings.echConfigList', next, {
          shouldDirty: true,
        })
      }
      onClearLocalKeys={() => setValue('streamSettings.tlsSettings.echServerKeys', '')}
    />
  );
  if (mobile) {
    return (
      <>
        <StreamFieldCard>
          {streamText('streamSettings.tlsSettings.settings.echConfigList', t('pages.inbounds.form.echConfigList'), {
            multiline: true, placeholder: t('pages.inbounds.form.echDynamicPlaceholder'),
            note: t('pages.inbounds.form.echConfigListHint'),
          })}
        </StreamFieldCard>
        {helper}
        <StreamFieldCard>
          {streamText('streamSettings.tlsSettings.echServerKeys', t('pages.inbounds.form.echKey'), {
            secret: true, placeholder: t('pages.inbounds.form.echKeyHint'),
          })}
          <div className="vela-basic-field" data-testid="ech-cdn-warning">
            <h3 className="vela-security-section-heading">{t('pages.inbounds.form.echCdnWarningTitle')}</h3>
            <p>{t('pages.inbounds.form.echCdnWarningBody')}</p>
            <div className="vela-protocol-actions">
              <button type="button" className="vela-protocol-action" disabled={saving}
                onClick={getNewEchCert}>{t('pages.inbounds.form.getNewEchCert')}</button>
              <button type="button" className="vela-protocol-action" disabled={saving}
                onClick={clearEchCert}>{t('clear')}</button>
            </div>
          </div>
        </StreamFieldCard>
      </>
    );
  }
  return (
    <>
      <FormField
        name={['streamSettings', 'tlsSettings', 'settings', 'echConfigList']}
        label={t('pages.inbounds.form.echConfigList')}
        extra={
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('pages.inbounds.form.echConfigListHint')}
          </Typography.Text>
        }
      >
        <Input placeholder={t('pages.inbounds.form.echDynamicPlaceholder')} />
      </FormField>
      <Form.Item className="vela-inbound-inline-actions" label=" " style={{ marginBottom: 8 }}>
        {helper}
      </Form.Item>
      <FormField
        name={['streamSettings', 'tlsSettings', 'echServerKeys']}
        label={t('pages.inbounds.form.echKey')}
      >
        <Input placeholder={t('pages.inbounds.form.echKeyHint')} />
      </FormField>
      <Alert
        type="info"
        showIcon
        data-testid="ech-cdn-warning"
        style={{ marginBottom: 12 }}
        title={t('pages.inbounds.form.echCdnWarningTitle')}
        description={t('pages.inbounds.form.echCdnWarningBody')}
      />
      <Form.Item className="vela-inbound-inline-actions" label=" ">
        <Space wrap>
          <Button type="primary" loading={saving} onClick={getNewEchCert}>
            {t('pages.inbounds.form.getNewEchCert')}
          </Button>
          <Button danger onClick={clearEchCert}>
            {t('clear')}
          </Button>
        </Space>
      </Form.Item>
    </>
  );
}

function MobilePeerFields({ saving, pinFromCert, pinFromRemote }: Pick<
  TlsFormProps, 'saving' | 'pinFromCert' | 'pinFromRemote'
>) {
  const { t } = useTranslation();
  const label = (key: string) => t('pages.inbounds.form.' + key);
  return (
    <div className="vela-mobile-security-section">
      <StreamFieldCard>
        <MobileSecurityChoice name="streamSettings.tlsSettings.settings.pinnedPeerCertSha256"
          label={label('pinnedPeerCertSha256')} note={label('pinnedPeerCertSha256Tip')}
          render={(props) => <Select {...props} disabled={saving} mode="tags"
            tokenSeparators={[',', ' ']} placeholder={label('pinnedPeerCertSha256Placeholder')} />} />
        <div className="vela-basic-field">
          <div className="vela-protocol-actions">
            <button type="button" className="vela-protocol-action" disabled={saving}
              onClick={pinFromCert}>{label('pinFromCert')}</button>
            <button type="button" className="vela-protocol-action" disabled={saving}
              onClick={() => pinFromRemote()}>{label('pinFromRemote')}</button>
          </div>
        </div>
        {streamText('streamSettings.tlsSettings.verifyPeerCertByName', label('verifyPeerCertByName'), {
          note: label('verifyPeerCertByNameTip'), placeholder: 'example.com',
        })}
      </StreamFieldCard>
    </div>
  );
}

export default function TlsForm({
  navigation,
  saving,
  setCertFromPanel,
  clearCertFiles,
  pinFromCert,
  pinFromRemote,
  getNewEchCert,
  clearEchCert,
}: TlsFormProps) {
  const { t } = useTranslation();
  const uid = useId();
  const { control } = useFormContext();
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'streamSettings.tlsSettings.certificates',
  });
  const cipherSuites = useWatch({ control, name: 'streamSettings.tlsSettings.cipherSuites' });
  const fingerprint = useWatch({
    control,
    name: 'streamSettings.tlsSettings.settings.fingerprint',
  });
  // An empty fingerprint is fine: share links pin it to unsafe whenever cs is set.
  const cipherSuitesIgnoredByClients =
    Boolean(cipherSuites) && Boolean(fingerprint) && fingerprint !== UTLS_FINGERPRINT.UTLS_UNSAFE;
  const sniField = (
    <>
      <FormField name={['streamSettings', 'tlsSettings', 'serverName']} label="SNI">
        <Input placeholder={t('pages.inbounds.form.serverNameIndication')} />
      </FormField>
    </>
  );
  const versions = (
    <>
      <FormField
        name={['streamSettings', 'tlsSettings', 'cipherSuites']}
        label={t('pages.inbounds.form.cipherSuites')}
        extra={
          cipherSuitesIgnoredByClients ? (
            <Typography.Text type="warning" data-testid="cipher-suites-fingerprint-warning">
              {t('pages.inbounds.form.cipherSuitesNeedUnsafe')}
            </Typography.Text>
          ) : undefined
        }
      >
        <CipherSuitesSelect placeholder={t('pages.inbounds.form.autoOption')} />
      </FormField>
      <Form.Item htmlFor={`${uid}-minVersion`} label={t('pages.inbounds.form.minMaxVersion')}>
        <Space.Compact block>
          <FormField name={['streamSettings', 'tlsSettings', 'minVersion']} noStyle>
            <NativeSelect
              id={`${uid}-minVersion`}
              style={{ width: '50%' }}
              options={Object.values(TLS_VERSION_OPTION).map((v) => ({ value: v, label: v }))}
            />
          </FormField>
          <FormField name={['streamSettings', 'tlsSettings', 'maxVersion']} noStyle>
            <NativeSelect
              aria-label={t('pages.inbounds.form.maxVersion')}
              style={{ width: '50%' }}
              options={Object.values(TLS_VERSION_OPTION).map((v) => ({ value: v, label: v }))}
            />
          </FormField>
        </Space.Compact>
      </Form.Item>
    </>
  );
  const fingerprintField = (
    <>
      <FormField name={['streamSettings', 'tlsSettings', 'settings', 'fingerprint']} label="uTLS">
        <NativeSelect
          options={[
            { value: '', label: 'None' },
            ...Object.values(UTLS_FINGERPRINT).map((fp) => ({ value: fp, label: fp })),
          ]}
        />
      </FormField>
    </>
  );
  const handshakeFields = (
    <>
      <FormField name={['streamSettings', 'tlsSettings', 'alpn']} label="ALPN">
        <Select
          mode="multiple"
          tagRender={selectTagRender}
          tokenSeparators={[',']}
          style={{ width: '100%' }}
          options={Object.values(ALPN_OPTION).map((a) => ({ value: a, label: a }))}
        />
      </FormField>
      <FormField
        name={['streamSettings', 'tlsSettings', 'curvePreferences']}
        label={t('pages.inbounds.form.curvePreferences')}
        tooltip={t('pages.inbounds.form.curvePreferencesTip')}
      >
        <Select
          mode="tags"
          tagRender={selectTagRender}
          tokenSeparators={[',', ' ']}
          style={{ width: '100%' }}
          options={['X25519MLKEM768', 'X25519', 'P-256', 'P-384', 'P-521'].map((c) => ({
            value: c,
            label: c,
          }))}
        />
      </FormField>
      <FormField
        name={['streamSettings', 'tlsSettings', 'rejectUnknownSni']}
        label={t('pages.inbounds.form.rejectUnknownSni')}
        valueProp="checked"
      >
        <Switch />
      </FormField>
      <FormField
        name={['streamSettings', 'tlsSettings', 'disableSystemRoot']}
        label={t('pages.inbounds.form.disableSystemRoot')}
        valueProp="checked"
      >
        <Switch />
      </FormField>
      <FormField
        name={['streamSettings', 'tlsSettings', 'enableSessionResumption']}
        label={t('pages.inbounds.form.sessionResumption')}
        valueProp="checked"
      >
        <Switch />
      </FormField>
    </>
  );
  const appendCertificate = () => append({
    useFile: true,
    certificateFile: '',
    keyFile: '',
    certificate: [],
    key: [],
    ocspStapling: 0,
    oneTimeLoading: false,
    usage: 'encipherment',
    buildChain: false,
  });
  const certificateRows = fields.map((field, idx) => (
    <CertRow
      key={field.id}
      mobile={Boolean(navigation)}
      index={idx}
      total={fields.length}
      saving={saving}
      onRemove={() => remove(idx)}
      setCertFromPanel={setCertFromPanel}
      clearCertFiles={clearCertFiles}
    />
  ));
  const certificates = (
    <>
      <Form.Item label={t('certificate')}>
        <Button aria-label={t('add')} type="primary" size="small" onClick={appendCertificate}>
          <PlusOutlined aria-hidden />
        </Button>
      </Form.Item>
      {certificateRows}
    </>
  );
  const keyLog = (
    <>
      <FormField
        name={['streamSettings', 'tlsSettings', 'masterKeyLog']}
        label={t('pages.inbounds.form.masterKeyLog')}
        tooltip={t('pages.inbounds.form.masterKeyLogTip')}
      >
        <Input placeholder="/path/to/sslkeylog.txt" />
      </FormField>
    </>
  );
  const echFields = (
    <>
      <EchSockoptSection />
      <EchKeySection saving={saving} getNewEchCert={getNewEchCert} clearEchCert={clearEchCert} />
    </>
  );
  const peerFields = (
    <>
      <Form.Item
        htmlFor={`${uid}-pinnedPeerCertSha256`}
        label={t('pages.inbounds.form.pinnedPeerCertSha256')}
        tooltip={t('pages.inbounds.form.pinnedPeerCertSha256Tip')}
      >
        <Space.Compact block>
          <FormField
            name={['streamSettings', 'tlsSettings', 'settings', 'pinnedPeerCertSha256']}
            noStyle
          >
            <Select
              id={`${uid}-pinnedPeerCertSha256`}
              aria-describedby={`${uid}-pinnedPeerCertSha256-hint`}
              mode="tags"
              tagRender={selectTagRender}
              tokenSeparators={[',', ' ']}
              placeholder={t('pages.inbounds.form.pinnedPeerCertSha256Placeholder')}
              style={{ width: 'calc(100% - 64px)' }}
            />
          </FormField>
          <Button
            icon={<FileProtectOutlined aria-hidden />}
            onClick={pinFromCert}
            loading={saving}
            aria-label={t('pages.inbounds.form.pinFromCert')}
            title={t('pages.inbounds.form.pinFromCert')}
          />
          <Button
            icon={<CloudDownloadOutlined aria-hidden />}
            onClick={() => pinFromRemote()}
            loading={saving}
            aria-label={t('pages.inbounds.form.pinFromRemote')}
            title={t('pages.inbounds.form.pinFromRemote')}
          />
        </Space.Compact>
        <span id={`${uid}-pinnedPeerCertSha256-hint`} hidden>
          {t('pages.inbounds.form.pinnedPeerCertSha256Tip')}
        </span>
      </Form.Item>
      <FormField
        name={['streamSettings', 'tlsSettings', 'settings', 'verifyPeerCertByName']}
        label={t('pages.inbounds.form.verifyPeerCertByName')}
        tooltip={t('pages.inbounds.form.verifyPeerCertByNameTip')}
      >
        <Input placeholder="example.com" />
      </FormField>
    </>
  );

  if (navigation) {
    const settings = 'streamSettings.tlsSettings';
    const label = (key: string) => t('pages.inbounds.form.' + key);
    const versionOptions = Object.values(TLS_VERSION_OPTION).map((value) => ({ value, label: value }));
    const mobileHandshake = (
      <div className="vela-protocol-list vela-mobile-security-section">
        <StreamFieldCard>
          {streamSelect(`${settings}.minVersion`, label('minimumTlsVersion'), versionOptions)}
          {streamSelect(`${settings}.maxVersion`, label('maximumTlsVersion'), versionOptions)}
          <MobileSecurityChoice name={`${settings}.cipherSuites`} label={label('cipherSuites')}
            note={cipherSuitesIgnoredByClients ? label('cipherSuitesNeedUnsafe') : undefined}
            render={(props) => <CipherSuitesSelect {...props} mobile placeholder={label('autoOption')} />} />
        </StreamFieldCard>
        <StreamFieldCard>
          <MobileSecurityChoice name={`${settings}.alpn`} label="ALPN"
            render={(props) => <Select {...props} mode="multiple"
              options={Object.values(ALPN_OPTION).map((value) => ({ value, label: value }))} />} />
          <MobileSecurityChoice name={`${settings}.curvePreferences`} label={label('curvePreferences')}
            note={label('curvePreferencesTip')} render={(props) => <Select {...props} mode="tags"
              tokenSeparators={[',', ' ']}
              options={['X25519MLKEM768', 'X25519', 'P-256', 'P-384', 'P-521'].map((value) => ({ value, label: value }))} />} />
          {streamToggle(`${settings}.rejectUnknownSni`, label('rejectUnknownSni'))}
          {streamToggle(`${settings}.disableSystemRoot`, label('disableSystemRoot'))}
          {streamToggle(`${settings}.enableSessionResumption`, label('sessionResumption'))}
          {streamText(`${settings}.masterKeyLog`, label('masterKeyLog'), {
            placeholder: '/path/to/sslkeylog.txt', note: label('masterKeyLogTip'),
          })}
        </StreamFieldCard>
      </div>
    );
    return (
      <MobileSecurityPanels mode="tls" navigation={navigation} saving={saving}
        primary={
          <div className="vela-inline-settings">
            <StreamFieldCard>
              {streamText('streamSettings.tlsSettings.serverName', 'SNI', {
                placeholder: t('pages.inbounds.form.serverNameIndication'),
              })}
              {streamSelect('streamSettings.tlsSettings.settings.fingerprint', 'uTLS', [
                { value: '', label: t('none') },
                ...Object.values(UTLS_FINGERPRINT).map((value) => ({ value, label: value })),
              ])}
            </StreamFieldCard>
          </div>
        }
        panels={{
          certificates: <div className="vela-protocol-list">
            {certificateRows}
            <button type="button" className="vela-protocol-action" onClick={appendCertificate} disabled={saving}>
              <PlusOutlined aria-hidden /> {t('add')}
            </button>
          </div>,
          handshake: mobileHandshake,
          peer: <MobilePeerFields saving={saving} pinFromCert={pinFromCert} pinFromRemote={pinFromRemote} />,
          ech: <div className="vela-protocol-list vela-mobile-security-section">
            <EchSockoptSection mobile />
            <EchKeySection mobile saving={saving} getNewEchCert={getNewEchCert} clearEchCert={clearEchCert} />
          </div>,
        }}
      />
    );
  }

  return (
    <>
      {sniField}{versions}{fingerprintField}{handshakeFields}
      {certificates}{keyLog}{echFields}{peerFields}
    </>
  );
}

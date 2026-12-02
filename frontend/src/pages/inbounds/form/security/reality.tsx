import { NativeSelect } from '@/components/form/NativeSelect';
import { useState, useId } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Collapse,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Space,
  Switch,
} from 'antd';
import Select from '@/components/form/FormSelect';
import { RadarChartOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import { selectTagRender } from '@/components/form';
import { FormField } from '@/components/form/rhf';
import { UTLS_FINGERPRINT } from '@/schemas/primitives';
import {
  validateRealityClientVer,
  validateRealityMaxClientVer,
  validateRealityTarget,
} from '@/lib/xray/stream-wire-normalize';
import type { RealityScanResult, RealityWatchEntry } from '@/generated/types';
import type { MessageInstance } from 'antd/es/message/interface';
import { StreamFieldCard, streamNumber, streamSelect, streamText, streamToggle } from '../transport/MobileStreamFields';
import MobileSecurityChoice from './MobileSecurityChoice';
import MobileSecurityPanels, { type SecurityNavigation } from './MobileSecurityPanels';
import RealityWatchSection from './RealityWatchSection';
import RealityTargetScannerModal, {
  MLDSA65_MIN_CERT_CHAIN_BYTES,
} from './RealityTargetScannerModal';

interface RealityFormProps {
  navigation?: SecurityNavigation;
  saving: boolean;
  scanning: boolean;
  scanResult: RealityScanResult | null;
  scanRealityTarget: (allowPrivate?: boolean) => void;
  scanRealityCandidates: (targets?: string) => Promise<RealityScanResult[]>;
  applyRealityScanResult: (result: RealityScanResult, replaceServerNames?: boolean) => void;
  randomizeShortIds: () => void;
  randomizeSpiderX: () => void;
  genRealityKeypair: () => void;
  clearRealityKeypair: () => void;
  genMldsa65: () => void;
  clearMldsa65: () => void;
  inboundId?: number | null;
  onNode?: boolean;
  messageApi?: MessageInstance;
  onWatchDraftChange?: (entry: RealityWatchEntry) => void;
  onWatchSwitched?: (target: string, serverNames: string[]) => void;
}

export default function RealityForm({
  navigation,
  saving,
  scanning,
  scanResult,
  scanRealityTarget,
  scanRealityCandidates,
  applyRealityScanResult,
  randomizeShortIds,
  randomizeSpiderX,
  genRealityKeypair,
  clearRealityKeypair,
  genMldsa65,
  clearMldsa65,
  inboundId = null,
  onNode = false,
  messageApi,
  onWatchDraftChange,
  onWatchSwitched,
}: RealityFormProps) {
  const { t } = useTranslation();
  const uid = useId();
  const { getFieldState, trigger } = useFormContext();
  const [scannerOpen, setScannerOpen] = useState(false);
  const mldsa65Seed = useWatch({ name: 'streamSettings.realitySettings.mldsa65Seed' });
  const mldsa65Verify = useWatch({
    name: 'streamSettings.realitySettings.settings.mldsa65Verify',
  });
  const mldsa65Enabled =
    (typeof mldsa65Seed === 'string' && mldsa65Seed.trim() !== '') ||
    (typeof mldsa65Verify === 'string' && mldsa65Verify.trim() !== '');
  const mldsaChainTooSmall =
    !!scanResult &&
    mldsa65Enabled &&
    scanResult.certChainBytes > 0 &&
    scanResult.certChainBytes < MLDSA65_MIN_CERT_CHAIN_BYTES;
  /*
   * An untrusted certificate (self-signed fronting service on the LAN) is still
   * worth reading, so subject/issuer stay visible and only the verdict is added.
   */
  const certSummary = (r: RealityScanResult) => {
    const who =
      r.certSubject && r.certIssuer
        ? `${r.certSubject} (${r.certIssuer})`
        : r.certSubject || r.certIssuer;
    if (!who) return '—';
    return r.certValid ? who : `${who} — ${t('pages.inbounds.form.scanCertInvalid')}`;
  };
  const maxClientVerPath = 'streamSettings.realitySettings.maxClientVer';
  const validateMinVersion = (value: unknown) =>
    validateRealityClientVer(typeof value === 'string' ? value : '') || true;
  const validateMaxVersion = (value: unknown, min: unknown) =>
    validateRealityMaxClientVer(typeof value === 'string' ? value : '', typeof min === 'string' ? min : '') || true;
  const revalidateMaxClientVer = () => {
    if (getFieldState(maxClientVerPath).error) {
      void trigger(maxClientVerPath);
    }
  };
  const limits = navigation
    ? (['limitFallbackDownload', 'limitFallbackUpload'] as const)
    : (['limitFallbackUpload', 'limitFallbackDownload'] as const);
  const limitItems = [
    {
      key: 'limitFallback',
      label: t('pages.inbounds.form.limitFallback'),
      children: (
        <>
          {limits.map((dir) => (
            <div key={dir}>
              <Divider style={{ margin: '0 0 14px 0' }}>
                {t(`pages.inbounds.form.${dir}`)}
              </Divider>
              <FormField
                name={['streamSettings', 'realitySettings', dir, 'afterBytes']}
                label={t('pages.inbounds.form.afterBytes')}
                tooltip={t('pages.inbounds.form.afterBytesTip')}
              >
                <InputNumber min={0} />
              </FormField>
              <FormField
                name={['streamSettings', 'realitySettings', dir, 'bytesPerSec']}
                label={t('pages.inbounds.form.bytesPerSec')}
                tooltip={t('pages.inbounds.form.bytesPerSecTip')}
              >
                <InputNumber min={0} />
              </FormField>
              <FormField
                name={['streamSettings', 'realitySettings', dir, 'burstBytesPerSec']}
                label={t('pages.inbounds.form.burstBytesPerSec')}
                tooltip={t('pages.inbounds.form.burstBytesPerSecTip')}
              >
                <InputNumber min={0} />
              </FormField>
            </div>
          ))}
        </>
      ),
    },
  ];
  const validateTarget = (value: unknown) =>
    validateRealityTarget(typeof value === 'string' ? value : '') || true;
  const diagnostics = (
    <>
      <FormField
        name={['streamSettings', 'realitySettings', 'show']}
        label={t('pages.inbounds.form.show')}
        valueProp="checked"
      >
        <Switch />
      </FormField>
      <FormField
        name={['streamSettings', 'realitySettings', 'xver']}
        label={t('pages.inbounds.form.xver')}
      >
        <InputNumber min={0} />
      </FormField>
    </>
  );
  const fingerprintField = (
    <>
      <FormField
        name={['streamSettings', 'realitySettings', 'settings', 'fingerprint']}
        label="uTLS"
      >
        <NativeSelect
          options={Object.values(UTLS_FINGERPRINT).map((fp) => ({ value: fp, label: fp }))}
        />
      </FormField>
    </>
  );
  const targetField = (
    <>
      <Form.Item
        htmlFor={`${uid}-target`}
        label={t('pages.inbounds.form.target')}
        tooltip={t('pages.inbounds.form.realityTargetHint')}
      >
        <Space.Compact block style={{ display: 'flex' }}>
          <FormField
            name={['streamSettings', 'realitySettings', 'target']}
            noStyle
            rules={{
              validate: validateTarget,
            }}
          >
            <Input
              id={`${uid}-target`}
              aria-describedby={`${uid}-target-hint`}
              style={{ flex: 1 }}
              placeholder="example.com:443"
            />
          </FormField>
          <Button
            icon={<RadarChartOutlined aria-hidden />}
            loading={scanning}
            onClick={() => scanRealityTarget()}
          >
            {t('pages.inbounds.form.scan')}
          </Button>
          <Button icon={<SearchOutlined aria-hidden />} onClick={() => setScannerOpen(true)}>
            {t('pages.inbounds.form.findTargets')}
          </Button>
        </Space.Compact>
        <span id={`${uid}-target-hint`} hidden>
          {t('pages.inbounds.form.realityTargetHint')}
        </span>
      </Form.Item>
    </>
  );
  const scanStatus = (
    <>
      {scanResult && (
        <Form.Item className="vela-inbound-inline-actions" label=" " colon={false}>
          <Alert
            type={
              scanResult.feasible && !scanResult.privateTarget && !mldsaChainTooSmall
                ? 'success'
                : 'warning'
            }
            showIcon
            title={
              scanResult.feasible
                ? t('pages.inbounds.form.scanFeasible')
                : scanResult.reason || t('pages.inbounds.form.scanNotFeasible')
            }
            description={
              <>
                {mldsaChainTooSmall && (
                  <div style={{ marginBottom: 8 }}>
                    {t('pages.inbounds.form.scanMldsaCertChainTooSmall', {
                      length: scanResult.certChainBytes,
                      min: MLDSA65_MIN_CERT_CHAIN_BYTES,
                    })}
                  </div>
                )}
                {scanResult.privateTarget && (
                  <div style={{ marginBottom: 8 }}>{t('pages.inbounds.form.scanPrivateNote')}</div>
                )}
                <Descriptions size="small" column={1}>
                  <Descriptions.Item label={t('pages.inbounds.form.scanSniUsed')}>
                    {scanResult.host || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="TLS">{scanResult.tlsVersion || '—'}</Descriptions.Item>
                  <Descriptions.Item label="ALPN">{scanResult.alpn || '—'}</Descriptions.Item>
                  <Descriptions.Item label={t('pages.inbounds.form.scanCurve')}>
                    {scanResult.curveID || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('pages.inbounds.form.scanCert')}>
                    {certSummary(scanResult)}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('pages.inbounds.form.scanCertExpiry')}>
                    {scanResult.notAfter
                      ? dayjs(scanResult.notAfter).format('YYYY-MM-DD HH:mm')
                      : '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('pages.inbounds.form.scanCertChain')}>
                    {scanResult.certChainBytes > 0 ? `${scanResult.certChainBytes} B` : '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('pages.inbounds.form.scanLatency')}>
                    {scanResult.latencyMs > 0 ? `${scanResult.latencyMs} ms` : '—'}
                  </Descriptions.Item>
                </Descriptions>
              </>
            }
          />
        </Form.Item>
      )}
    </>
  );
  const serverNames = (
    <>
      <FormField label="SNI" name={['streamSettings', 'realitySettings', 'serverNames']}>
        <Select
          mode="tags"
          tagRender={selectTagRender}
          tokenSeparators={[',']}
          style={{ width: '100%' }}
        />
      </FormField>
    </>
  );
  const clientVersions = (
    <>
      <FormField
        name={['streamSettings', 'realitySettings', 'maxTimediff']}
        label={t('pages.inbounds.form.maxTimeDiff')}
      >
        <InputNumber min={0} />
      </FormField>
      <FormField
        name={['streamSettings', 'realitySettings', 'minClientVer']}
        label={t('pages.inbounds.form.minClientVer')}
        tooltip={t('pages.inbounds.form.minClientVerHint')}
        onAfterChange={revalidateMaxClientVer}
        rules={{ validate: validateMinVersion }}
      >
        <Input placeholder="x.y.z" />
      </FormField>
      <FormField
        name={['streamSettings', 'realitySettings', 'maxClientVer']}
        label={t('pages.inbounds.form.maxClientVer')}
        tooltip={t('pages.inbounds.form.maxClientVerHint')}
        rules={{
          validate: (value, formValues) => validateMaxVersion(value, formValues?.streamSettings?.realitySettings?.minClientVer),
        }}
      >
        <Input placeholder="x.y.z" />
      </FormField>
    </>
  );
  const shortIdsInput = (
    <FormField name={['streamSettings', 'realitySettings', 'shortIds']} noStyle>
      <Select id={`${uid}-shortIds`} mode="tags" tagRender={selectTagRender}
        tokenSeparators={[',']} style={navigation ? undefined : { flex: 1 }} />
    </FormField>
  );
  const shortIds = navigation ? (
    <div className="vela-basic-field vela-reality-short-ids">
      <div className="vela-reality-short-ids-heading">
        <label htmlFor={`${uid}-shortIds`}>{t('pages.inbounds.form.shortIds')}</label>
        <button type="button" className="vela-protocol-action" disabled={saving}
          onClick={randomizeShortIds}>{t('regenerate')}</button>
      </div>
      {shortIdsInput}
    </div>
  ) : (
    <Form.Item htmlFor={`${uid}-shortIds`} label={t('pages.inbounds.form.shortIds')}>
      <Space.Compact block style={{ display: 'flex' }}>
        {shortIdsInput}
        <Button aria-label={t('regenerate')} icon={<ReloadOutlined aria-hidden />} onClick={randomizeShortIds} />
      </Space.Compact>
    </Form.Item>
  );
  const spider = (
    <>
      <Form.Item
        htmlFor={`${uid}-spiderX`}
        label={t('pages.inbounds.form.spiderX')}
        tooltip={t('pages.inbounds.form.spiderXHint')}
      >
        <Space.Compact block style={{ display: 'flex' }}>
          <FormField name={['streamSettings', 'realitySettings', 'settings', 'spiderX']} noStyle>
            <Input
              id={`${uid}-spiderX`}
              aria-describedby={`${uid}-spiderX-hint`}
              style={{ flex: 1 }}
            />
          </FormField>
          <Button
            aria-label={t('regenerate')}
            icon={<ReloadOutlined aria-hidden />}
            onClick={randomizeSpiderX}
          />
        </Space.Compact>
        <span id={`${uid}-spiderX-hint`} hidden>
          {t('pages.inbounds.form.spiderXHint')}
        </span>
      </Form.Item>
    </>
  );
  const keyPair = (
    <>
      <FormField
        name={['streamSettings', 'realitySettings', 'settings', 'publicKey']}
        label={t('pages.inbounds.publicKey')}
      >
        <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} />
      </FormField>
      <FormField
        name={['streamSettings', 'realitySettings', 'privateKey']}
        label={t('pages.inbounds.privatekey')}
      >
        <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} />
      </FormField>
      <Form.Item className="vela-inbound-inline-actions" label=" ">
        <Space>
          <Button type="primary" loading={saving} onClick={genRealityKeypair}>
            {t('pages.inbounds.form.getNewCert')}
          </Button>
          <Button danger onClick={clearRealityKeypair}>
            {t('clear')}
          </Button>
        </Space>
      </Form.Item>
    </>
  );
  const signature = (
    <>
      <FormField
        name={['streamSettings', 'realitySettings', 'mldsa65Seed']}
        label={t('pages.inbounds.form.mldsa65Seed')}
      >
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} />
      </FormField>
      <FormField
        name={['streamSettings', 'realitySettings', 'settings', 'mldsa65Verify']}
        label={t('pages.inbounds.form.mldsa65Verify')}
      >
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} />
      </FormField>
      <Form.Item className="vela-inbound-inline-actions" label=" ">
        <Space>
          <Button type="primary" loading={saving} onClick={genMldsa65}>
            {t('pages.inbounds.form.getNewSeed')}
          </Button>
          <Button danger onClick={clearMldsa65}>
            {t('clear')}
          </Button>
        </Space>
      </Form.Item>
    </>
  );
  const keyLog = (
    <>
      <FormField
        name={['streamSettings', 'realitySettings', 'masterKeyLog']}
        label={t('pages.inbounds.form.masterKeyLog')}
        tooltip={t('pages.inbounds.form.masterKeyLogTip')}
      >
        <Input placeholder="/path/to/sslkeylog.txt" />
      </FormField>
    </>
  );
  const watch = (
    <>
      <RealityWatchSection
        inboundId={inboundId}
        onNode={onNode}
        scanRealityCandidates={scanRealityCandidates}
        message={messageApi}
        onDraftChange={onWatchDraftChange}
        onSwitched={onWatchSwitched}
      />
    </>
  );
  const scanner = (
    <>
      <RealityTargetScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        scanRealityCandidates={scanRealityCandidates}
        onPick={(r) => applyRealityScanResult(r, true)}
        mldsa65Enabled={mldsa65Enabled}
      />
    </>
  );

  if (navigation) {
    const prefix = 'streamSettings.realitySettings';
    const label = (key: string) => t('pages.inbounds.form.' + key);
    const scanDetails = scanResult && [
      [label('scanSniUsed'), scanResult.host],
      ['TLS', scanResult.tlsVersion],
      ['ALPN', scanResult.alpn],
      [label('scanCurve'), scanResult.curveID],
      [label('scanCert'), certSummary(scanResult)],
      [label('scanCertExpiry'), scanResult.notAfter ? dayjs(scanResult.notAfter).format('YYYY-MM-DD HH:mm') : ''],
      [label('scanCertChain'), scanResult.certChainBytes > 0 ? `${scanResult.certChainBytes} B` : ''],
      [label('scanLatency'), scanResult.latencyMs > 0 ? `${scanResult.latencyMs} ms` : ''],
    ];
    const mobileOptions = (
      <div className="vela-protocol-list vela-mobile-security-section">
        <StreamFieldCard>
          {streamToggle(`${prefix}.show`, label('show'))}
          {streamNumber(`${prefix}.xver`, label('xver'), { min: 0 })}
          {streamNumber(`${prefix}.maxTimediff`, label('maxTimeDiff'), { min: 0 })}
          {streamText(`${prefix}.minClientVer`, label('minClientVer'), {
            placeholder: 'x.y.z', note: label('minClientVerHint'),
            rules: { validate: validateMinVersion }, onTextChange: revalidateMaxClientVer,
          })}
          {streamText(maxClientVerPath, label('maxClientVer'), {
            placeholder: 'x.y.z', note: label('maxClientVerHint'),
            rules: { validate: (value, values) => validateMaxVersion(value, values.streamSettings?.security === 'reality'
              ? values.streamSettings.realitySettings?.minClientVer : undefined) },
          })}
        </StreamFieldCard>
        <StreamFieldCard>
          {streamText(`${prefix}.settings.spiderX`, label('spiderX'), { note: label('spiderXHint') })}
          <div className="vela-basic-field">
            <div className="vela-protocol-actions">
              <button type="button" className="vela-protocol-action" onClick={randomizeSpiderX} disabled={saving}>
                {t('regenerate')}
              </button>
            </div>
          </div>
          {streamText(`${prefix}.masterKeyLog`, label('masterKeyLog'), {
            placeholder: '/path/to/sslkeylog.txt', note: label('masterKeyLogTip'),
          })}
        </StreamFieldCard>
      </div>
    );
    return (
      <>
        <MobileSecurityPanels mode="reality" navigation={navigation} saving={saving}
          primary={
            <div className="vela-protocol-list">
              <div className="vela-inline-settings">
                <StreamFieldCard>
                  {streamText(`${prefix}.target`, t('pages.inbounds.form.target'), {
                    placeholder: 'example.com:443',
                    rules: { validate: validateTarget },
                    note: t('pages.inbounds.form.mobileSecurity.targetHint'),
                  })}
                  <MobileSecurityChoice name={`${prefix}.serverNames`} label="SNI"
                    render={(props) => <Select {...props} mode="tags" tokenSeparators={[',']} />} />
                  {streamSelect(`${prefix}.settings.fingerprint`, 'uTLS',
                    Object.values(UTLS_FINGERPRINT).map((value) => ({ value, label: value })))}
                  <div className="vela-protocol-actions">
                    <button type="button" className="vela-protocol-action" disabled={scanning || saving}
                      onClick={() => scanRealityTarget()}>{t('pages.inbounds.form.scan')}</button>
                    <button type="button" className="vela-protocol-action" disabled={scanning || saving}
                      onClick={() => setScannerOpen(true)}>{t('pages.inbounds.form.findTargets')}</button>
                  </div>
                </StreamFieldCard>
              </div>
              {scanResult && scanDetails && (
                <article className="vela-inbound-result-card" aria-live="polite">
                  <header><strong>{scanResult.feasible
                    ? label('scanFeasible') : scanResult.reason || label('scanNotFeasible')}</strong></header>
                  {scanResult.privateTarget && <p>{label('scanPrivateNote')}</p>}
                  {mldsaChainTooSmall && <p>{t('pages.inbounds.form.scanMldsaCertChainTooSmall', {
                    length: scanResult.certChainBytes,
                    min: MLDSA65_MIN_CERT_CHAIN_BYTES,
                  })}</p>}
                  <dl>{scanDetails.map(([name, value]) => (
                    <div key={name}><dt>{name}</dt><dd>{value || '—'}</dd></div>
                  ))}</dl>
                </article>
              )}
            </div>
          }
          panels={{
            keys: navigation.active === 'keys' && <div className="vela-protocol-list">
              <div className="vela-basic-fields">
                {shortIds}
                {streamText(`${prefix}.settings.publicKey`, t('pages.inbounds.publicKey'))}
                {streamText(`${prefix}.privateKey`, t('pages.inbounds.privatekey'), { secret: true })}
                <div className="vela-protocol-actions">
                  <button type="button" className="vela-protocol-action" disabled={saving}
                    onClick={genRealityKeypair}>{t('pages.inbounds.form.getNewCert')}</button>
                  <button type="button" className="vela-protocol-action" disabled={saving}
                    onClick={clearRealityKeypair}>{t('clear')}</button>
                </div>
              </div>
              <div className="vela-basic-fields">
                {streamText(`${prefix}.mldsa65Seed`, t('pages.inbounds.form.mldsa65Seed'), { secret: true })}
                {streamText(`${prefix}.settings.mldsa65Verify`, t('pages.inbounds.form.mldsa65Verify'))}
                <div className="vela-protocol-actions">
                  <button type="button" className="vela-protocol-action" disabled={saving}
                    onClick={genMldsa65}>{t('pages.inbounds.form.getNewSeed')}</button>
                  <button type="button" className="vela-protocol-action" disabled={saving}
                    onClick={clearMldsa65}>{t('clear')}</button>
                </div>
              </div>
            </div>,
            'reality-options': mobileOptions,
            'fallback-limits': <div className="vela-protocol-list">
              {limits.map((dir) => (
                <section key={dir} aria-label={t(`pages.inbounds.form.${dir}`)}>
                  <h2 className="vela-stream-subtitle">{t(`pages.inbounds.form.${dir}`)}</h2>
                  <StreamFieldCard>
                    {(['afterBytes', 'bytesPerSec', 'burstBytesPerSec'] as const).map((field) => (
                      <div className="vela-protocol-field" key={field}>
                        {streamNumber(`${prefix}.${dir}.${field}`, t(`pages.inbounds.form.${field}`), {
                          min: 0, note: t(`pages.inbounds.form.${field}Tip`),
                        })}
                      </div>
                    ))}
                  </StreamFieldCard>
                </section>
              ))}
            </div>,
            watch,
          }}
        />
        {scanner}
      </>
    );
  }

  return (
    <>
      {diagnostics}{fingerprintField}{targetField}{scanStatus}{serverNames}{clientVersions}
      {shortIds}{spider}{keyPair}{signature}{keyLog}
      <Collapse style={{ marginBottom: 14 }} items={limitItems} />
      {watch}{scanner}
    </>
  );
}

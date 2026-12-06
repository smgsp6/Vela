import FormSelect from '@/components/form/FormSelect';
import { useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { CheckCircleOutlined, DownOutlined, ExclamationCircleOutlined, InfoCircleOutlined, LoadingOutlined } from '@ant-design/icons';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTranslation } from 'react-i18next';
import {
  Button,
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Modal,
  Switch,
  message,
} from 'antd';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { selectTagRender } from '@/components/form';
import type { NodeRecord } from '@/api/queries/useNodesQuery';
import type { RemoteInboundOption } from '@/api/queries/useNodeMutations';
import type { Msg } from '@/utils';
import { NodeFormSchema, type NodeFormValues, type ProbeResult } from '@/schemas/node';
import { FormField, rhfZodValidate } from '@/components/form/rhf';
import { useOutboundTagGroups } from '@/api/queries/useOutboundTags';
import '@/components/form/MobileEditor.css';
import './NodeFormModal.css';

type Mode = 'add' | 'edit';

interface NodeFormModalProps {
  open: boolean;
  title?: string;
  mode: Mode;
  node: NodeRecord | null;
  testConnection: (payload: Partial<NodeRecord>) => Promise<Msg<ProbeResult>>;
  fetchFingerprint: (payload: Partial<NodeRecord>) => Promise<Msg<string>>;
  fetchInbounds: (payload: Partial<NodeRecord>) => Promise<Msg<RemoteInboundOption[]>>;
  save: (payload: Partial<NodeRecord>) => Promise<Msg<unknown>>;
  onOpenChange: (open: boolean) => void;
}

type NodeFormDraft = Omit<NodeFormValues, 'port'> & { port?: number };

function defaultValues(): NodeFormDraft {
  return {
    id: 0,
    name: '',
    remark: '',
    scheme: 'https',
    address: '',
    basePath: '/',
    apiToken: '',
    hasStoredToken: false,
    enable: true,
    allowPrivateAddress: false,
    tlsVerifyMode: 'verify',
    pinnedCertSha256: '',
    inboundSyncMode: 'all',
    inboundTags: [],
    outboundTag: '',
  };
}

export default function NodeFormModal({
  open,
  title: customTitle,
  mode,
  node,
  testConnection,
  fetchFingerprint,
  fetchInbounds,
  save,
  onOpenChange,
}: NodeFormModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const methods = useForm<NodeFormValues>({ defaultValues: defaultValues() });
  const [messageApi, messageContextHolder] = message.useMessage();

  const [submitting, setSubmitting] = useState(false);
  const [endpointDetailsOpen, setEndpointDetailsOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [fetchingPin, setFetchingPin] = useState(false);
  const [fetchingInbounds, setFetchingInbounds] = useState(false);
  const [inboundOptions, setInboundOptions] = useState<RemoteInboundOption[]>([]);
  const [testResult, setTestResult] = useState<ProbeResult | null>(null);
  const [saveError, setSaveError] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const httpWarningRef = useRef<HTMLParagraphElement>(null);
  const scheme = useWatch({ control: methods.control, name: 'scheme' }) ?? 'https';
  const port = useWatch({ control: methods.control, name: 'port' });
  const basePath = useWatch({ control: methods.control, name: 'basePath' });
  const tlsVerifyMode = useWatch({ control: methods.control, name: 'tlsVerifyMode' }) ?? 'verify';
  const inboundSyncMode = useWatch({ control: methods.control, name: 'inboundSyncMode' }) ?? 'all';
  const { data: outboundGroups } = useOutboundTagGroups({ excludeBlackhole: true });

  // Outbounds and balancers share one picker (like the panel-outbound selector);
  // when balancers exist they get a labeled group so it's clear the selection
  // routes through a balancer. Empty falls back to the placeholder ("Direct
  // connection") rather than a synthetic option, so it can't read as a second
  // "direct" next to a real freedom outbound.
  const outboundOptions = useMemo<
    (
      | { label: string; value: string }
      | { label: string; options: { label: string; value: string }[] }
    )[]
  >(() => {
    const outOpts = (outboundGroups?.outbounds ?? []).map((tag) => ({ label: tag, value: tag }));
    if (!outboundGroups?.balancers.length) return outOpts;
    return [
      { label: t('pages.xray.Outbounds'), options: outOpts },
      {
        label: t('pages.xray.Balancers'),
        options: outboundGroups.balancers.map((tag) => ({ label: tag, value: tag })),
      },
    ];
  }, [outboundGroups, t]);

  // Reset during render, not in an effect, so the first frame is already clean.
  const [synced, setSynced] = useState<{ mode: string; node: NodeRecord | null } | null>(null);
  if (!open) {
    if (synced) setSynced(null);
  } else if (!synced || synced.mode !== mode || synced.node !== (node ?? null)) {
    setSynced({ mode, node: node ?? null });
    const base = defaultValues();
    const next: NodeFormDraft =
      mode === 'edit' && node
        ? {
            ...base,
            ...(node as unknown as Partial<NodeFormValues>),
            id: node.id,
            scheme: (node.scheme as 'http' | 'https') || base.scheme,
            port: node.port ?? 2053,
            inboundSyncMode: (node.inboundSyncMode as 'all' | 'selected') || base.inboundSyncMode,
            inboundTags: node.inboundTags ?? [],
            apiToken: '',
            hasStoredToken: node.hasApiToken ?? false,
          }
        : base;
    if (next.scheme === 'http') next.tlsVerifyMode = 'skip';
    methods.reset(next);
    setInboundOptions((next.inboundTags || []).map((tag) => ({ tag })));
    setTestResult(null);
    setSaveError(false);
    setEndpointDetailsOpen(false);
  }

  const title = useMemo(
    () => customTitle ?? (mode === 'edit' ? t('pages.nodes.editNode') : t('pages.nodes.addNode')),
    [customTitle, mode, t],
  );

  const editingWithToken = mode === 'edit' && Boolean(node?.hasApiToken);

  function buildPayload(values: NodeFormValues): Partial<NodeRecord> {
    const token = values.apiToken.trim();
    const payload: Partial<NodeRecord> = {
      id: values.id || 0,
      name: values.name.trim(),
      remark: values.remark?.trim() || '',
      scheme: values.scheme,
      address: values.address.trim(),
      port: values.port,
      basePath: values.basePath.trim() || '/',
      enable: values.enable,
      allowPrivateAddress: values.allowPrivateAddress,
      tlsVerifyMode: values.tlsVerifyMode,
      pinnedCertSha256: values.tlsVerifyMode === 'pin' ? values.pinnedCertSha256.trim() : '',
      inboundSyncMode: values.inboundSyncMode,
      inboundTags: values.inboundSyncMode === 'selected' ? values.inboundTags : [],
      outboundTag: values.outboundTag || '',
    };
    if (token) payload.apiToken = token;
    return payload;
  }

  function applyProtocol(value: unknown) {
    const current = methods.getValues('tlsVerifyMode');
    if (value === 'http') methods.setValue('tlsVerifyMode', 'skip');
    else if (current === 'skip') methods.setValue('tlsVerifyMode', 'verify');
  }

  function applyEndpoint(text: string) {
    const url = URL.canParse(text) ? new URL(text) : undefined;
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.port === '0') {
      methods.setError('address', { message: 'pages.nodes.invalidEndpoint' }, { shouldFocus: true });
      return false;
    }
    const protocol = url.protocol === 'https:' ? 'https' : 'http';
    methods.clearErrors(['address', 'port']);
    methods.setValue('scheme', protocol, { shouldDirty: true });
    methods.setValue('address', url.hostname.replace(/^\[|\]$/g, ''), { shouldDirty: true });
    methods.setValue('port', Number(url.port || (protocol === 'https' ? 443 : 80)), { shouldDirty: true });
    methods.setValue('basePath', url.pathname, { shouldDirty: true });
    applyProtocol(protocol);
    return true;
  }

  function pasteAddress(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text').trim();
    if (!/^https?:\/\//i.test(text)) return;
    event.preventDefault();
    applyEndpoint(text);
  }

  function prepareConnection() {
    const address = methods.getValues('address').trim();
    if (address.includes('://')) {
      const previousScheme = methods.getValues('scheme');
      if (!applyEndpoint(address)) return false;
      if (previousScheme === 'https' && methods.getValues('scheme') === 'http') {
        requestAnimationFrame(() => {
          httpWarningRef.current?.focus({ preventScroll: true });
          httpWarningRef.current?.scrollIntoView({ block: 'nearest' });
        });
        return false;
      }
    }
    const targetPort = methods.getValues('port');
    if (isMobile && (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535)) {
      setEndpointDetailsOpen(true);
    }
    return true;
  }

  function validate(values: NodeFormValues) {
    const result = NodeFormSchema.safeParse(values);
    if (result.success) return result.data;
    const issue = result.error.issues[0];
    const field = issue?.path[0] as keyof NodeFormValues | undefined;
    if (field) methods.setError(field, { message: issue.message }, { shouldFocus: true });
    return null;
  }

  async function probe(values: NodeFormValues) {
    try {
      const response = await testConnection(buildPayload(values));
      return response?.success && response.obj
        ? response.obj
        : { status: 'offline', error: response?.msg };
    } catch {
      return { status: 'offline' };
    }
  }

  async function onTest() {
    if (testing || submitting || !prepareConnection() || !(await methods.trigger(['name', 'address', 'port']))) return;
    const values = validate(methods.getValues());
    if (!values) return;
    setTesting(true);
    setTestResult(null);
    setSaveError(false);
    try {
      setTestResult(await probe(values));
      if (isMobile) showResult();
    } finally {
      setTesting(false);
    }
  }

  async function onFetchPin() {
    if (!prepareConnection() || !(await methods.trigger(['name', 'address', 'port']))) return;
    setFetchingPin(true);
    try {
      const payload = buildPayload(methods.getValues());
      const msg = await fetchFingerprint(payload);
      if (msg?.success && msg.obj) {
        methods.setValue('pinnedCertSha256', msg.obj);
        messageApi.success(t('pages.nodes.pinFetched'));
      } else {
        messageApi.error(msg?.msg || t('pages.nodes.pinFetchFailed'));
      }
    } finally {
      setFetchingPin(false);
    }
  }

  async function onFetchInbounds() {
    if (!prepareConnection() || !(await methods.trigger(['name', 'address', 'port', 'apiToken']))) return;
    setFetchingInbounds(true);
    try {
      const msg = await fetchInbounds(buildPayload(methods.getValues()));
      if (msg?.success && Array.isArray(msg.obj)) {
        setInboundOptions(msg.obj);
        messageApi.success(t('pages.nodes.inboundsLoaded', { count: msg.obj.length }));
      } else {
        messageApi.error(msg?.msg || t('pages.nodes.inboundsLoadFailed'));
      }
    } finally {
      setFetchingInbounds(false);
    }
  }

  function showResult() {
    requestAnimationFrame(() => {
      resultRef.current?.focus({ preventScroll: true });
      resultRef.current?.scrollIntoView({ block: 'nearest' });
    });
  }

  async function onFinish(values: NodeFormValues) {
    if (submitting || testing) return;
    const valid = validate(values);
    if (!valid) return;
    setSubmitting(true);
    setTestResult(null);
    setSaveError(false);
    try {
      const result = await probe(valid);
      setTestResult(result);
      if (result.status !== 'online') {
        showResult();
        return;
      }
      const response = await save(buildPayload(valid));
      if (response?.success) {
        onOpenChange(false);
      } else {
        setSaveError(true);
        showResult();
      }
    } catch {
      setSaveError(true);
      showResult();
    } finally {
      setSubmitting(false);
    }
  }

  function close() {
    if (!submitting) onOpenChange(false);
  }

  const busy = testing || submitting;
  const nameField = (
    <FormField label={t('pages.nodes.name')} name="name"
      rules={{ validate: rhfZodValidate(NodeFormSchema.shape.name) }}>
      <Input placeholder={t(isMobile ? 'pages.nodes.deviceNamePlaceholder' : 'pages.nodes.namePlaceholder')} enterKeyHint="done" />
    </FormField>
  );
  const addressField = (
    <FormField label={t('pages.nodes.address')} name="address"
      rules={{ validate: rhfZodValidate(NodeFormSchema.shape.address) }}
      extra={!isMobile && mode === 'add' ? t('pages.nodes.pasteEndpointHint') : undefined}>
      <Input placeholder={isMobile ? t('pages.nodes.endpointPlaceholder') : t('pages.nodes.addressPlaceholder')} onPaste={pasteAddress} inputMode="url" enterKeyHint="done"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} />
    </FormField>
  );
  const endpointFields = (
    <>
      <div className="vela-node-form-pair">
        <FormField label={t('pages.nodes.scheme')} name="scheme" onAfterChange={applyProtocol}>
          <FormSelect options={[{ value: 'https', label: 'HTTPS' }, { value: 'http', label: 'HTTP' }]} />
        </FormField>
        <FormField label={t('pages.nodes.port')} name="port"
          rules={{ required: 'pages.nodes.toasts.fillRequired', validate: rhfZodValidate(NodeFormSchema.shape.port) }}>
          <InputNumber min={1} max={65535} inputMode="numeric" enterKeyHint="done" controls={false} />
        </FormField>
      </div>
      <FormField label={t('pages.nodes.basePath')} name="basePath">
        <Input placeholder="/" inputMode="url" enterKeyHint="done" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </FormField>
    </>
  );
  const tokenField = (
    <FormField label={t('pages.nodes.apiToken')} name="apiToken"
      rules={{ validate: rhfZodValidate(NodeFormSchema.shape.apiToken) }}
      extra={editingWithToken ? t('pages.nodes.apiTokenKeepHint') : undefined}>
      <Input.Password autoComplete="off" placeholder={t(editingWithToken
        ? 'pages.nodes.apiTokenKeepHint' : 'pages.nodes.nodeTokenPlaceholder')} />
    </FormField>
  );
  const securityFields = (
    <>
      <FormField label={t('pages.nodes.allowPrivateAddress')} name="allowPrivateAddress" valueProp="checked"
        tooltip={t('pages.nodes.allowPrivateAddressHint')}>
        <Switch />
      </FormField>
      {scheme === 'https' && (
        <FormField label={t('pages.nodes.tlsVerifyMode')} name="tlsVerifyMode" tooltip={t('pages.nodes.tlsVerifyModeHint')}>
          <FormSelect presentation="sheet" options={[
            { value: 'verify', label: t('pages.nodes.tlsVerify') },
            { value: 'pin', label: t('pages.nodes.tlsPin') },
            { value: 'mtls', label: t('pages.nodes.tlsMtls') },
            { value: 'skip', label: t('pages.nodes.tlsSkip') },
          ]} />
        </FormField>
      )}
      {tlsVerifyMode === 'skip' && (
        <p className="vela-node-form-note" data-tone="warning" role="status"
          ref={scheme === 'http' ? httpWarningRef : undefined} tabIndex={scheme === 'http' ? -1 : undefined}>
          <ExclamationCircleOutlined aria-hidden />
          <span>{t(scheme === 'http' ? 'pages.nodes.httpWarning' : 'pages.nodes.tlsSkipWarning')}</span>
        </p>
      )}
      {tlsVerifyMode === 'mtls' && (
        <p className="vela-node-form-note" role="status">
          <InfoCircleOutlined aria-hidden />
          <span>{t('pages.nodes.mtlsFormHint')}</span>
        </p>
      )}
      {tlsVerifyMode === 'pin' && (
        <>
          <FormField label={t('pages.nodes.pinnedCert')} name="pinnedCertSha256"
            extra={t('pages.nodes.pinCompareHint')}>
            <Input placeholder={t('pages.nodes.pinnedCertPlaceholder')} enterKeyHint="done"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </FormField>
          <div className="vela-node-form-action">
            <Button type="text" loading={fetchingPin} onClick={onFetchPin}>{t('pages.nodes.fetchPin')}</Button>
          </div>
        </>
      )}
    </>
  );
  const testAction = (
    <div className="vela-node-form-action">
      <Button type="text" loading={testing} disabled={submitting} onClick={onTest}>
        {t('pages.nodes.testConnection')}
      </Button>
    </div>
  );
  const connectionError = testResult?.error;
  const connectionTimedOut = connectionError &&
    /context deadline exceeded|\bi\/o timeout\b|client\.timeout exceeded|\bconnection timed out\b/i.test(connectionError);
  const connectionResult = (testResult || saveError) && (
    <div className="vela-node-form-note" data-tone={testResult?.status === 'online' && !saveError ? 'success' : 'warning'}
      role="status" ref={resultRef} tabIndex={-1}>
      {testResult?.status === 'online' && !saveError
        ? <CheckCircleOutlined aria-hidden /> : <ExclamationCircleOutlined aria-hidden />}
      <div>
        <strong>{t(saveError ? 'pages.nodes.saveNodeFailed' : testResult?.status === 'online'
          ? 'pages.nodes.connectionOk' : 'pages.nodes.connectionFailed', { ms: testResult?.latencyMs ?? 0 })}</strong>
        {!saveError && connectionError && <small>{connectionTimedOut
          ? t('pages.nodes.connectionTimeout') : connectionError}</small>}
        {!saveError && testResult?.status === 'online' && testResult.xrayVersion && <small>Xray {testResult.xrayVersion}</small>}
      </div>
    </div>
  );
  const advancedFields = (
    <>
      <FormField label={t('pages.nodes.remark')} name="remark"><Input /></FormField>
      <FormField label={t('pages.nodes.enable')} name="enable" valueProp="checked"><Switch /></FormField>
      <FormField label={t('pages.nodes.outboundTag')} name="outboundTag" tooltip={t('pages.nodes.outboundTagHint')}
        transform={{ input: (v) => (v as string) || undefined }}>
        <FormSelect allowClear showSearch placeholder={t('pages.nodes.outboundTagPlaceholder')} options={outboundOptions} />
      </FormField>
      <FormField label={t('pages.nodes.inboundSyncMode')} name="inboundSyncMode" tooltip={t('pages.nodes.inboundSyncModeHint')}>
        <FormSelect options={[
          { value: 'all', label: t('pages.nodes.allInbounds') },
          { value: 'selected', label: t('pages.nodes.selectedInbounds') },
        ]} />
      </FormField>
      {inboundSyncMode === 'selected' && (
        <>
          <FormField label={t('pages.nodes.inboundTags')} name="inboundTags" tooltip={t('pages.nodes.inboundTagsHint')}>
            <FormSelect mode="multiple" tagRender={selectTagRender} allowClear loading={fetchingInbounds}
              placeholder={t('pages.nodes.inboundTagsPlaceholder')} options={inboundOptions.map((inbound) => ({
                value: inbound.tag,
                label: `${inbound.remark || inbound.tag}${inbound.protocol ? ` (${inbound.protocol}:${inbound.port || 0})` : ''}`,
              }))} />
          </FormField>
          <div className="vela-node-form-action">
            <Button type="text" loading={fetchingInbounds} onClick={onFetchInbounds}>{t('pages.nodes.loadInbounds')}</Button>
          </div>
        </>
      )}
    </>
  );

  const saveLabel = mode === 'add'
    ? t(isMobile ? 'velaServers.addHost' : 'pages.nodes.connectAndSave')
    : t('save');
  function saveNode() {
    if (!prepareConnection()) return;
    void methods.handleSubmit(onFinish, ({ port: portError }) => {
      if (isMobile && portError && !methods.getFieldState('name').invalid && !methods.getFieldState('address').invalid) {
        requestAnimationFrame(() => methods.setFocus('port'));
      }
    })();
  }

  return (
    <>
      {messageContextHolder}
      <FormProvider {...methods}>
        {isMobile ? (open && (
          <MobilePanelSurface
            mode="screen"
            bottomBack
            title={title}
            className="vela-node-connect vela-mobile-editor vela-management-task vela-keyboard-stable-editor"
            onClose={close}
            closeDisabled={submitting}
            footer={
              <button type="button" aria-busy={submitting || undefined} disabled={busy} onClick={saveNode}>
                {submitting && <LoadingOutlined aria-hidden />}
                {saveLabel}
              </button>
            }
          >
            <ConfigProvider getPopupContainer={(trigger) => trigger?.closest<HTMLElement>('.vela-mobile-panel-scroll') ?? document.body}>
              <Form layout="vertical" disabled={busy}>
                <section className="vela-mobile-editor-card vela-node-connect-card">
                  <h2>{t('pages.nodes.connectionDetails')}</h2>
                  {addressField}
                  <details className="vela-node-connect-parameters" open={endpointDetailsOpen}
                    onToggle={(event) => setEndpointDetailsOpen(event.currentTarget.open)}>
                    <summary>
                      <span>{t('pages.nodes.endpointOptions')}</span>
                      {!endpointDetailsOpen && port > 0 && <bdi>{scheme.toUpperCase()} · {port}{basePath && basePath !== '/' ? ` ${basePath}` : ''}</bdi>}
                      <DownOutlined aria-hidden />
                    </summary>
                    {endpointFields}
                  </details>
                  {nameField}
                </section>
                <section className="vela-mobile-editor-card vela-node-connect-card">
                  <h2>{t('pages.nodes.connectionSecurity')}</h2>
                  {securityFields}
                  {tokenField}
                </section>
                <section className="vela-mobile-editor-card vela-node-connect-card">
                  {testAction}
                  <details>
                    <summary>
                      <span>{t('pages.xray.advancedTemplate')}</span>
                      <DownOutlined aria-hidden />
                    </summary>
                    {advancedFields}
                  </details>
                </section>
                {connectionResult && <div className="vela-node-connect-result">{connectionResult}</div>}
              </Form>
            </ConfigProvider>
          </MobilePanelSurface>
        )) : (
          <Modal
            open={open}
            title={title}
            confirmLoading={submitting}
            okText={saveLabel}
            okButtonProps={{ disabled: busy }}
            cancelText={t('cancel')}
            mask={{ closable: false }}
            width="640px"
            onOk={saveNode}
            onCancel={close}
          >
            <Form className="vela-node-desktop-editor" layout="vertical" disabled={busy}>
              <h3>{t('pages.nodes.connectionDetails')}</h3>
              {nameField}
              {addressField}
              {endpointFields}
              <h3>{t('pages.nodes.connectionSecurity')}</h3>
              {securityFields}
              {tokenField}
              <h3>{t('pages.nodes.connectionStatus')}</h3>
              {testAction}
              {connectionResult}
              <details className="vela-node-form-advanced">
                <summary>{t('pages.xray.advancedTemplate')}</summary>
                {advancedFields}
              </details>
            </Form>
          </Modal>
        )}
      </FormProvider>
    </>
  );
}

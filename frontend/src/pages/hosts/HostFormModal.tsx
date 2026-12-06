import FormSelect from '@/components/form/FormSelect';
import MobileEditor from '@/components/form/MobileEditor';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Form,
  Input,
  InputNumber,
  Modal,
  Switch,
  Tabs,
  Typography,
  message,
} from 'antd';
import {
  ProfileOutlined,
  SafetyCertificateOutlined,
  ControlOutlined,
  NodeIndexOutlined,
  SettingOutlined,
  PartitionOutlined,
  DeploymentUnitOutlined,
  RocketOutlined,
} from '@ant-design/icons';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';

import type { HostRecord } from '@/api/queries/useHostsQuery';
import { BulkAddHostSchema, type BulkAddHostValues } from '@/schemas/api/host';
import type { InboundOption } from '@/schemas/client';
import { ALPN_OPTION, UTLS_FINGERPRINT } from '@/schemas/primitives';
import { CipherSuitesSelect, selectTagRender } from '@/components/form';
import DynamicEchHelper from '@/components/form/DynamicEchHelper';
import { FormField, rhfZodValidate } from '@/components/form/rhf';
import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { catTabLabel } from '@/pages/settings/catTabLabel';
import { withHostPort } from '@/lib/hosts/host-port';
import { HostFinalMaskForm, HostMuxForm, HostSockoptForm } from './json-forms';
import './HostAddressEditor.css';

type FormShape = Omit<BulkAddHostValues, 'isDisabled'> & {
  enable: boolean;
};

interface HostFormModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  host: HostRecord | null;
  inboundOptions: InboundOption[];
  existingHosts: HostRecord[];
  save: (payload: BulkAddHostValues) => Promise<{ success?: boolean; msg?: string } | undefined>;
  onOpenChange: (open: boolean) => void;
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

function defaultsFor(host: HostRecord | null): FormShape {
  const initialSnis =
    host?.snis && host.snis.length > 0
      ? host.snis.filter((s) => s && s.trim() !== '')
      : host?.sni && host.sni.trim() !== ''
        ? [host.sni.trim()]
        : [];

  return {
    inboundIds: host?.inboundIds ?? [],
    hosts: (host?.hosts || []).filter((h) => h && h.trim() !== ''),
    sortOrder: host?.sortOrder ?? 0,
    remark: host?.remark ?? '',
    serverDescription: host?.serverDescription ?? '',
    enable: host ? !host.isDisabled : true,
    isHidden: host?.isHidden ?? false,
    tags: host?.tags ?? [],
    port: host?.port ?? 0,
    security: host?.security ? (host.security as BulkAddHostValues['security']) : 'same',
    sni: host?.sni ?? '',
    snis: initialSnis,
    sniSharedRandom: initialSnis.length > 1 && (host?.sniSharedRandom ?? false),
    hostHeader: host?.hostHeader ?? '',
    path: host?.path ?? '',
    alpn: (host?.alpn as BulkAddHostValues['alpn']) ?? [],
    fingerprint: host?.fingerprint as BulkAddHostValues['fingerprint'],
    cipherSuites: host?.cipherSuites ?? '',
    overrideSniFromAddress: host?.overrideSniFromAddress ?? false,
    keepSniBlank: host?.keepSniBlank ?? false,
    pinnedPeerCertSha256: host?.pinnedPeerCertSha256 ?? [],
    verifyPeerCertByName: (host?.verifyPeerCertByName as string | undefined) ?? '',
    allowInsecure: host?.allowInsecure ?? false,
    echConfigList: host?.echConfigList ?? '',
    muxParams: asString(host?.muxParams),
    sockoptParams: asString(host?.sockoptParams),
    finalMask: host?.finalMask ?? '',
    vlessRoute: host?.vlessRoute ?? '',
    excludeFromSubTypes:
      (host?.excludeFromSubTypes as BulkAddHostValues['excludeFromSubTypes']) ?? [],
    nodeGuids: host?.nodeGuids ?? [],
    mihomoIpVersion: host?.mihomoIpVersion as BulkAddHostValues['mihomoIpVersion'],
    mihomoX25519: host?.mihomoX25519 ?? false,
    shuffleHost: host?.shuffleHost ?? false,
    randomCount: host?.randomCount ?? 1,
  };
}

export default function HostFormModal({
  open,
  mode,
  host,
  inboundOptions,
  existingHosts,
  save,
  onOpenChange,
}: HostFormModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const methods = useForm<FormShape>({ defaultValues: defaultsFor(host) });
  const [messageApi, messageContextHolder] = message.useMessage();
  const [loading, setLoading] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);

  const security = (useWatch({ control: methods.control, name: 'security' }) ?? 'same') as string;
  const fingerprint = (useWatch({ control: methods.control, name: 'fingerprint' }) ?? '') as string;
  const watchedSnis = useWatch({ control: methods.control, name: 'snis' });
  const hasMultipleSnis = Boolean(
    watchedSnis && watchedSnis.filter((s) => typeof s === 'string' && s.trim() !== '').length > 1,
  );

  const hostSni = watchedSnis?.[0] ?? '';
  const hostEchConfig = useWatch({ control: methods.control, name: 'echConfigList' }) ?? '';
  const showTls = security === 'tls' || security === 'reality' || security === 'same';
  const showTlsExtras = security === 'tls' || security === 'same';
  const isCipherSuitesEnabled = showTlsExtras && (!fingerprint || fingerprint === 'unsafe');
  const watchedHosts = useWatch({ control: methods.control, name: 'hosts' });
  const hasCidr = Boolean(watchedHosts?.some((h) => typeof h === 'string' && h.includes('/')));

  // React resets this during render rather than in an effect so the modal's
  // first open frame already shows cleared fields.
  const openHost = open ? host : null;
  const [syncedHost, setSyncedHost] = useState(openHost);
  if (openHost !== syncedHost) {
    setSyncedHost(openHost);
    if (open) {
      methods.reset(defaultsFor(host));
      setLoading(false);
    }
  }

  const { nodes } = useNodesQuery();

  const inboundSelectOptions = useMemo(
    () =>
      inboundOptions.map((ib) => ({
        value: ib.id,
        label: ib.remark || ib.tag || `#${ib.id}`,
      })),
    [inboundOptions],
  );

  const nodeSelectOptions = useMemo(
    () =>
      nodes
        .filter((n) => n.guid)
        .map((n) => ({ value: n.guid as string, label: n.name || n.remark || (n.guid as string) })),
    [nodes],
  );

  const alpnOptions = useMemo(
    () => Object.values(ALPN_OPTION).map((v) => ({ value: v, label: v })),
    [],
  );
  const fpOptions = useMemo(
    // '' = None first: Hysteria (and any no-uTLS host) must be selectable.
    () => [
      { value: '', label: t('none') },
      ...Object.values(UTLS_FINGERPRINT).map((v) => ({ value: v, label: v })),
    ],
    [t],
  );

  const hostOptions = useMemo(() => {
    const addresses = new Set<string>();
    for (const h of existingHosts || []) {
      if (h.hosts) {
        for (const addr of h.hosts) {
          if (addr && addr.trim() !== '') {
            addresses.add(addr);
          }
        }
      }
    }
    return Array.from(addresses).map((addr) => ({ value: addr, label: addr }));
  }, [existingHosts]);

  const sniOptions = useMemo(() => {
    const snis = new Set<string>();
    for (const h of existingHosts || []) {
      if (h.snis) {
        for (const s of h.snis) {
          if (s && s.trim() !== '') snis.add(s.trim());
        }
      }
      if (h.sni && h.sni.trim() !== '') {
        snis.add(h.sni.trim());
      }
    }
    return Array.from(snis).map((s) => ({ value: s, label: s }));
  }, [existingHosts]);

  const onFinish = async (values: FormShape) => {
    if (loading) return;
    const { enable, ...rest } = values;
    const isDisabled = !enable;
    const cleanedSnis = (rest.snis || []).map((s) => s.trim()).filter(Boolean);
    const payload: BulkAddHostValues = {
      ...rest,
      hosts: (rest.hosts || []).filter((h) => h && h.trim() !== ''),
      sni: cleanedSnis[0] ?? '',
      snis: cleanedSnis,
      sniSharedRandom: cleanedSnis.length > 1 && Boolean(rest.sniSharedRandom),
      isDisabled,
    };
    setLoading(true);
    setSaveError(false);
    try {
      const res = await save(payload);
      if (res?.success) {
        messageApi.success(
          t(mode === 'add' ? 'pages.hosts.toasts.add' : 'pages.hosts.toasts.update'),
        );
        onOpenChange(false);
      } else if (!isMobile && res?.msg) {
        messageApi.error(res.msg);
      } else {
        setSaveError(true);
      }
    } catch {
      if (isMobile) setSaveError(true);
      else messageApi.error(t('somethingWentWrong'));
    } finally {
      setLoading(false);
    }
  };

  const addressFields = {
    remark: (
      <FormField
        name="remark"
        label={t(isMobile ? 'pages.hosts.addressName' : 'pages.hosts.fields.remark')}
        tooltip={t('pages.hosts.hints.remark')}
        rules={{ validate: rhfZodValidate(BulkAddHostSchema.shape.remark) }}
      >
        <Input maxLength={256} placeholder={isMobile ? t('pages.hosts.addressNamePlaceholder') : undefined} />
      </FormField>
    ),
    serverDescription: (
      <FormField
        name="serverDescription"
        label={t('pages.hosts.fields.serverDescription')}
        tooltip={t('pages.hosts.hints.serverDescription')}
      >
        <Input maxLength={64} />
      </FormField>
    ),
    inboundIds: (
      <FormField
        name="inboundIds"
        label={t('pages.hosts.fields.inbound')}
        rules={{ validate: rhfZodValidate(BulkAddHostSchema.shape.inboundIds) }}
      >
        <FormSelect
          mode="multiple"
          presentation="sheet"
          tagRender={selectTagRender}
          options={inboundSelectOptions}
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={t('pages.hosts.selectInbound')}
        />
      </FormField>
    ),
    hosts: (
      <FormField
        name="hosts"
        label={t('pages.hosts.fields.address')}
        tooltip={isMobile ? undefined : t('pages.hosts.hints.address')}
        rules={{ validate: rhfZodValidate(BulkAddHostSchema.shape.hosts) }}
      >
        <FormSelect
          mode="tags"
          tagRender={selectTagRender}
          options={hostOptions}
          tokenSeparators={[',', ';', ' ']}
          placeholder={isMobile ? t('pages.hosts.addressPlaceholder') : 'cdn.example.com, cdn2.example.com:443'}
        />
      </FormField>
    ),
    randomCount: hasCidr && (
      <FormField name="randomCount" label={t('pages.hosts.fields.randomCount')}>
        <InputNumber min={1} max={100} />
      </FormField>
    ),
    port: (
      <FormField
        name="port"
        label={t('pages.hosts.fields.port')}
        tooltip={isMobile ? undefined : t('pages.hosts.hints.port')}
        transform={isMobile ? { input: (value) => value || null, output: (value) => value ?? 0 } : undefined}
        onAfterChange={(value) =>
          methods.setValue(
            'hosts',
            withHostPort(methods.getValues('hosts') ?? [], Number(value) || 0),
          )
        }
      >
        <InputNumber min={0} max={65535} controls={!isMobile}
          inputMode="numeric" placeholder={isMobile ? t('pages.hosts.inheritPort') : undefined} />
      </FormField>
    ),
    tags: (
      <FormField
        name="tags"
        label={t('pages.hosts.fields.tags')}
        tooltip={t('pages.hosts.hints.tags')}
      >
        <FormSelect mode="tags" tagRender={selectTagRender} allowClear tokenSeparators={[',']} />
      </FormField>
    ),
    nodeGuids: (
      <FormField
        name="nodeGuids"
        label={t('pages.hosts.fields.nodeGuids')}
        tooltip={t('pages.hosts.hints.nodeGuids')}
      >
        <FormSelect
          mode="multiple"
          tagRender={selectTagRender}
          allowClear
          options={nodeSelectOptions}
          showSearch={{ optionFilterProp: 'label' }}
        />
      </FormField>
    ),
    enable: (
      <FormField name="enable" label={t('pages.hosts.fields.enable')} valueProp="checked">
        <Switch />
      </FormField>
    ),
  };

  const advancedItems = [
    {
      key: 'adv-general',
      forceRender: true,
      label: catTabLabel(
        <SettingOutlined aria-hidden />,
        t('pages.hosts.sections.general'),
        isMobile,
      ),
      children: (
        <>
          <FormField name="hostHeader" label={t('pages.hosts.fields.hostHeader')}>
            <Input />
          </FormField>
          <FormField name="path" label={t('pages.hosts.fields.path')}>
            <Input />
          </FormField>
          <FormField
            name="vlessRoute"
            label={t('pages.hosts.fields.vlessRoute')}
            tooltip={t('pages.hosts.hints.vlessRoute')}
          >
            <Input placeholder="443" />
          </FormField>
          <FormField
            name="excludeFromSubTypes"
            label={t('pages.hosts.fields.excludeFromSubTypes')}
          >
            <FormSelect
              mode="multiple"
              tagRender={selectTagRender}
              allowClear
              options={['raw', 'json', 'clash'].map((v) => ({
                value: v,
                label: v,
              }))}
            />
          </FormField>
        </>
      ),
    },
    {
      key: 'adv-mux',
      forceRender: true,
      label: catTabLabel(
        <PartitionOutlined aria-hidden />,
        t('pages.hosts.fields.muxParams'),
        isMobile,
      ),
      children: (
        <Form.Item noStyle>
          <Controller
            control={methods.control}
            name="muxParams"
            render={({ field }) => (
              <HostMuxForm value={field.value} onChange={field.onChange} />
            )}
          />
        </Form.Item>
      ),
    },
    {
      key: 'adv-sockopt',
      forceRender: true,
      label: catTabLabel(
        <DeploymentUnitOutlined aria-hidden />,
        t('pages.hosts.fields.sockoptParams'),
        isMobile,
      ),
      children: (
        <Form.Item noStyle>
          <Controller
            control={methods.control}
            name="sockoptParams"
            render={({ field }) => (
              <HostSockoptForm value={field.value} onChange={field.onChange} />
            )}
          />
        </Form.Item>
      ),
    },
    {
      key: 'adv-finalmask',
      forceRender: true,
      label: catTabLabel(
        <RocketOutlined aria-hidden />,
        t('pages.hosts.fields.finalMask'),
        isMobile,
      ),
      children: (
        <Form.Item noStyle>
          <Controller
            control={methods.control}
            name="finalMask"
            render={({ field }) => (
              <HostFinalMaskForm value={field.value} onChange={field.onChange} />
            )}
          />
        </Form.Item>
      ),
    },
  ];

  const sections = [
    {
      key: 'basic',
      forceRender: true,
      label: catTabLabel(
        <ProfileOutlined aria-hidden />,
        t('pages.hosts.sections.basic'),
        isMobile,
      ),
      children: (
        <>
          {addressFields.remark}
          {addressFields.serverDescription}
          {addressFields.inboundIds}
          {addressFields.hosts}
          {addressFields.randomCount}
          {addressFields.port}
          {addressFields.tags}
          {addressFields.nodeGuids}
          {addressFields.enable}
        </>
      ),
    },
    {
      key: 'security',
      forceRender: true,
      label: catTabLabel(
        <SafetyCertificateOutlined aria-hidden />,
        t('pages.hosts.sections.security'),
        isMobile,
      ),
      children: (
        <>
          <FormField name="security" label={t('pages.hosts.fields.security')}>
            <FormSelect
              options={['same', 'tls', 'none', 'reality'].map((v) => ({
                value: v,
                label: v,
              }))}
            />
          </FormField>
          {showTls && (
            <>
              <FormField
                name="snis"
                label={t('pages.hosts.fields.sni')}
                rules={{ validate: rhfZodValidate(BulkAddHostSchema.shape.snis) }}
              >
                <FormSelect
                  mode="tags"
                  tagRender={selectTagRender}
                  options={sniOptions}
                  tokenSeparators={[',', ';', ' ']}
                  placeholder="sni.example.com, sni2.example.com"
                />
              </FormField>
              {hasMultipleSnis && (
                <FormField
                  name="sniSharedRandom"
                  label={t('pages.hosts.fields.sniSharedRandom')}
                  valueProp="checked"
                >
                  <Switch />
                </FormField>
              )}
              <FormField
                name="overrideSniFromAddress"
                label={t('pages.hosts.fields.overrideSniFromAddress')}
                valueProp="checked"
              >
                <Switch />
              </FormField>
              <FormField
                name="keepSniBlank"
                label={t('pages.hosts.fields.keepSniBlank')}
                valueProp="checked"
              >
                <Switch />
              </FormField>
              <FormField name="fingerprint" label={t('pages.hosts.fields.fingerprint')}>
                <FormSelect allowClear options={fpOptions} />
              </FormField>
            </>
          )}
          {showTlsExtras && (
            <>
              <FormField name="alpn" label={t('pages.hosts.fields.alpn')}>
                <FormSelect
                  mode="multiple"
                  tagRender={selectTagRender}
                  allowClear
                  options={alpnOptions}
                />
              </FormField>
              <FormField name="cipherSuites" label={t('pages.inbounds.form.cipherSuites')}>
                <CipherSuitesSelect
                  disabled={!isCipherSuitesEnabled}
                  placeholder={t('pages.inbounds.form.autoOption')}
                />
              </FormField>
              <FormField name="pinnedPeerCertSha256" label={t('pages.hosts.fields.pins')}>
                <FormSelect
                  mode="tags"
                  tagRender={selectTagRender}
                  allowClear
                  tokenSeparators={[',']}
                />
              </FormField>
              <FormField
                name="verifyPeerCertByName"
                label={t('pages.hosts.fields.verifyPeerCertByName')}
                tooltip={t('pages.inbounds.form.verifyPeerCertByNameTip')}
              >
                <Input placeholder="example.com" />
              </FormField>
              <FormField
                name="allowInsecure"
                label={t('pages.hosts.fields.allowInsecure')}
                tooltip={t('pages.hosts.hints.allowInsecure')}
                valueProp="checked"
              >
                <Switch />
              </FormField>
              <FormField
                name="echConfigList"
                label={t('pages.inbounds.form.echConfigList')}
                extra={
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t('pages.inbounds.form.echConfigListHint')}
                  </Typography.Text>
                }
              >
                <Input.TextArea
                  rows={2}
                  placeholder={t('pages.inbounds.form.echDynamicPlaceholder')}
                />
              </FormField>
              <Form.Item label=" " style={{ marginBottom: 8 }}>
                <DynamicEchHelper
                  value={hostEchConfig}
                  sni={hostSni}
                  onApply={(next) => methods.setValue('echConfigList', next, { shouldDirty: true })}
                />
              </Form.Item>
              <Alert
                type="info"
                showIcon
                data-testid="ech-cdn-warning"
                title={t('pages.inbounds.form.echCdnWarningTitle')}
                description={t('pages.inbounds.form.echCdnWarningBody')}
              />
            </>
          )}
        </>
      ),
    },
    {
      key: 'advanced',
      forceRender: true,
      label: catTabLabel(
        <ControlOutlined aria-hidden />,
        t('pages.hosts.sections.advanced'),
        isMobile,
      ),
      children: isMobile ? (
        <div className="vela-host-address-suboptions">
          {advancedItems.map(({ key, label, children }) => (
            <details key={key} name="vela-address-advanced">
              <summary>{label}</summary>
              {children}
            </details>
          ))}
        </div>
      ) : (
        <Tabs size="small" defaultActiveKey="adv-general" items={advancedItems} />
      ),
    },
    {
      key: 'clash',
      forceRender: true,
      label: catTabLabel(
        <NodeIndexOutlined aria-hidden />,
        t('pages.hosts.sections.clash'),
        isMobile,
      ),
      children: (
        <>
          <FormField name="mihomoIpVersion" label={t('pages.hosts.fields.mihomoIpVersion')}>
            <FormSelect
              allowClear
              options={['dual', 'ipv4', 'ipv6', 'ipv4-prefer', 'ipv6-prefer'].map((v) => ({
                value: v,
                label: v,
              }))}
            />
          </FormField>
          <FormField
            name="mihomoX25519"
            label={t('pages.hosts.fields.mihomoX25519')}
            tooltip={t('pages.hosts.hints.mihomoX25519')}
            valueProp="checked"
          >
            <Switch />
          </FormField>
          <FormField
            name="shuffleHost"
            label={t('pages.hosts.fields.shuffleHost')}
            valueProp="checked"
          >
            <Switch />
          </FormField>
        </>
      ),
    },
  ];
  const submitHost = methods.handleSubmit(onFinish, () => {
    requestAnimationFrame(() => {
      const invalid = optionsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!invalid) return;
      for (const group of optionsRef.current?.querySelectorAll('details') ?? []) {
        if (group.contains(invalid)) group.open = true;
      }
      invalid.focus();
    });
  });
  const title = t(mode === 'add' ? 'pages.hosts.addHost' : 'pages.hosts.editHost');
  if (isMobile) {
    return (
      <FormProvider {...methods}>
        {messageContextHolder}
        <MobileEditor
          open={open}
          title={title}
          onClose={() => onOpenChange(false)}
          closeDisabled={loading}
          className="vela-host-address-editor"
          sections={[
            {
              key: 'address',
              label: t('pages.hosts.addressFields'),
              children: (
                <Form layout="vertical" colon={false} disabled={loading}>
                  {addressFields.inboundIds}
                  {addressFields.hosts}
                  {addressFields.randomCount}
                  {addressFields.port}
                  {addressFields.remark}
                  {addressFields.enable}
                  {saveError && <p className="vela-host-address-message" role="status">{t('pages.hosts.saveAddressError')}</p>}
                </Form>
              ),
            },
            {
              key: 'options',
              label: t('pages.hosts.addressOptions'),
              children: (
                <div ref={optionsRef} className="vela-host-address-options">
                  <details name="vela-address-options">
                    <summary>{t('pages.hosts.sections.general')}</summary>
                    <Form layout="vertical" colon={false} disabled={loading}>
                      {addressFields.serverDescription}
                      {addressFields.tags}
                      {addressFields.nodeGuids}
                    </Form>
                  </details>
                  {sections.slice(1).map(({ key, label, children }) => (
                    <details key={key} name="vela-address-options">
                      <summary>{label}</summary>
                      <Form layout="vertical" colon={false} disabled={loading}>{children}</Form>
                    </details>
                  ))}
                </div>
              ),
            },
          ]}
          footer={
            <button type="button" disabled={loading}
              aria-busy={loading || undefined} onClick={submitHost}>
              {t('save')}
            </button>
          }
        />
      </FormProvider>
    );
  }

  return (
    <>
      {messageContextHolder}
      <Modal
        open={open}
        title={t(mode === 'add' ? 'pages.hosts.addHost' : 'pages.hosts.editHost')}
        onOk={methods.handleSubmit(onFinish)}
        onCancel={() => onOpenChange(false)}
        confirmLoading={loading}
        okText={t('save')}
        cancelText={t('cancel')}
        destroyOnHidden
        width={760}
        styles={{ body: { maxHeight: '70vh', overflowY: 'auto', overflowX: 'hidden' } }}
      >
        <FormProvider {...methods}>
          <Form
            colon={false}
            labelCol={{ sm: { span: 8 } }}
            wrapperCol={{ sm: { span: 14 } }}
            labelWrap
          >
            <Tabs defaultActiveKey="basic" items={sections} />
          </Form>
        </FormProvider>
      </Modal>
    </>
  );
}

import { useRef, useState } from 'react';
import { ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { Alert, Button, Card, ConfigProvider, Form, Input, Layout, Skeleton } from 'antd';
import { useTranslation } from 'react-i18next';

import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { nodeCertificatesEndpoint, useNodeCertificates } from '@/api/queries/useNodeCertificates';
import { NativeSelect } from '@/components/form/NativeSelect';
import ManagementMobileDirectory from '@/components/ManagementMobileDirectory';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import FormSelect from '@/components/form/FormSelect';
import PanelLoading from '@/components/feedback/PanelLoading';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTheme } from '@/hooks/useTheme';
import AppSidebar from '@/layouts/AppSidebar';
import { HttpUtil } from '@/utils';

import '@/components/form/MobileEditor.css';
import './CertificatesPage.css';

interface CertificateInput {
  domain: string;
  zoneId: string;
  token: string;
}

interface LoadedInbound {
  id: number;
  name: string;
  state: 'loaded' | 'pending' | 'restart_required' | 'unavailable';
}

const certificateStates = new Set(['pending', 'issuing', 'ready', 'expired']);
const expirationTime = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Shanghai',
});

export default function CertificatesPage() {
  const { t } = useTranslation();
  const { isDark, antdThemeConfig } = useTheme();
  const { nodes } = useNodesQuery();
  const { isMobile } = useMediaQuery();
  const [nodeId, setNodeId] = useState(0);
  const [requestOpen, setRequestOpen] = useState(false);
  const [method, setMethod] = useState<'http-01' | 'dns-01'>('http-01');
  const [detailDomain, setDetailDomain] = useState<string>();
  const [renewing, setRenewing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [loaded, setLoaded] = useState<LoadedInbound[]>();
  const [checkError, setCheckError] = useState('');
  const [renewalMessage, setRenewalMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [form] = Form.useForm<CertificateInput>();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const certificates = useNodeCertificates(nodeId);
  const secure = window.isSecureContext;
  const selected = certificates.data?.find((certificate) => certificate.domain === detailDomain);
  const options = [
    { value: 0, label: t('pages.certificates.local') },
    ...nodes
      .filter((node) => node.enable && node.scheme === 'https' && node.tlsVerifyMode !== 'skip')
      .map((node) => ({ value: node.id, label: node.name || node.address || String(node.id) })),
  ];

  async function request(values: CertificateInput) {
    if (!secure || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const args = method === 'http-01' ? { domain: values.domain, method } : { ...values, method };
      const result = await HttpUtil.post(nodeCertificatesEndpoint(nodeId), args, {
        silent: true,
        headers: { 'Content-Type': 'application/json' },
      });
      if (!result?.success) {
        setFeedback({ error: true, text: result?.msg || t('pages.certificates.requestFailed') });
        return;
      }
      setFeedback({ error: false, text: t('pages.certificates.submitted') });
      await certificates.refetch();
    } catch {
      setFeedback({ error: true, text: t('pages.certificates.requestFailed') });
    } finally {
      form.resetFields(['token']);
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  function changeNode(id: number) {
    setNodeId(id);
    setFeedback(null);
    setRenewalMessage(null);
    setDetailDomain(undefined);
    form.resetFields();
  }

  async function renew(domain: string) {
    if (!secure || inFlight.current) return;
    inFlight.current = true;
    setRenewing(true);
    setRenewalMessage(null);
    setLoaded(undefined);
    setCheckError('');
    try {
      const result = await HttpUtil.post<{ state: string }>(nodeCertificatesEndpoint(nodeId),
        { action: 'renew', domain }, { silent: true, headers: { 'Content-Type': 'application/json' } });
      if (!result?.success) throw new Error(result?.msg || t('velaCertificates.actionFailed'));
      setRenewalMessage({ error: false, text: t(result.obj?.state === 'not_due'
        ? 'velaCertificates.notDue' : 'velaCertificates.renewQueued') });
      await certificates.refetch();
    } catch (error) {
      setRenewalMessage({ error: true, text: error instanceof Error ? error.message : t('velaCertificates.actionFailed') });
    } finally {
      inFlight.current = false;
      setRenewing(false);
    }
  }

  async function verify(domain: string) {
    if (!secure || nodeId || inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    setLoaded(undefined);
    setCheckError('');
    try {
      const response = await HttpUtil.post<LoadedInbound[]>(nodeCertificatesEndpoint(nodeId),
        { action: 'verify', domain }, { silent: true, headers: { 'Content-Type': 'application/json' } });
      if (!response?.success || !Array.isArray(response.obj)) {
        throw new Error(response?.msg || t('velaCertificates.verifyFailed'));
      }
      setLoaded(response.obj);
    } catch (error) {
      setCheckError(error instanceof Error ? error.message : t('velaCertificates.verifyFailed'));
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }

  const methodOptions = [
    { value: 'http-01' as const, label: t('velaCertificates.http') },
    { value: 'dns-01' as const, label: t('velaCertificates.dns') },
  ];
  const formFields = <>
    <Form.Item label={t('velaCertificates.method')}>
      <FormSelect value={method} options={methodOptions} aria-label={t('velaCertificates.method')}
        disabled={submitting} onChange={(value) => {
          form.resetFields(['token', 'zoneId']);
          setFeedback(null);
          setMethod(value);
        }} />
    </Form.Item>
    <Form.Item name="domain" label={t('velaCertificates.domain')} rules={[{ required: true }]}>
      <Input autoCapitalize="none" autoCorrect="off" placeholder="node.example.com" />
    </Form.Item>
    {method === 'dns-01' && <>
      <Form.Item name="zoneId" label={t('pages.certificates.zoneId')} rules={[{ required: true }]}>
        <Input autoCapitalize="none" autoCorrect="off" />
      </Form.Item>
      <Form.Item name="token" label="Cloudflare DNS API Token" rules={[{ required: true }]}>
        <Input.Password autoComplete="new-password" />
      </Form.Item>
    </>}
  </>;

  if (isMobile) {
    return (
      <ConfigProvider theme={antdThemeConfig}>
        <Layout className="certificate-page">
          <main className="content-area">
            <ManagementMobileDirectory title={t('menu.certificates')} add={t('pages.certificates.request')}
              onAdd={() => { setFeedback(null); setMethod('http-01'); setRequestOpen(true); }} open={requestOpen || Boolean(selected)}>
              {options.length > 1 && <ClientMobileGroup>
                <div className="vela-management-field">
                  <span>{t('velaCertificates.server')}</span>
                  <FormSelect value={nodeId} options={options} onChange={changeNode}
                    aria-label={t('velaCertificates.server')} />
                </div>
              </ClientMobileGroup>}
              <ClientMobileGroup title={t('appearance.managedCertificates')}>
                {certificates.isLoading ? <PanelLoading /> : certificates.error ? (
                  <>
                    <p className="vela-management-note" role="alert">{certificates.error.message}</p>
                    <ClientMobileEntry icon={<ReloadOutlined />} next={false} onClick={() => void certificates.refetch()}>{t('refresh')}</ClientMobileEntry>
                  </>
                ) : certificates.data?.length ? certificates.data.map(({ domain, state, expiresAt }) => (
                  <ClientMobileEntry key={domain} icon={<SafetyCertificateOutlined />}
                    detail={expiresAt
                      ? `${t('pages.certificates.expires')} ${expirationTime.format(new Date(expiresAt))}`
                      : certificateStates.has(state) ? t(`pages.certificates.${state}`) : state}
                    onClick={() => {
                      setDetailDomain(domain);
                      setRenewalMessage(null);
                      setLoaded(undefined);
                      setCheckError('');
                    }}>
                    {domain}
                  </ClientMobileEntry>
                )) : <p className="vela-management-note">{t('pages.certificates.empty')}</p>}
              </ClientMobileGroup>
            </ManagementMobileDirectory>
          </main>
          {selected && (
            <MobilePanelSurface mode="screen" title={t('velaCertificates.detail')} className="vela-management-task"
              bottomBack closeDisabled={renewing || checking} onClose={() => setDetailDomain(undefined)}
              footer={selected.method && <button type="button"
                disabled={!secure || renewing || checking || selected.state === 'issuing'} aria-busy={renewing || undefined}
                onClick={() => void renew(selected.domain)}>{t('velaCertificates.renew')}</button>}>
              <div className="vela-client-mobile-stack">
                <ClientMobileGroup>
                  <ClientMobileValue label={t('velaCertificates.domain')}>{selected.domain}</ClientMobileValue>
                  <ClientMobileValue label={t('velaCertificates.status')}>
                    {certificateStates.has(selected.state) ? t(`pages.certificates.${selected.state}`) : selected.state}
                  </ClientMobileValue>
                  {selected.issuer && <ClientMobileValue label={t('velaCertificates.issuer')}>{selected.issuer}</ClientMobileValue>}
                  {selected.expiresAt && <ClientMobileValue label={t('pages.certificates.expires')}>
                    {expirationTime.format(new Date(selected.expiresAt))}
                  </ClientMobileValue>}
                  {selected.updatedAt && <ClientMobileValue label={t('velaCertificates.updated')}>
                    {expirationTime.format(new Date(selected.updatedAt))}
                  </ClientMobileValue>}
                  {selected.method && <ClientMobileValue label={t('velaCertificates.method')}>
                    {t(selected.method === 'http-01' ? 'velaCertificates.http' : 'velaCertificates.dns')}
                  </ClientMobileValue>}
                  <ClientMobileValue label={t('velaCertificates.automatic')}>
                    {t(selected.method ? 'velaCertificates.automaticOn' : 'velaCertificates.automaticUnknown')}
                  </ClientMobileValue>
                </ClientMobileGroup>
                {renewalMessage && <p className="vela-management-note"
                  role={renewalMessage.error ? 'alert' : 'status'}>{renewalMessage.text}</p>}
                {selected.path && nodeId === 0 && <ClientMobileGroup>
                  <ClientMobileEntry next={false} icon={<SafetyCertificateOutlined />} disabled={!secure || renewing || checking}
                    onClick={() => void verify(selected.domain)}>
                    {t(checking ? 'velaCertificates.verifying' : 'velaCertificates.verify')}
                  </ClientMobileEntry>
                  {loaded?.map((inbound) => <ClientMobileValue key={inbound.id} label={inbound.name || `#${inbound.id}`}>
                    {t(`velaCertificates.loadedState.${inbound.state}`)}
                  </ClientMobileValue>)}
                  {loaded?.length === 0 && <p className="vela-management-note" role="status">{t('velaCertificates.noInbound')}</p>}
                  {checkError && <p className="vela-management-note" role="alert">{checkError}</p>}
                </ClientMobileGroup>}
                {selected.path && <p className="vela-management-note">{t('velaCertificates.xrayReload')}</p>}
              </div>
            </MobilePanelSurface>
          )}
          {requestOpen && (
            <MobilePanelSurface mode="screen" title={t('pages.certificates.request')} className="vela-management-task" bottomBack
              onClose={() => { setRequestOpen(false); form.resetFields(); }} closeDisabled={submitting}
              footer={<button type="button" disabled={!secure || submitting} aria-busy={submitting || undefined}
                onClick={() => form.submit()}>{t('pages.certificates.request')}</button>}>
              <div className="vela-client-mobile-stack">
                <p className="vela-management-note">{t(method === 'http-01' ? 'velaCertificates.httpHelp' : 'pages.certificates.help')}</p>
                {!secure && <p className="vela-management-note" role="alert">{t('pages.certificates.secure')}</p>}
                <section className="vela-mobile-editor-card">
                  <Form form={form} layout="vertical" onFinish={request} disabled={!secure || submitting}>
                    {formFields}
                  </Form>
                </section>
                {feedback && <p className="vela-management-note" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
              </div>
            </MobilePanelSurface>
          )}
        </Layout>
      </ConfigProvider>
    );
  }

  return (
    <ConfigProvider theme={antdThemeConfig}>
      <Layout className={isDark ? 'certificate-page is-dark' : 'certificate-page'}>
        <AppSidebar />
        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            <div className="certificate-cards">
              <Card
                title={t('appearance.managedCertificates', {
                  defaultValue: 'Managed certificates',
                })}
              >
                <div className="certificate-node-row">
                  <label htmlFor="certificate-node">{t('velaCertificates.server')}</label>
                  <NativeSelect
                    id="certificate-node"
                    options={options}
                    value={nodeId}
                    disabled={submitting}
                    onChange={changeNode}
                  />
                </div>
                {certificates.isLoading && <Skeleton title={false} paragraph={{ rows: 2 }} />}
                {certificates.error && (
                  <Alert
                    type="error"
                    title={certificates.error.message}
                    action={
                      <Button onClick={() => void certificates.refetch()}>{t('refresh')}</Button>
                    }
                  />
                )}
                {!certificates.isLoading && !certificates.isError && !certificates.data?.length && (
                  <p className="certificate-help">{t('pages.certificates.empty')}</p>
                )}
                <ul className="certificate-list">
                  {certificates.data?.map(({ domain, state, expiresAt, method: validation }) => (
                    <li key={domain}>
                      <strong>{domain}</strong>
                      <span>
                        {certificateStates.has(state) ? t(`pages.certificates.${state}`) : state}
                        {expiresAt &&
                          ` · ${t('pages.certificates.expires')} ${expirationTime.format(new Date(expiresAt)).replaceAll('-', '.')}`}
                      </span>
                      {validation && <Button disabled={!secure || renewing || state === 'issuing'}
                        onClick={() => void renew(domain)}>{t('velaCertificates.renew')}</Button>}
                    </li>
                  ))}
                </ul>
                {renewalMessage && <Alert type={renewalMessage.error ? 'error' : 'success'} title={renewalMessage.text} />}
              </Card>
              <Card title={t('pages.certificates.request')}>
                <p className="certificate-help">{t(method === 'http-01' ? 'velaCertificates.httpHelp' : 'pages.certificates.help')}</p>
                {!secure && <Alert type="warning" title={t('pages.certificates.secure')} />}
                <Form
                  form={form}
                  layout="vertical"
                  onFinish={request}
                  disabled={!secure || submitting}
                >
                  {formFields}
                  <Button type="primary" htmlType="submit" loading={submitting}>
                    {t('pages.certificates.request')}
                  </Button>
                </Form>
                {feedback && (
                  <Alert type={feedback.error ? 'error' : 'success'} title={feedback.text} />
                )}
              </Card>
            </div>
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}

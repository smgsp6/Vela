import { useId, useRef, useState } from 'react';
import { CheckOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, ConfigProvider, Form, Input, Layout, Skeleton } from 'antd';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { nodeCertificatesEndpoint, useCertificateInventories } from '@/api/queries/useNodeCertificates';
import { NativeSelect } from '@/components/form/NativeSelect';
import ServerScopeHeading from '@/components/ServerScopeHeading';
import { readServerId, serverPath } from '@/routes/serverScope';
import ManagementMobileDirectory from '@/components/ManagementMobileDirectory';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import FormSelect from '@/components/form/FormSelect';
import PanelLoading from '@/components/feedback/PanelLoading';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTheme } from '@/hooks/useTheme';
import AppSidebar from '@/layouts/AppSidebar';
import { HttpUtil } from '@/utils';
import { readLocalServerName } from '@/pages/servers/ServerFlag';

import '@/components/form/MobileEditor.css';
import './CertificatesPage.css';

interface CertificateInput {
  domain: string;
  zoneId: string;
  token: string;
}

type CertificateMethod = 'http-01' | 'dns-01' | 'public-ip';
const allServers = -1;

function defaultMethod(nodeId: number): CertificateMethod {
  return nodeId === 0 ? 'http-01' : 'dns-01';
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
  const [params] = useSearchParams();
  const scope = readServerId(params.get('server'));
  return <CertificateInventory key={scope ?? 'all'} scope={scope} />;
}

function CertificateInventory({ scope }: { scope?: number }) {
  const { t } = useTranslation();
  const { isDark, antdThemeConfig } = useTheme();
  const { nodes, fetched: nodesFetched } = useNodesQuery();
  const scopedNode = nodes.find((node) => node.id > 0 && node.id === scope && !node.transitive);
  const { isMobile } = useMediaQuery();
  const client = useQueryClient();
  const [selectedNodeId, setNodeId] = useState(allServers);
  const showAll = scope === undefined && selectedNodeId === allServers;
  const nodeId = scope ?? (showAll ? 0 : selectedNodeId);
  const eligibleNodes = nodes.filter((node) => node.id > 0 && node.enable && !node.transitive &&
    node.scheme === 'https' && node.tlsVerifyMode !== 'skip');
  const allowed = nodeId === 0 || eligibleNodes.some(({ id }) => id === nodeId);
  const [requestOpen, setRequestOpen] = useState(false);
  const [method, setMethod] = useState(() => defaultMethod(nodeId));
  const methodId = useId();
  const [detail, setDetail] = useState<{ domain: string; nodeId: number; source?: string }>();
  const [renewing, setRenewing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [loaded, setLoaded] = useState<LoadedInbound[]>();
  const [checkError, setCheckError] = useState('');
  const [renewalMessage, setRenewalMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [form] = Form.useForm<CertificateInput>();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const secure = window.isSecureContext;
  const servers = [
    { value: 0, label: readLocalServerName() || t('velaServers.primaryServerName') },
    ...eligibleNodes.map((node) => ({ value: node.id, label: node.name || node.address || String(node.id) })),
  ];
  const options = [{ value: allServers, label: t('velaCertificates.allServers') }, ...servers];
  const visibleServers = showAll ? servers : servers.filter(({ value }) => value === nodeId);
  const queries = useCertificateInventories(allowed ? visibleServers.map(({ value }) => value) : []);
  const inventory = queries.flatMap((query, index) => (query.data ?? []).map((entry) => ({
    ...entry, nodeId: visibleServers[index].value, serverName: visibleServers[index].label,
  })));
  const failed = queries.flatMap((query, index) =>
    query.error ? [{ name: visibleServers[index].label, message: query.error.message, retry: query.refetch }] : []);
  const loading = queries.some((query) => query.isLoading);
  const refresh = (target: number) => client.invalidateQueries({ queryKey: ['server', 'nodeCertificates', target] });
  const selected = detail && inventory.find((certificate) => certificate.domain === detail.domain && certificate.nodeId === detail.nodeId && certificate.source === detail.source);
  const methodHelp = t(method === 'public-ip' ? 'velaCertificates.ipHelp' :
    method === 'http-01' ? 'velaCertificates.httpHelp' : 'pages.certificates.help');

  async function request(values: CertificateInput) {
    if (!secure || !allowed || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const args = method === 'dns-01' ? { ...values, method } : { domain: values.domain, method: 'http-01' };
      const result = await HttpUtil.post(nodeCertificatesEndpoint(nodeId), args, {
        silent: true,
        headers: { 'Content-Type': 'application/json' },
      });
      if (!result?.success) {
        setFeedback({ error: true, text: result?.msg || t('pages.certificates.requestFailed') });
        return;
      }
      setFeedback({ error: false, text: t('pages.certificates.submitted') });
      await refresh(nodeId);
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
    setMethod(defaultMethod(id === allServers ? 0 : id));
    setFeedback(null);
    setRenewalMessage(null);
    setDetail(undefined);
    form.resetFields();
  }

  function changeMethod(value: CertificateMethod) {
    form.resetFields(['token', 'zoneId']);
    setFeedback(null);
    setMethod(value);
  }

  function openRequest() {
    setFeedback(null);
    setMethod(defaultMethod(nodeId));
    setRequestOpen(true);
  }

  async function renew(domain: string, target: number) {
    if (!secure || !allowed || inFlight.current) return;
    inFlight.current = true;
    setRenewing(true);
    setRenewalMessage(null);
    setLoaded(undefined);
    setCheckError('');
    try {
      const result = await HttpUtil.post<{ state: string }>(nodeCertificatesEndpoint(target),
        { action: 'renew', domain }, { silent: true, headers: { 'Content-Type': 'application/json' } });
      if (!result?.success) throw new Error(result?.msg || t('velaCertificates.actionFailed'));
      setRenewalMessage({ error: false, text: t(result.obj?.state === 'not_due'
        ? 'velaCertificates.notDue' : 'velaCertificates.renewQueued') });
      await refresh(target);
    } catch (error) {
      setRenewalMessage({ error: true, text: error instanceof Error ? error.message : t('velaCertificates.actionFailed') });
    } finally {
      inFlight.current = false;
      setRenewing(false);
    }
  }

  async function verify(domain: string, target: number, source?: string) {
    if (!secure || !allowed || inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    setLoaded(undefined);
    setCheckError('');
    try {
      const response = await HttpUtil.post<LoadedInbound[]>(nodeCertificatesEndpoint(target),
        { action: 'verify', domain, source }, { silent: true, headers: { 'Content-Type': 'application/json' } });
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
    { value: 'public-ip' as const, label: t('velaCertificates.ip') },
  ];
  const formFields = <>
    {isMobile ? (
      <div className="vela-certificate-method" role="radiogroup" aria-labelledby={methodId}>
        <span id={methodId}>{t('velaCertificates.method')}</span>
        <div className="vela-certificate-method-options">
          {methodOptions.map(({ value, label }) => (
            <label key={value}>
              <input type="radio" name={methodId} checked={method === value} disabled={!secure || submitting}
                onChange={() => changeMethod(value)} />
              <span>{label}</span>
              {method === value && <CheckOutlined aria-hidden />}
            </label>
          ))}
        </div>
      </div>
    ) : <Form.Item label={t('velaCertificates.method')}>
      <FormSelect value={method} options={methodOptions} aria-label={t('velaCertificates.method')}
        disabled={!secure || submitting} onChange={changeMethod} />
    </Form.Item>}
    <Form.Item name="domain" label={t(method === 'public-ip' ? 'velaCertificates.publicAddress' : 'velaCertificates.domain')}
      rules={[{ required: true }, { validator: async (_, value: string | undefined) => {
        if (!value || method !== 'public-ip') return;
        if (!/^([0-9]{1,3}\.){3}[0-9]{1,3}$|^[a-f0-9]*:[a-f0-9:]+$/i.test(value.trim())) {
          throw new Error(t('velaCertificates.ipRequired'));
        }
      } }]}>
      <Input autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done"
        placeholder={method === 'public-ip' ? '203.0.113.15' : 'node.example.com'} />
    </Form.Item>
    {method === 'dns-01' && <>
      <Form.Item name="zoneId" label={t('pages.certificates.zoneId')} rules={[{ required: true }]}>
        <Input autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
      </Form.Item>
      <Form.Item name="token" label="Cloudflare DNS API Token" rules={[{ required: true }]}>
        <Input.Password autoComplete="new-password" enterKeyHint="done" />
      </Form.Item>
    </>}
  </>;

  if (isMobile) {
    return (
      <ConfigProvider theme={antdThemeConfig}>
        <Layout className="certificate-page">
          <main className="content-area">
            <ManagementMobileDirectory title={t('menu.certificates')} add={t('pages.certificates.request')}
              backTo={scope === undefined ? undefined : serverPath(scope)}
              addDisabled={!allowed}
              onAdd={openRequest} open={requestOpen || Boolean(selected)}>
              {scope !== undefined && <ClientMobileGroup>
                <ClientMobileValue label={t('velaCertificates.server')}>{scopedNode?.name || (scope === 0 ? t('velaServers.local') : `#${scope}`)}</ClientMobileValue>
              </ClientMobileGroup>}
              {!allowed && nodesFetched && <p className="vela-management-note" role="status">{t('velaCertificates.serverUnavailable')}</p>}
              {scope === undefined && (options.length > 1 || !allowed) && <ClientMobileGroup>
                <div className="vela-management-field">
                  <span>{t('velaCertificates.server')}</span>
                  <FormSelect value={allowed ? selectedNodeId : undefined} options={options} onChange={changeNode}
                    aria-label={t('velaCertificates.server')} />
                </div>
              </ClientMobileGroup>}
              {allowed && <ClientMobileGroup title={t('appearance.managedCertificates')}>
                {loading && <PanelLoading />}
                {failed.map(({ name, message, retry }) => <div key={name}>
                  <p className="vela-management-note" role="alert">{name} · {message}</p>
                  <ClientMobileEntry icon={<ReloadOutlined />} next={false} onClick={() => void retry()}>{t('refresh')}</ClientMobileEntry>
                </div>)}
                {inventory.map(({ domain, nodeId: target, serverName, state, expiresAt, ip, source }) => (
                  <ClientMobileEntry key={`${target}:${source ?? 'managed'}:${domain}`} icon={<SafetyCertificateOutlined />}
                    detail={[
                      showAll ? serverName : '',
                      ip ? t(source === 'panel-ip' ? 'velaCertificates.loginIP' : 'velaCertificates.ip') : '',
                      expiresAt ? `${t('pages.certificates.expires')} ${expirationTime.format(new Date(expiresAt))}`
                        : certificateStates.has(state) ? t(`pages.certificates.${state}`) : state,
                    ].filter(Boolean).join(' · ')}
                    onClick={() => {
                      setDetail({ domain, nodeId: target, source });
                      setRenewalMessage(null);
                      setLoaded(undefined);
                      setCheckError('');
                    }}>
                    {domain}
                  </ClientMobileEntry>
                ))}
                {!loading && !failed.length && !inventory.length && <ClientMobileValue label={t('velaCertificates.empty')} />}
              </ClientMobileGroup>}
            </ManagementMobileDirectory>
          </main>
          {selected && (
            <MobilePanelSurface mode="screen" title={t('velaCertificates.detail')} className="vela-management-task"
              bottomBack closeDisabled={renewing || checking} onClose={() => setDetail(undefined)}
              footer={selected.method && <button type="button"
                disabled={!secure || renewing || checking || selected.state === 'issuing'} aria-busy={renewing || undefined}
                onClick={() => void renew(selected.domain, selected.nodeId)}>{t('velaCertificates.renew')}</button>}>
              <div className="vela-client-mobile-stack">
                <ClientMobileGroup>
                  <ClientMobileValue label={t(selected.ip ? 'velaCertificates.publicAddress' : 'velaCertificates.domain')}>{selected.domain}</ClientMobileValue>
                  <ClientMobileValue label={t('velaCertificates.server')}>{selected.serverName}</ClientMobileValue>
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
                    {t(selected.source === 'panel-ip' ? 'velaCertificates.loginIPRenewal' :
                      selected.method ? 'velaCertificates.automaticOn' : 'velaCertificates.automaticUnknown')}
                  </ClientMobileValue>
                </ClientMobileGroup>
                {renewalMessage && <p className="vela-management-note"
                  role={renewalMessage.error ? 'alert' : 'status'}>{renewalMessage.text}</p>}
                <ClientMobileGroup title={t('velaCertificates.linkedInbounds')}>
                  {(loaded ?? selected.inbounds ?? []).map((inbound) => <ClientMobileValue key={inbound.id}
                    label={inbound.name || `#${inbound.id}`}>
                    {'state' in inbound ? t(`velaCertificates.loadedState.${inbound.state}`) : t(inbound.enabled ? 'enabled' : 'disabled')}
                  </ClientMobileValue>)}
                  {!(loaded ?? selected.inbounds)?.length && <p className="vela-management-note" role="status">{t('velaCertificates.noInbound')}</p>}
                  {selected.path && (
                  <ClientMobileEntry next={false} icon={<SafetyCertificateOutlined />} disabled={!secure || renewing || checking}
                    onClick={() => void verify(selected.domain, selected.nodeId, selected.source)}>
                    {t(checking ? 'velaCertificates.verifying' : 'velaCertificates.verify')}
                  </ClientMobileEntry>
                  )}
                  {checkError && <p className="vela-management-note" role="alert">{checkError}</p>}
                </ClientMobileGroup>
                {selected.path && <p className="vela-management-note">{t('velaCertificates.xrayReload')}</p>}
              </div>
            </MobilePanelSurface>
          )}
          {requestOpen && (
            <MobilePanelSurface mode="screen" title={t('pages.certificates.request')}
              className="vela-management-task vela-mobile-editor vela-certificate-request vela-keyboard-stable-editor" bottomBack
              onClose={() => { setRequestOpen(false); form.resetFields(); }} closeDisabled={submitting}
              footer={<button type="button" disabled={!secure || !allowed || submitting} aria-busy={submitting || undefined}
                onClick={() => form.submit()}>{t('pages.certificates.request')}</button>}>
              <div className="vela-client-mobile-stack">
                {!secure && <p className="vela-management-note" role="alert">{t('pages.certificates.secure')}</p>}
                <ClientMobileGroup>
                  <ClientMobileValue label={t('velaCertificates.server')}>{servers.find(({ value }) => value === nodeId)?.label}</ClientMobileValue>
                </ClientMobileGroup>
                <section className="vela-mobile-editor-card">
                  <Form form={form} layout="vertical" requiredMark={false} onFinish={request} disabled={!secure || submitting}>
                    {formFields}
                  </Form>
                </section>
                <p className="vela-management-note">{methodHelp}</p>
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
            {scope !== undefined && <ServerScopeHeading id={scope} name={scopedNode?.name} />}
            {!allowed && nodesFetched && <p role="status">{t('velaCertificates.serverUnavailable')}</p>}
            {(allowed || scope === undefined) && <div className="certificate-cards">
              <Card
                title={t('appearance.managedCertificates', {
                  defaultValue: 'Managed certificates',
                })}
              >
                {scope === undefined && <div className="certificate-node-row">
                  <label htmlFor="certificate-node">{t('velaCertificates.server')}</label>
                  <NativeSelect
                    id="certificate-node"
                    options={options}
                    value={allowed ? selectedNodeId : undefined}
                    disabled={submitting || renewing}
                    onChange={changeNode}
                  />
                </div>}
                {allowed && loading && <Skeleton title={false} paragraph={{ rows: 2 }} />}
                {failed.map(({ name, message, retry }) => (
                  <Alert
                    key={name}
                    type="error"
                    title={`${name} · ${message}`}
                    action={
                      <Button onClick={() => void retry()}>{t('refresh')}</Button>
                    }
                  />
                ))}
                {allowed && !loading && !failed.length && !inventory.length && (
                  <p className="certificate-help">{t('pages.certificates.empty')}</p>
                )}
                <ul className="certificate-list">
                  {inventory.map(({ domain, state, expiresAt, method: validation, nodeId: target, serverName, ip, inbounds, source }) => (
                    <li key={`${target}:${source ?? 'managed'}:${domain}`}>
                      <strong>{domain}</strong>
                      <span>
                        {showAll && `${serverName} · `}
                        {ip && `${t(source === 'panel-ip' ? 'velaCertificates.loginIP' : 'velaCertificates.ip')} · `}
                        {certificateStates.has(state) ? t(`pages.certificates.${state}`) : state}
                        {expiresAt &&
                          ` · ${t('pages.certificates.expires')} ${expirationTime.format(new Date(expiresAt)).replaceAll('-', '.')}`}
                      </span>
                      {inbounds?.length ? <span>{t('velaCertificates.linkedInbounds')} · {inbounds.map(({ id, name }) => name || `#${id}`).join('、')}</span> : null}
                      {validation && <Button disabled={!secure || renewing || state === 'issuing'}
                        onClick={() => void renew(domain, target)}>{t('velaCertificates.renew')}</Button>}
                    </li>
                  ))}
                </ul>
                {allowed && renewalMessage && <Alert type={renewalMessage.error ? 'error' : 'success'} title={renewalMessage.text} />}
              </Card>
              {allowed && <Card title={t('pages.certificates.request')}>
                <p className="certificate-help">{methodHelp}</p>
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
              </Card>}
            </div>}
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}

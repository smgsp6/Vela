import { useState } from 'react';
import { Alert, Button, Card, ConfigProvider, Form, Input, Layout, Skeleton } from 'antd';
import { useTranslation } from 'react-i18next';

import { useNodesQuery } from '@/api/queries/useNodesQuery';
import { nodeCertificatesEndpoint, useNodeCertificates } from '@/api/queries/useNodeCertificates';
import { NativeSelect } from '@/components/form/NativeSelect';
import MorePageHeading from '@/components/MorePageHeading';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTheme } from '@/hooks/useTheme';
import AppSidebar from '@/layouts/AppSidebar';
import { HttpUtil } from '@/utils';

import './CertificatesPage.css';

interface CertificateInput {
  domain: string;
  zoneId: string;
  token: string;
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
  const [form] = Form.useForm<CertificateInput>();
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const certificates = useNodeCertificates(nodeId);
  const secure = window.isSecureContext;
  const options = [
    { value: 0, label: t('pages.certificates.local') },
    ...nodes
      .filter((node) => node.enable && node.scheme === 'https' && node.tlsVerifyMode !== 'skip')
      .map((node) => ({ value: node.id, label: node.name || node.address || String(node.id) })),
  ];

  async function request(values: CertificateInput) {
    if (!secure) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await HttpUtil.post(nodeCertificatesEndpoint(nodeId), values, {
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
      setSubmitting(false);
    }
  }

  return (
    <ConfigProvider theme={antdThemeConfig}>
      <Layout className={isDark ? 'certificate-page is-dark' : 'certificate-page'}>
        <AppSidebar />
        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            {isMobile && <MorePageHeading title={t('menu.certificates')} />}
            <div className="certificate-cards">
              <Card
                title={t('appearance.managedCertificates', {
                  defaultValue: 'Managed certificates',
                })}
              >
                <div className="certificate-node-row">
                  <label htmlFor="certificate-node">{t('pages.certificates.node')}</label>
                  <NativeSelect
                    id="certificate-node"
                    options={options}
                    value={nodeId}
                    disabled={submitting}
                    onChange={(id) => {
                      setNodeId(id);
                      setFeedback(null);
                      form.resetFields();
                    }}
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
                  {certificates.data?.map(({ domain, state, expiresAt }) => (
                    <li key={domain}>
                      <strong>{domain}</strong>
                      <span>
                        {certificateStates.has(state) ? t(`pages.certificates.${state}`) : state}
                        {expiresAt &&
                          ` · ${t('pages.certificates.expires')} ${expirationTime.format(new Date(expiresAt)).replaceAll('-', '.')}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title={t('pages.certificates.request')}>
                <p className="certificate-help">{t('pages.certificates.help')}</p>
                {!secure && <Alert type="warning" title={t('pages.certificates.secure')} />}
                <Form
                  form={form}
                  layout="vertical"
                  onFinish={request}
                  disabled={!secure || submitting}
                >
                  <Form.Item
                    name="domain"
                    label={t('pages.certificates.domain')}
                    rules={[{ required: true }]}
                  >
                    <Input autoCapitalize="none" autoCorrect="off" placeholder="node.example.com" />
                  </Form.Item>
                  <Form.Item
                    name="zoneId"
                    label={t('pages.certificates.zoneId')}
                    rules={[{ required: true }]}
                  >
                    <Input autoCapitalize="none" autoCorrect="off" />
                  </Form.Item>
                  <Form.Item
                    name="token"
                    label="Cloudflare DNS API Token"
                    rules={[{ required: true }]}
                  >
                    <Input.Password autoComplete="new-password" />
                  </Form.Item>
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

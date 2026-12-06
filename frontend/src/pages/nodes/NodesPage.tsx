import { useNavigate, useSearchParams } from 'react-router';
import ServerScopeHeading from '@/components/ServerScopeHeading';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import { readServerId, serverPath } from '@/routes/serverScope';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import ManagementMobileDirectory from '@/components/ManagementMobileDirectory';
import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  ConfigProvider,
  Input,
  Layout,
  Modal,
  Result,
  Row,
  Spin,
  Statistic,
  Typography,
  message,
} from 'antd';
import { CloudServerOutlined, ThunderboltOutlined } from '@ant-design/icons';

import { useTheme } from '@/hooks/useTheme';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNodesQuery } from '@/api/queries/useNodesQuery';
import type { NodeRecord } from '@/api/queries/useNodesQuery';
import { useNodeMutations } from '@/api/queries/useNodeMutations';
import AppSidebar from '@/layouts/AppSidebar';
import NodeList from './NodeList';
import NodeFormModal from './NodeFormModal';
import { setMessageInstance } from '@/utils/messageBus';
import { HttpUtil } from '@/utils';
import type { PanelUpdateInfo } from '../index/PanelUpdateModal';

// Confirm-dialog body that lets the operator pick the stable or dev channel for
// a node panel update. Reports changes via onChange so the imperative
// modal.confirm onOk can read the latest choice through a ref.
function UpdateChannelChoice({ onChange }: { onChange: (dev: boolean) => void }) {
  const { t } = useTranslation();
  const [dev, setDev] = useState(false);
  return (
    <div>
      <p>{t('pages.nodes.updateConfirmContent')}</p>
      <Checkbox
        checked={dev}
        onChange={(e) => {
          setDev(e.target.checked);
          onChange(e.target.checked);
        }}
      >
        {t('pages.nodes.updateDevChannel')}
      </Checkbox>
      {dev && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 8 }}
          title={t('pages.index.devChannelWarning')}
        />
      )}
    </div>
  );
}

export default function NodesPage() {
  const { t } = useTranslation();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const { isMobile } = useMediaQuery();
  const [modal, modalContextHolder] = Modal.useModal();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { confirm, dialog: mobileConfirmation } = useInboundConfirmation(isMobile, modal, messageApi, true);
  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const { nodes, loading, fetched, fetchError, refetch, totals } = useNodesQuery();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const scope = readServerId(params.get('server'));
  const scopedNode = nodes.find((node) => node.id === scope && !node.transitive);
  const {
    update,
    remove,
    setEnable,
    testConnection,
    fetchFingerprint,
    fetchInbounds,
    probe,
    updatePanels,
    restart,
  } = useNodeMutations();

  const { data: latestVersion = '' } = useQuery({
    queryKey: ['server', 'panelUpdateInfo'],
    queryFn: async () => {
      const msg = await HttpUtil.get<PanelUpdateInfo>('/panel/api/server/getPanelUpdateInfo');
      return msg?.obj?.latestVersion || '';
    },
    staleTime: 5 * 60 * 1000,
    enabled: scope === undefined,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [formNode, setFormNode] = useState<NodeRecord | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [restartingIds, setRestartingIds] = useState<ReadonlySet<number>>(new Set());
  const restartLocks = useRef(new Set<number>());
  const [mtlsOpen, setMtlsOpen] = useState(false);
  const [trustCa, setTrustCa] = useState('');
  const [copyingCa, setCopyingCa] = useState(false);
  const [savingTrustCa, setSavingTrustCa] = useState(false);

  const onCopyNodeCa = useCallback(async () => {
    setCopyingCa(true);
    try {
      const msg = await HttpUtil.post<{ caCert: string }>('/panel/api/nodes/mtls/ca');
      const ca = msg?.obj?.caCert;
      if (msg?.success && ca) {
        await navigator.clipboard.writeText(ca);
        messageApi.success(t('pages.nodes.mtls.caCopied'));
      } else {
        messageApi.error(msg?.msg || t('pages.nodes.mtls.caFailed'));
      }
    } catch {
      messageApi.error(t('pages.nodes.mtls.caFailed'));
    } finally {
      setCopyingCa(false);
    }
  }, [messageApi, t]);

  const onSaveTrustCa = useCallback(async () => {
    setSavingTrustCa(true);
    try {
      const msg = await HttpUtil.post('/panel/api/nodes/mtls/trustCA', { caCert: trustCa });
      if (msg?.success) {
        messageApi.success(t('pages.nodes.mtls.saved'));
        setMtlsOpen(false);
      } else {
        messageApi.error(msg?.msg || t('somethingWentWrong'));
      }
    } catch {
      messageApi.error(t('somethingWentWrong'));
    } finally {
      setSavingTrustCa(false);
    }
  }, [trustCa, messageApi, t]);

  const onEdit = useCallback((node: NodeRecord) => {
    setFormNode({ ...node });
    setFormOpen(true);
  }, []);

  const onDelete = useCallback(
    (node: NodeRecord) => {
      confirm({
        title: t('pages.nodes.deleteConfirmTitle', { name: node.name }),
        content: t('pages.nodes.deleteConfirmContent'),
        okText: t('delete'),
        okType: 'danger',
        cancelText: t('cancel'),
        onOk: async () => {
          const msg = await remove(node.id);
          if (msg?.success) messageApi.success(t('pages.nodes.toasts.deleted'));
        },
      });
    },
    [confirm, t, remove, messageApi],
  );

  const onProbe = useCallback(
    async (node: NodeRecord) => {
      const msg = await probe(node.id);
      if (msg?.success && msg.obj) {
        if (msg.obj.status === 'online') {
          // Even if xray is in error/stop on the node we still reached its panel API.
          messageApi.success(t('pages.nodes.connectionOk', { ms: msg.obj.latencyMs }));
        } else {
          messageApi.error(msg.obj.error || t('pages.nodes.toasts.probeFailed'));
        }
      }
      // Refresh the list so the new xrayState / xrayError (if any) appears immediately in the row.
      refetch();
    },
    [probe, t, messageApi, refetch],
  );

  const onRestart = useCallback(
    (node: NodeRecord, target: 'xray' | 'panel') => {
      if (!node.enable || node.transitive || node.id <= 0 || restartLocks.current.has(node.id))
        return;
      restartLocks.current.add(node.id);
      const action = target === 'xray' ? 'restartXray' : 'restartPanel';
      let started = false;
      confirm({
        title: t('pages.nodes.restartConfirmTitle', { name: node.name || String(node.id) }),
        content: t(`pages.nodes.${action}Content`),
        okText: t(`pages.nodes.${action}`),
        cancelText: t('cancel'),
        onCancel: () => {
          restartLocks.current.delete(node.id);
        },
        onOk: async () => {
          if (started) return;
          started = true;
          setRestartingIds((ids) => new Set(ids).add(node.id));
          try {
            const msg = await restart(node.id, target);
            if (msg?.success) {
              messageApi.success(
                t(
                  `pages.nodes.toasts.${target === 'xray' ? 'xrayRestarted' : 'panelRestartAccepted'}`,
                ),
              );
            } else {
              messageApi.error(msg?.msg || t('somethingWentWrong'));
            }
          } catch (error) {
            messageApi.error(error instanceof Error ? error.message : t('somethingWentWrong'));
          } finally {
            restartLocks.current.delete(node.id);
            setRestartingIds((ids) => {
              const next = new Set(ids);
              next.delete(node.id);
              return next;
            });
          }
        },
      });
    },
    [confirm, t, restart, messageApi],
  );

  const onToggleEnable = useCallback(
    async (node: NodeRecord, next: boolean) => {
      await setEnable(node.id, next);
    },
    [setEnable],
  );

  const devRef = useRef(false);

  const runUpdate = useCallback(
    async (ids: number[], dev: boolean) => {
      const msg = await updatePanels(ids, dev);
      if (!msg?.success) {
        messageApi.error(msg?.msg || t('somethingWentWrong'));
        return;
      }
      const results = msg.obj ?? [];
      const ok = results.filter((r) => r.ok).length;
      const failed = results.length - ok;
      if (failed === 0) {
        messageApi.success(t('pages.nodes.toasts.updateStarted'));
      } else {
        const firstError = results.find((r) => !r.ok)?.error ?? '';
        const base = t('pages.nodes.toasts.updateResult', { ok, failed });
        messageApi.warning(firstError ? `${base} — ${firstError}` : base);
      }
      setSelectedIds([]);
    },
    [updatePanels, messageApi, t],
  );

  const onUpdateNode = useCallback(
    (node: NodeRecord) => {
      if (/^dev\+vela/i.test(window.X_UI_CUR_VER || '')) {
        messageApi.info(t('velaFixedUpgrade'));
        return;
      }
      devRef.current = false;
      confirm({
        title: t('pages.nodes.updateConfirmTitle', { count: 1 }),
        content: (
          <UpdateChannelChoice
            onChange={(v) => {
              devRef.current = v;
            }}
          />
        ),
        okText: t('update'),
        cancelText: t('cancel'),
        onOk: () => runUpdate([node.id], devRef.current),
      });
    },
    [confirm, messageApi, t, runUpdate],
  );

  const onUpdateSelected = useCallback(() => {
    if (/^dev\+vela/i.test(window.X_UI_CUR_VER || '')) {
      messageApi.info(t('velaFixedUpgrade'));
      return;
    }
    const eligible = nodes
      .filter((n) => selectedIds.includes(n.id) && n.enable && n.status === 'online')
      .map((n) => n.id);
    if (eligible.length === 0) {
      messageApi.warning(t('pages.nodes.toasts.updateNoneEligible'));
      return;
    }
    devRef.current = false;
    confirm({
      title: t('pages.nodes.updateConfirmTitle', { count: eligible.length }),
      content: (
        <UpdateChannelChoice
          onChange={(v) => {
            devRef.current = v;
          }}
        />
      ),
      okText: t('update'),
      cancelText: t('cancel'),
      onOk: () => runUpdate(eligible, devRef.current),
    });
  }, [confirm, t, nodes, selectedIds, runUpdate, messageApi]);

  const pageClass = useMemo(() => {
    const classes = ['nodes-page'];
    if (isDark) classes.push('is-dark');
    if (isUltra) classes.push('is-ultra');
    return classes.join(' ');
  }, [isDark, isUltra]);

  const resourceList = (
      <NodeList
        key={scope ?? 'all'}
        nodes={scope === undefined ? nodes : scopedNode ? [scopedNode] : []}
        focusId={scope}
        onExitFocus={scope === undefined ? undefined : () => void navigate(serverPath(scope), { replace: true })}
        loading={loading}
        isMobile={isMobile}
        latestVersion={latestVersion}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        onMtls={() => setMtlsOpen(true)}
        onEdit={onEdit}
        onDelete={onDelete}
        onProbe={onProbe}
        onToggleEnable={onToggleEnable}
        onUpdateNode={onUpdateNode}
        onUpdateSelected={onUpdateSelected}
        onRestart={onRestart}
        restartingIds={restartingIds}
      />
  );

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      {modalContextHolder}
      {mobileConfirmation}
      <Layout className={pageClass}>
        {!isMobile && <AppSidebar />}

        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            {scope !== undefined ? isMobile ? (
              scopedNode ? resourceList : (
                <ManagementMobilePage title={t('velaServers.nodeControl')} backTo={serverPath(scope)}>
                  {fetched && <p role="status">{t('velaServers.unavailable')}</p>}
                </ManagementMobilePage>
              )
            ) : (
              <>
                <ServerScopeHeading id={scope} name={scopedNode?.name} />
                {scopedNode ? resourceList : fetched && <p role="status">{t('velaServers.unavailable')}</p>}
              </>
            ) : isMobile ? (
              <ManagementMobileDirectory title={t('menu.nodes')}
                loading={!fetched} error={fetchError} retry={() => void refetch()}
                metrics={[
                [t('pages.nodes.totalNodes'), totals.total],
                [t('pages.nodes.onlineNodes'), totals.online],
                [t('pages.nodes.offlineNodes'), totals.offline],
                [t('pages.nodes.avgLatency'), totals.avgLatency > 0 ? totals.avgLatency + ' ms' : '—'],
              ]}>
                {resourceList}
              </ManagementMobileDirectory>
            ) : <Spin
              aria-live="off"
              spinning={!fetched}
              delay={200}
              description={t('loading')}
              size="large"
            >
              {!fetched ? (
                <div className="loading-spacer" />
              ) : fetchError ? (
                <Result
                  status="error"
                  title={t('somethingWentWrong')}
                  subTitle={fetchError}
                  extra={
                    <Button type="primary" loading={loading} onClick={() => refetch()}>
                      {t('refresh')}
                    </Button>
                  }
                />
              ) : (
                <Row gutter={[16, 12]}>
                  <Col span={24}>
                    <Card size="small" hoverable className="summary-card">
                      <Row gutter={[16, 12]}>
                        <Col xs={12} sm={12} md={6}>
                          <Statistic
                            title={t('pages.nodes.totalNodes')}
                            value={String(totals.total)}
                            prefix={<CloudServerOutlined aria-hidden />}
                          />
                        </Col>
                        <Col xs={12} sm={12} md={6}>
                          <Statistic
                            title={t('pages.nodes.onlineNodes')}
                            value={String(totals.online)}
                            prefix={
                              <span className="node-status-dot" data-status="online" data-status-pulse aria-hidden />
                            }
                          />
                        </Col>
                        <Col xs={12} sm={12} md={6}>
                          <Statistic
                            title={t('pages.nodes.offlineNodes')}
                            value={String(totals.offline)}
                            prefix={
                              <span className="node-status-dot" data-status="offline" aria-hidden />
                            }
                          />
                        </Col>
                        <Col xs={12} sm={12} md={6}>
                          <Statistic
                            title={t('pages.nodes.avgLatency')}
                            value={totals.avgLatency > 0 ? `${totals.avgLatency} ms` : '-'}
                            prefix={<ThunderboltOutlined aria-hidden />}
                          />
                        </Col>
                      </Row>
                    </Card>
                  </Col>

                  <Col span={24}>
                    {resourceList}
                  </Col>
                </Row>
              )}
            </Spin>}
          </Layout.Content>
        </Layout>

        {formOpen && formNode && <NodeFormModal
          open
          mode="edit"
          title={scope === undefined ? undefined : t('velaServers.editConnection')}
          node={formNode}
          testConnection={testConnection}
          fetchFingerprint={fetchFingerprint}
          fetchInbounds={fetchInbounds}
          save={(payload) => update(formNode.id, payload)}
          onOpenChange={setFormOpen}
        />}

        {isMobile ? mtlsOpen && (
          <MobilePanelSurface mode="screen" title={t('pages.nodes.mtls.title')}
            className="vela-management-task" bottomBack onClose={() => setMtlsOpen(false)} closeDisabled={savingTrustCa}
            footer={<button type="button" disabled={savingTrustCa || !trustCa.trim()}
              onClick={() => void onSaveTrustCa()}>{t('pages.nodes.mtls.save')}</button>}>
            <div className="vela-client-mobile-stack">
              <ClientMobileGroup>
                <p className="vela-management-note">{t('pages.nodes.mtls.intro')}</p>
                <ClientMobileEntry next={false} disabled={copyingCa} onClick={() => void onCopyNodeCa()}>
                  {t('pages.nodes.mtls.copyCa')}
                </ClientMobileEntry>
                <p className="vela-management-note">{t('pages.nodes.mtls.copyCaHint')}</p>
              </ClientMobileGroup>
              <ClientMobileGroup>
                <label className="vela-management-field">
                  <span>{t('pages.nodes.mtls.trustLabel')}</span>
                  <textarea value={trustCa} rows={5} onChange={(event) => setTrustCa(event.target.value)}
                    placeholder={t('pages.nodes.mtls.trustPlaceholder')} spellCheck={false} autoCapitalize="none" />
                  <small>{t('pages.nodes.mtls.trustHint')}</small>
                </label>
              </ClientMobileGroup>
            </div>
          </MobilePanelSurface>
        ) : (
        <Modal
          open={mtlsOpen}
          title={t('pages.nodes.mtls.title')}
          footer={null}
          onCancel={() => setMtlsOpen(false)}
          destroyOnHidden
        >
          <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
            {t('pages.nodes.mtls.intro')}
          </Typography.Paragraph>
          <Button onClick={onCopyNodeCa} loading={copyingCa} style={{ marginBottom: 4 }}>
            {t('pages.nodes.mtls.copyCa')}
          </Button>
          <Typography.Paragraph type="secondary">
            {t('pages.nodes.mtls.copyCaHint')}
          </Typography.Paragraph>
          <Typography.Text strong>{t('pages.nodes.mtls.trustLabel')}</Typography.Text>
          <Input.TextArea
            aria-label={t('pages.nodes.mtls.trustLabel')}
            rows={5}
            value={trustCa}
            onChange={(e) => setTrustCa(e.target.value)}
            placeholder={t('pages.nodes.mtls.trustPlaceholder')}
            style={{ marginTop: 4, fontFamily: 'monospace' }}
          />
          <Typography.Paragraph type="secondary" style={{ marginTop: 4 }}>
            {t('pages.nodes.mtls.trustHint')}
          </Typography.Paragraph>
          <Button type="primary" onClick={onSaveTrustCa} loading={savingTrustCa} block>
            {t('pages.nodes.mtls.save')}
          </Button>
        </Modal>
        )}

      </Layout>
    </ConfigProvider>
  );
}

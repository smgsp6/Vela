import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import ManagementDialog from '@/components/ManagementDialog';
import ManagementTabs from '@/components/form/ManagementTabs';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import PanelLoading from '@/components/feedback/PanelLoading';
import FormSelect from '@/components/form/FormSelect';
import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Empty, Form, Input, Modal, Spin, Switch, Tag, message } from 'antd';
import { ApiOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { ClipboardManager, HttpUtil, IntlUtil } from '@/utils';
import type { AllSetting } from '@/models/setting';
import { SettingListItem } from '@/components/ui';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { catTabLabel } from './catTabLabel';
import './SecurityTab.css';

interface ApiMsg<T = unknown> {
  success?: boolean;
  msg?: string;
  obj?: T;
}

type ApiTokenScope = 'admin' | 'monitor' | 'node-sync' | 'node-admin';

interface ApiTokenRow {
  id: number;
  name: string;
  enabled: boolean;
  createdAt: number;
  scope: ApiTokenScope;
  expiresAt: number;
}

interface SecurityTabProps {
  allSetting: AllSetting;
  updateSetting: (patch: Partial<AllSetting>) => void;
}

const UNIX_MILLISECONDS_THRESHOLD = 100_000_000_000;

function apiTokenCreatedAtMilliseconds(createdAt: number): number {
  return createdAt < UNIX_MILLISECONDS_THRESHOLD ? createdAt * 1000 : createdAt;
}

export default function SecurityTab({ allSetting, updateSetting }: SecurityTabProps) {
  const { t } = useTranslation();
  const uid = useId();
  const { isMobile } = useMediaQuery();
  const [modal, modalContextHolder] = Modal.useModal();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { confirm, dialog: mobileConfirmation } = useInboundConfirmation(isMobile, modal, messageApi, true);

  const [apiTokens, setApiTokens] = useState<ApiTokenRow[]>([]);
  const [apiTokensLoading, setApiTokensLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createScope, setCreateScope] = useState<ApiTokenScope>('admin');
  const [creating, setCreating] = useState(false);
  const [createdToken, setCreatedToken] = useState<{ name: string; token: string } | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectedToken = apiTokens.find(({ id }) => id === selectedId);

  const fetchApiTokens = useCallback(async () => {
    try {
      const msg = (await HttpUtil.get('/panel/api/setting/apiTokens')) as ApiMsg<ApiTokenRow[]>;
      if (msg?.success) setApiTokens(Array.isArray(msg.obj) ? msg.obj : []);
    } finally {
      setApiTokensLoading(false);
    }
  }, []);

  const loadApiTokens = useCallback(async () => {
    setApiTokensLoading(true);
    await fetchApiTokens();
  }, [fetchApiTokens]);

  useEffect(() => {
    void fetchApiTokens();
  }, [fetchApiTokens]);

  async function copyToken(token: string) {
    if (!token) return;
    const ok = await ClipboardManager.copyText(token);
    if (ok) messageApi.success(t('copySuccess'));
    else messageApi.error(t('copyFail'));
  }

  function openCreateModal() {
    setCreateName('');
    setCreateScope('admin');
    setCreateOpen(true);
  }

  async function confirmCreateToken() {
    const name = createName.trim();
    if (!name) {
      messageApi.error(t('pages.settings.security.apiTokenNameRequired') || 'Name is required');
      return;
    }
    setCreating(true);
    try {
      const msg = (await HttpUtil.post('/panel/api/setting/apiTokens/create', {
        name,
        scope: createScope,
      })) as ApiMsg<{ token?: string }>;
      if (msg?.success) {
        setCreateOpen(false);
        await loadApiTokens();
        if (msg.obj?.token) {
          setCreatedToken({ name, token: msg.obj.token });
        }
      }
    } finally {
      setCreating(false);
    }
  }

  function confirmDeleteToken(row: ApiTokenRow) {
    confirm({
      title: `${t('delete')} "${row.name}"?`,
      content:
        t('pages.settings.security.apiTokenDeleteWarning') ||
        'Any caller using this token will stop authenticating immediately.',
      okText: t('delete'),
      cancelText: t('cancel'),
      okType: 'danger',
      onOk: async () => {
        const msg = (await HttpUtil.post(`/panel/api/setting/apiTokens/delete/${row.id}`, {
          expectedScope: row.scope,
        })) as ApiMsg;
        if (msg?.success) {
          setSelectedId(null);
          await loadApiTokens();
        } else if (isMobile) {
          throw new Error('API token deletion failed');
        }
      },
    });
  }

  async function toggleTokenEnabled(row: ApiTokenRow) {
    const target = !row.enabled;
    const msg = (await HttpUtil.post(`/panel/api/setting/apiTokens/setEnabled/${row.id}`, {
      enabled: target,
      expectedScope: row.scope,
    })) as ApiMsg;
    if (msg?.success) {
      setApiTokens((prev) => prev.map((r) => (r.id === row.id ? { ...r, enabled: target } : r)));
    }
  }

  function formatTokenDate(ts: number): string {
    if (!ts) return '';
    return IntlUtil.formatDate(apiTokenCreatedAtMilliseconds(ts));
  }

  const scopeMeta: Record<ApiTokenScope, { label: string; description: string; color: string }> = {
    admin: {
      label: t('pages.settings.security.apiTokenScopeAdmin'),
      description: t('pages.settings.security.apiTokenScopeAdminDesc'),
      color: 'error',
    },
    monitor: {
      label: t('pages.settings.security.apiTokenScopeMonitor'),
      description: t('pages.settings.security.apiTokenScopeMonitorDesc'),
      color: 'blue',
    },
    'node-sync': {
      label: t('pages.settings.security.apiTokenScopeNodeSync'),
      description: t('pages.settings.security.apiTokenScopeNodeSyncDesc'),
      color: 'gold',
    },
    'node-admin': {
      label: t('pages.settings.security.apiTokenScopeNodeAdmin'),
      description: t('pages.settings.security.apiTokenScopeNodeAdminDesc'),
      color: 'purple',
    },
  };

  const mcpSetting = (
    <SettingListItem
      paddings="small"
      title={t('pages.settings.security.mcpEnable')}
      description={t('pages.settings.security.mcpEnableDesc')}
    >
      <Switch checked={allSetting.mcpEnable}
        onChange={(v) => updateSetting({ mcpEnable: v })} />
    </SettingListItem>
  );

  return (
    <>
      {messageContextHolder}
      {modalContextHolder}
      {mobileConfirmation}
      {isMobile ? (
        <div className="vela-client-mobile-stack">
          <ClientMobileGroup>{mcpSetting}</ClientMobileGroup>
          <ClientMobileGroup title={t('pages.nodes.apiToken')}>
            <p className="vela-management-note">{t('pages.nodes.apiTokenHint')}</p>
            <ClientMobileEntry icon={<PlusOutlined />} onClick={openCreateModal}>
              {t('pages.settings.security.apiTokenNew')}
            </ClientMobileEntry>
          </ClientMobileGroup>
          {apiTokensLoading ? <PanelLoading /> : (
            <ClientMobileGroup>
              {apiTokens.length ? apiTokens.map((row) => (
                <ClientMobileEntry key={row.id} icon={<ApiOutlined />}
                  detail={scopeMeta[row.scope].label} onClick={() => setSelectedId(row.id)}>
                  {row.name}
                </ClientMobileEntry>
              )) : <p className="vela-management-note">{t('pages.settings.security.apiTokenEmpty')}</p>}
            </ClientMobileGroup>
          )}
        </div>
      ) : <ManagementTabs
        defaultActiveKey="3"
        items={[
          {
            key: '3',
            label: catTabLabel(<ApiOutlined aria-hidden />, t('pages.nodes.apiToken'), isMobile),
            children: (
              <div className="api-token-section">
                {mcpSetting}
                <div className="api-token-header">
                  <p className="api-token-hint">{t('pages.nodes.apiTokenHint')}</p>
                  <Button type="primary" size="small" onClick={openCreateModal}>
                    + {t('pages.settings.security.apiTokenNew') || 'New token'}
                  </Button>
                </div>
                <Spin aria-live="off" spinning={apiTokensLoading}>
                  {!apiTokens.length && !apiTokensLoading && (
                    <Empty
                      description={t('pages.settings.security.apiTokenEmpty') || 'No tokens yet'}
                    />
                  )}
                  {apiTokens.map((row) => (
                    <div key={row.id} className={`api-token-row${row.enabled ? '' : ' disabled'}`}>
                      <div className="api-token-row-head">
                        <div className="api-token-name-wrap">
                          <div className="api-token-name-line">
                            <span id={`${uid}-token-${row.id}`} className="api-token-name">
                              {row.name}
                            </span>
                            <Tag color={scopeMeta[row.scope].color}>
                              {scopeMeta[row.scope].label}
                            </Tag>
                          </div>
                          <span className="api-token-created">
                            {formatTokenDate(row.createdAt)}
                          </span>
                        </div>
                        <div className="api-token-actions">
                          <Switch
                            size="small"
                            aria-labelledby={`${uid}-token-${row.id}`}
                            checked={row.enabled}
                            onChange={() => toggleTokenEnabled(row)}
                          />
                          <Button
                            size="small"
                            danger
                            type="text"
                            onClick={() => confirmDeleteToken(row)}
                          >
                            {t('delete')}
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </Spin>
              </div>
            ),
          },
        ]}
      />}

      {isMobile && selectedToken && (
        <MobilePanelSurface mode="screen" className="vela-management-task" bottomBack
          title={selectedToken.name} onClose={() => setSelectedId(null)}>
          <div className="vela-client-mobile-stack">
            <ClientMobileGroup>
              <div className="vela-management-switch-row">
                <span>{t('enable')}</span>
                <Switch aria-label={t('enable')} checked={selectedToken.enabled}
                  onChange={() => void toggleTokenEnabled(selectedToken)} />
              </div>
              <ClientMobileValue label={t('pages.settings.security.apiTokenScope')}>
                {scopeMeta[selectedToken.scope].label}
              </ClientMobileValue>
              <p className="vela-management-note">{formatTokenDate(selectedToken.createdAt)}</p>
            </ClientMobileGroup>
            <ClientMobileGroup>
              <ClientMobileEntry icon={<DeleteOutlined />} next={false} danger
                onClick={() => confirmDeleteToken(selectedToken)}>{t('delete')}</ClientMobileEntry>
            </ClientMobileGroup>
          </div>
        </MobilePanelSurface>
      )}

      <ManagementDialog
        open={createOpen}
        title={t('pages.settings.security.apiTokenNew') || 'New API token'}
        confirmLoading={creating}
        okText={t('confirm')}
        cancelText={t('cancel')}
        onOk={confirmCreateToken}
        onCancel={() => setCreateOpen(false)}
      >
        <Form layout="vertical">
          <Form.Item
            label={t('pages.settings.security.apiTokenName') || 'Name'}
            htmlFor={`${uid}-tokenName`}
            required
          >
            <Input
              id={`${uid}-tokenName`}
              value={createName}
              maxLength={64}
              placeholder={
                t('pages.settings.security.apiTokenNamePlaceholder') || 'e.g. central-panel-a'
              }
              onChange={(e) => setCreateName(e.target.value)}
              onPressEnter={confirmCreateToken}
            />
          </Form.Item>
          <Form.Item
            label={t('pages.settings.security.apiTokenScope')}
            extra={scopeMeta[createScope].description}
            required
          >
            <FormSelect
              aria-label={t('pages.settings.security.apiTokenScope')}
              value={createScope}
              options={(Object.keys(scopeMeta) as ApiTokenScope[]).map((scope) => ({
                value: scope,
                label: scopeMeta[scope].label,
              }))}
              onChange={setCreateScope}
            />
          </Form.Item>
        </Form>
      </ManagementDialog>

      <ManagementDialog
        open={!!createdToken}
        title={t('pages.settings.security.apiTokenCreatedTitle') || 'Token created'}
        okText={t('done')}
        onOk={() => setCreatedToken(null)}
        onCancel={() => setCreatedToken(null)}
        cancelButtonProps={{ style: { display: 'none' } }}
      >
        <p className="api-token-created-notice">
          {t('pages.settings.security.apiTokenCreatedNotice') ||
            'Copy this token now. For security it is not stored in readable form and will not be shown again.'}
        </p>
        <div className="api-token-value-wrap">
          <code className="api-token-value">{createdToken?.token}</code>
          <Button
            size="small"
            type="primary"
            onClick={() => createdToken && copyToken(createdToken.token)}
          >
            {t('copy')}
          </Button>
        </div>
      </ManagementDialog>
    </>
  );
}

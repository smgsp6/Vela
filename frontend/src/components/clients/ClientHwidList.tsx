import { cloneElement, useContext, type ReactElement } from 'react';
import ClientTaskModal, { ClientTaskScope } from './ClientTaskModal';
import { ClientMobileGroup, ClientMobileValue } from './ClientMobileCards';
import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import { Button, Modal, Popconfirm, Tag, Typography, message, type ButtonProps } from 'antd';
import { DeleteOutlined, ReloadOutlined, StopOutlined, UnlockOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { ClientHwidInfo } from '@/lib/clients/hwid-log';

interface ClientHwidListModalProps {
  open: boolean;
  email?: string;
  zIndex?: number;
  hwids: ClientHwidInfo[];
  loading: boolean;
  clearing: boolean;
  deletingId: number | null;
  blockingId: number | null;
  formatDate: (ts: number) => string;
  onRefresh: () => void;
  onClearAll: () => void;
  onDelete: (id: number) => void;
  onSetBlocked: (id: number, blocked: boolean) => void;
  onClose: () => void;
}

// The single place the HWID device list is rendered — the edit form and the
// info card share it so date format and row layout can't drift apart again.
export default function ClientHwidListModal({
  open,
  email,
  zIndex,
  hwids,
  loading,
  clearing,
  deletingId,
  blockingId,
  formatDate,
  onRefresh,
  onClearAll,
  onDelete,
  onSetBlocked,
  onClose,
}: ClientHwidListModalProps) {
  const { t } = useTranslation();
  const clientTask = useContext(ClientTaskScope);
  const [modal, modalHolder] = Modal.useModal();
  const [messageApi, messageHolder] = message.useMessage();
  const { confirm, dialog } = useInboundConfirmation(clientTask, modal, messageApi);
  function guarded(
    title: string,
    label: string,
    action: () => void | Promise<void>,
    button: ReactElement<ButtonProps>,
    danger = true,
  ) {
    if (clientTask)
      return cloneElement(button, {
        onClick: () =>
          confirm({
            title,
            okText: label,
            okType: danger ? 'danger' : undefined,
            cancelText: t('cancel'),
            onOk: async () => {
              await action();
            },
          }),
      });
    return (
      <Popconfirm
        title={title}
        okText={label}
        okType={danger ? 'danger' : 'primary'}
        cancelText={t('cancel')}
        onConfirm={action}
      >
        {button}
      </Popconfirm>
    );
  }

  function deviceActions(entry: ClientHwidInfo) {
    const blockLabel = t(entry.blocked ? 'pages.clients.unblockHwid' : 'pages.clients.blockHwid');
    const disabled = clearing || loading || deletingId !== null || blockingId !== null;
    return (
      <>
        {guarded(
          t(entry.blocked ? 'pages.clients.unblockHwidConfirm' : 'pages.clients.blockHwidConfirm'),
          blockLabel,
          () => onSetBlocked(entry.id, !entry.blocked),
          <Button
            danger={!entry.blocked}
            icon={entry.blocked ? <UnlockOutlined aria-hidden /> : <StopOutlined aria-hidden />}
            loading={blockingId === entry.id}
            disabled={disabled}
          >
            {blockLabel}
          </Button>,
          !entry.blocked,
        )}
        {guarded(
          t('pages.clients.deleteHwidConfirm'),
          t('delete'),
          () => onDelete(entry.id),
          <Button
            danger
            type={clientTask ? 'default' : 'text'}
            aria-label={t('pages.clients.deleteHwid')}
            icon={<DeleteOutlined aria-hidden />}
            loading={deletingId === entry.id}
            disabled={entry.blocked || disabled}
          >
            {clientTask && t('delete')}
          </Button>,
        )}
      </>
    );
  }

  return (
    <>
      {modalHolder}
      {messageHolder}
      {dialog}
      <ClientTaskModal
        detail
        open={open}
        title={`${t('pages.clients.hwidLog')}${email ? ` — ${email}` : ''}`}
        width={520}
        zIndex={zIndex}
        onCancel={onClose}
        footer={[
          <Button
            key="refresh"
            icon={<ReloadOutlined aria-hidden />}
            loading={loading}
            onClick={onRefresh}
          >
            {t('refresh')}
          </Button>,
          guarded(
            t('pages.clients.clearHwidsConfirm'),
            t('delete'),
            onClearAll,
            <Button
              key="clear"
              danger
              loading={clearing}
              disabled={
                loading ||
                blockingId !== null ||
                deletingId !== null ||
                !hwids.some((entry) => !entry.blocked)
              }
            >
              {t('pages.clients.clearAll')}
            </Button>,
          ),
          ...(!clientTask
            ? [
                <Button key="close" type="primary" onClick={onClose}>
                  {t('close')}
                </Button>,
              ]
            : []),
        ]}
      >
        {clientTask ? (
          <div className="vela-client-mobile-stack" data-client-hwid-log>
            <p className="vela-client-mobile-hint">{t('pages.clients.hwidBlockHint')}</p>
            {hwids.length === 0 && (
              <p className="vela-client-mobile-hint">{t('pages.clients.noHwids')}</p>
            )}
            {hwids.map((entry) => (
              <ClientMobileGroup
                key={entry.id}
                title={entry.deviceModel || entry.userAgent || t('pages.clients.hwidDevice')}
              >
                {entry.blocked && (
                  <p className="vela-client-mobile-hint">{t('pages.clients.hwidBlocked')}</p>
                )}
                {(entry.deviceOs || entry.osVersion) && (
                  <p className="vela-client-mobile-hint">
                    {[entry.deviceOs, entry.osVersion].filter(Boolean).join(' ')}
                  </p>
                )}
                <ClientMobileValue label={t('pages.clients.firstSeen')}>
                  {formatDate(entry.firstSeen)}
                </ClientMobileValue>
                <ClientMobileValue label={t('pages.clients.lastSeen')}>
                  {formatDate(entry.lastSeen)}
                </ClientMobileValue>
                {entry.userAgent && (
                  <ClientMobileValue label="User-Agent">{entry.userAgent}</ClientMobileValue>
                )}
                {entry.fingerprint && (
                  <ClientMobileValue label={t('pages.clients.hwidFingerprint')}>
                    {entry.fingerprint}
                  </ClientMobileValue>
                )}
                <div className="vela-client-mobile-link-tools">{deviceActions(entry)}</div>
              </ClientMobileGroup>
            ))}
          </div>
        ) : (
          <>
            <Typography.Paragraph type="secondary">
              {t('pages.clients.hwidBlockHint')}
            </Typography.Paragraph>
            {hwids.length > 0 ? (
              <div style={{ maxHeight: 360, overflowY: 'auto' }}>
                {hwids.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      borderBottom: '1px solid var(--ant-color-border-secondary)',
                      padding: '8px 0',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Typography.Text strong>
                        {entry.deviceModel || entry.userAgent || t('pages.clients.hwidDevice')}
                      </Typography.Text>
                      {entry.blocked && <Tag color="error">{t('pages.clients.hwidBlocked')}</Tag>}
                      <br />
                      <Typography.Text type="secondary">
                        {[entry.deviceOs, entry.osVersion].filter(Boolean).join(' ')}
                      </Typography.Text>
                      <br />
                      <Typography.Text type="secondary">
                        {t('pages.clients.firstSeen')}: {formatDate(entry.firstSeen)}
                      </Typography.Text>
                      <br />
                      <Typography.Text type="secondary">
                        {t('pages.clients.lastSeen')}: {formatDate(entry.lastSeen)}
                      </Typography.Text>
                      {entry.userAgent && (
                        <>
                          <br />
                          <Typography.Text type="secondary" style={{ wordBreak: 'break-all' }}>
                            {entry.userAgent}
                          </Typography.Text>
                        </>
                      )}
                      {entry.fingerprint && (
                        <>
                          <br />
                          <Typography.Text type="secondary" code>
                            {t('pages.clients.hwidFingerprint')}: {entry.fingerprint}
                          </Typography.Text>
                        </>
                      )}
                    </div>
                    {deviceActions(entry)}
                  </div>
                ))}
              </div>
            ) : (
              <Tag>{t('pages.clients.noHwids')}</Tag>
            )}
          </>
        )}
      </ClientTaskModal>
    </>
  );
}

import { useContext, useState } from 'react';
import { Alert, Button, Divider, Dropdown, Input, Modal, Popover, Tag, Tooltip, message } from 'antd';
import {
  CheckOutlined,
  CopyOutlined,
  DownloadOutlined,
  MoreOutlined,
  PlusOutlined,
  QrcodeOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { ClipboardManager, FileManager } from '@/utils';
import { formatTunnelConfigMeta } from '@/lib/inbounds/label';
import { QrPanel } from '@/pages/inbounds/qr';
import ClientTaskModal, { ClientTaskScope } from '@/components/clients/ClientTaskModal';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import { useInboundConfirmation } from '@/pages/inbounds/useInboundConfirmation';
import PromptModal from '@/components/feedback/PromptModal';
import type { useClientWireguardDevices } from '@/hooks/useClientWireguardDevices';
import type { buildWireguardDeviceConfigs } from './wireguardConfig';

type DevicesState = ReturnType<typeof useClientWireguardDevices>;

export default function ClientWireguardDevices({
  state,
  subLink,
  clientEmail,
  configs,
}: {
  state: DevicesState;
  subLink: string;
  clientEmail: string;
  configs: ReturnType<typeof buildWireguardDeviceConfigs>;
}) {
  const { t } = useTranslation();
  const [modal, modalContext] = Modal.useModal();
  const [messageApi, messageContext] = message.useMessage();
  const clientTask = useContext(ClientTaskScope);
  const { confirm, dialog } = useInboundConfirmation(clientTask, modal, messageApi);
  const [devicePage, setDevicePage] = useState<string | null>(null);
  const [qrPage, setQrPage] = useState<{ title: string; text: string } | null>(null);
  const [prompt, setPrompt] = useState<{ id: string; name: string } | null>(null);
  const deviceCount = state.data?.inbounds[0]?.devices.length ?? 0;

  async function copy(text: string) {
    if (await ClipboardManager.copyText(text)) messageApi.success(t('copied'));
  }

  function copySubscription(id: string) {
    const url = new URL(subLink, window.location.href);
    if (id !== 'primary') url.searchParams.set('wgDevice', id);
    void copy(url.toString());
  }

  async function submitName(value: string) {
    const name = value.trim();
    if (!name || !prompt) return;
    const saved = await (prompt.id ? state.update(prompt.id, { name }) : state.create(name));
    if (saved) setPrompt(null);
  }

  return (
    <>
      {modalContext}
      {messageContext}
      {dialog}
      {!clientTask && <Divider>{t('pages.clients.wgDevices.title')}</Divider>}
      {configs.map((config, index) => {
        const { inbound, deviceId, deviceName, text, enabled } = config;
        const name = deviceName || t('pages.clients.wgDevices.primary');
        const meta = formatTunnelConfigMeta(inbound, clientEmail, configs.length, config.endpoint);
        const label =
          meta.label || [inbound.remark || inbound.tag, name].filter(Boolean).join(' · ');
        const device = state.data?.inbounds
          .find((entry) => entry.inboundId === inbound.id)
          ?.devices.find((entry) => entry.id === deviceId);
        const items = [
          ...(deviceId !== 'primary'
            ? [
                { key: 'rename', label: t('edit') },
                {
                  key: 'enable',
                  label: t('pages.clients.wgDevices.enabled'),
                  icon: device?.enable ? <CheckOutlined aria-hidden /> : null,
                },
              ]
            : []),
          ...(subLink
            ? [{ key: 'subscription', label: t('pages.clients.wgDevices.subscription') }]
            : []),
          ...(deviceId !== 'primary'
            ? [{ key: 'delete', label: t('pages.clients.wgDevices.remove'), danger: true }]
            : []),
        ];
        const endpoint = deviceName ? config.endpoint.slice(deviceName.length + 3) : config.endpoint;
        const deviceKey = `${inbound.id}-${deviceId}-${endpoint}`;
        const download = () => FileManager.downloadTextFile(
          text, deviceId === 'primary' ? meta.fileName : meta.fileName.replace(/\.conf$/, `-${deviceId}.conf`),
        );
        const run = (key: string) => {
          if (key === 'rename') setPrompt({ id: deviceId, name: deviceName });
          if (key === 'enable') state.update(deviceId, { enable: !device?.enable });
          if (key === 'subscription') copySubscription(deviceId);
          if (key === 'delete') confirm({
            title: t('pages.clients.wgDevices.deleteConfirm'), okText: t('delete'),
            cancelText: t('cancel'), okType: 'danger',
            onOk: async () => { if (await state.remove(deviceId)) setDevicePage(null); },
          });
        };
        if (clientTask) {
          return (
            <ClientMobileGroup key={deviceKey} title={index === 0 ? t('pages.clients.wgDevices.title') : undefined}>
              <ClientMobileEntry detail={label} onClick={() => setDevicePage(deviceKey)}>{name}</ClientMobileEntry>
              {devicePage === deviceKey && (
                <ClientTaskModal detail open title={name} onCancel={() => setDevicePage(null)}>
                  <div className="vela-client-mobile-stack" data-client-wireguard-device>
                    <ClientMobileGroup>
                      <ClientMobileValue label={t('status')}>{t(enabled ? 'enabled' : 'disabled')}</ClientMobileValue>
                      {device?.allowedIPs.length ? <ClientMobileValue label="IP">{device.allowedIPs.join(', ')}</ClientMobileValue> : null}
                    </ClientMobileGroup>
                    <ClientMobileGroup>
                      <ClientMobileEntry icon={<CopyOutlined />} disabled={!enabled} next={false} onClick={() => void copy(text)}>{t('copy')}</ClientMobileEntry>
                      <ClientMobileEntry icon={<DownloadOutlined />} disabled={!enabled} next={false} onClick={download}>{t('download')}</ClientMobileEntry>
                      <ClientMobileEntry icon={<QrcodeOutlined />} disabled={!enabled} onClick={() => setQrPage({ title: meta.qrRemark || label, text })}>
                        {t('pages.clients.qrCode')}
                      </ClientMobileEntry>
                    </ClientMobileGroup>
                    {items.length > 0 && <ClientMobileGroup>
                      {items.map((item) => (
                        <ClientMobileEntry key={item.key} next={item.key === 'rename'} danger={'danger' in item && item.danger}
                          icon={'icon' in item ? item.icon : undefined} disabled={state.pending} onClick={() => run(item.key)}>
                          {item.label}
                        </ClientMobileEntry>
                      ))}
                    </ClientMobileGroup>}
                    {state.mutationError && <p className="vela-client-mobile-hint" role="alert">{state.mutationError.message}</p>}
                  </div>
                </ClientTaskModal>
              )}
            </ClientMobileGroup>
          );
        }
        return (
          <div className="link-row" key={deviceKey}>
            <Tooltip title={enabled ? 'WireGuard' : t('disabled')}>
              <Tag color={enabled ? 'cyan' : 'default'} className="link-row-tag">
                WG
              </Tag>
            </Tooltip>
            <span
              className="link-row-title"
              title={`${label} — ${device?.allowedIPs.join(', ') ?? ''}`}
            >
              {label}
            </span>
            <div className="link-row-actions">
              <Tooltip title={t('copy')}>
                <Button
                  size="small"
                  aria-label={`${name} ${t('copy')}`}
                  icon={<CopyOutlined aria-hidden />}
                  disabled={!enabled}
                  onClick={() => void copy(text)}
                />
              </Tooltip>
              <Tooltip title={t('download')}>
                <Button
                  size="small"
                  aria-label={`${name} ${t('download')}`}
                  icon={<DownloadOutlined aria-hidden />}
                  disabled={!enabled}
                  onClick={download}
                />
              </Tooltip>
              <Popover
                trigger="click"
                placement="left"
                destroyOnHidden
                content={<QrPanel value={text} remark={meta.qrRemark || label} size={220} />}
              >
                <Tooltip title={t('pages.clients.qrCode')}>
                  <Button
                    size="small"
                    aria-label={`${name} ${t('pages.clients.qrCode')}`}
                    icon={<QrcodeOutlined aria-hidden />}
                    disabled={!enabled}
                  />
                </Tooltip>
              </Popover>
              {items.length > 0 && (
                <Dropdown
                  trigger={['click']}
                  menu={{
                    items,
                    onClick: ({ key }) => run(key),
                  }}
                >
                  <Button
                    size="small"
                    aria-label={`${name} ${t('more')}`}
                    icon={<MoreOutlined aria-hidden />}
                    disabled={state.pending}
                  />
                </Dropdown>
              )}
            </div>
          </div>
        );
      })}
      {clientTask ? <ClientMobileGroup>
        <ClientMobileEntry icon={<PlusOutlined />} disabled={state.pending || !state.data || deviceCount >= state.data.limit}
          onClick={() => setPrompt({ id: '', name: '' })}>{t('pages.clients.wgDevices.add')}</ClientMobileEntry>
      </ClientMobileGroup> : <Button
        size="small"
        icon={<PlusOutlined aria-hidden />}
        loading={state.pending}
        disabled={!state.data || deviceCount >= state.data.limit}
        onClick={() => setPrompt({ id: '', name: '' })}
      >
        {t('pages.clients.wgDevices.add')}
      </Button>}
      {state.error && <Alert type="error" title={state.error.message} />}
      {state.mutationError && <Alert type="error" title={state.mutationError.message} />}
      {clientTask && qrPage && (
        <ClientTaskModal detail open title={qrPage.title} onCancel={() => setQrPage(null)}>
          <QrPanel value={qrPage.text} remark={qrPage.title} size={220} mobilePage />
        </ClientTaskModal>
      )}
      {clientTask ? prompt && (
        <ClientTaskModal detail open title={t('pages.clients.wgDevices.name')} onCancel={() => setPrompt(null)}
          okText={t('save')} onOk={() => submitName(prompt.name)} confirmLoading={state.pending}>
          <Input aria-label={t('pages.clients.wgDevices.name')} value={prompt.name}
            onChange={(event) => setPrompt({ ...prompt, name: event.target.value })} />
          {state.mutationError && <p role="alert" className="vela-client-mobile-hint">{state.mutationError.message}</p>}
        </ClientTaskModal>
      ) : (
        <PromptModal open={prompt !== null} title={t('pages.clients.wgDevices.name')} initialValue={prompt?.name ?? ''}
          loading={state.pending} onClose={() => setPrompt(null)} onConfirm={submitName} />
      )}
    </>
  );
}

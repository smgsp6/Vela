import FormSelect from '@/components/form/FormSelect';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Col, Input, InputNumber, Row, Space, Tag } from 'antd';
import { AimOutlined } from '@ant-design/icons';

import { ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import { HttpUtil } from '@/utils';
import { useInboundOptions } from '@/api/queries/useInboundOptions';
import { buildRemarkByTag, formatInboundTag } from './helpers';

interface RouteTesterProps {
  inboundTags: string[];
  mobile?: { open: boolean; onBack: () => void };
}

// Mirror of the /xray/routeTest response (RoutingService.TestRoute).
interface RouteTestResult {
  matched: boolean;
  outboundTag: string;
  groupTags?: string[];
}

const PROTOCOL_OPTIONS = ['http', 'tls', 'quic', 'bittorrent'].map((p) => ({ label: p, value: p }));

export default function RouteTester({ inboundTags, mobile }: RouteTesterProps) {
  const { t } = useTranslation();
  const { data: inboundOptions } = useInboundOptions();
  const remarkByTag = useMemo(() => buildRemarkByTag(inboundOptions || []), [inboundOptions]);
  const [dest, setDest] = useState('');
  const [port, setPort] = useState<number | null>(443);
  const [network, setNetwork] = useState('tcp');
  const [inboundTag, setInboundTag] = useState<string | undefined>(undefined);
  const [protocol, setProtocol] = useState<string | undefined>(undefined);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<RouteTestResult | null>(null);

  async function run() {
    const value = dest.trim();
    if (!value || testing) return;
    if (mobile && dismissMobileKeyboard()) requestTelegramHideKeyboard();
    // Domains never contain ':' and a pure dotted-quad is an IPv4 address;
    // everything else is treated as a domain.
    const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(value) || value.includes(':');
    setTesting(true);
    setResult(null);
    try {
      const msg = await HttpUtil.post('/panel/api/xray/routeTest', {
        domain: isIp ? '' : value,
        ip: isIp ? value : '',
        port: port ?? 0,
        network,
        inboundTag: inboundTag || '',
        protocol: protocol || '',
      });
      if (msg?.success && msg.obj && typeof msg.obj === 'object') {
        setResult(msg.obj as RouteTestResult);
      }
    } finally {
      setTesting(false);
    }
  }

  const fields = [
    {
      label: t('pages.xray.routeTesterDest'),
      span: 7,
      control: (
        <Input
          aria-label={t('pages.xray.routeTesterDest')}
          placeholder={t('pages.xray.routeTesterDest')}
          value={dest}
          onChange={(e) => setDest(e.target.value)}
          onPressEnter={run}
          allowClear
        />
      ),
    },
    {
      label: t('pages.xray.routeTesterPort'),
      span: 3,
      control: (
        <InputNumber
          aria-label={t('pages.xray.routeTesterPort')}
          style={{ width: '100%' }}
          min={0}
          max={65535}
          placeholder={t('pages.xray.routeTesterPort')}
          value={port}
          onChange={(v) => setPort(v)}
        />
      ),
    },
    {
      label: t('pages.inbounds.network'),
      span: 3,
      control: (
        <FormSelect
          aria-label={t('pages.inbounds.network')}
          style={{ width: '100%' }}
          value={network}
          onChange={setNetwork}
          options={[
            { label: 'TCP', value: 'tcp' },
            { label: 'UDP', value: 'udp' },
          ]}
        />
      ),
    },
    {
      label: t('pages.xray.routeTesterInbound'),
      span: 4,
      control: (
        <FormSelect
          aria-label={t('pages.xray.routeTesterInbound')}
          style={{ width: '100%' }}
          placeholder={t('pages.xray.routeTesterInbound')}
          allowClear
          value={inboundTag}
          onChange={setInboundTag}
          options={inboundTags
            .filter(Boolean)
            .map((tag) => ({ label: formatInboundTag(tag, remarkByTag), value: tag }))}
        />
      ),
    },
    {
      label: t('pages.xray.routeTesterProtocol'),
      span: 4,
      control: (
        <FormSelect
          aria-label={t('pages.xray.routeTesterProtocol')}
          style={{ width: '100%' }}
          placeholder={t('pages.xray.routeTesterProtocol')}
          allowClear
          value={protocol}
          onChange={setProtocol}
          options={PROTOCOL_OPTIONS}
        />
      ),
    },
  ];
  const action = (
    <Button
      type="primary"
      icon={<AimOutlined aria-hidden />}
      loading={testing}
      disabled={!dest.trim()}
      onClick={run}
      block
    >
      {t('pages.xray.routeTesterTest')}
    </Button>
  );

  if (mobile) {
    const [destination, portField, networkField, inboundField, protocolField] = fields;
    const renderField = ({ label, control }: (typeof fields)[number]) => (
      <div className="vela-xray-task-field" key={label}>
        <span>{label}</span>
        {control}
      </div>
    );
    return (
      <MobilePanelSurface mode="screen" className="vela-management-task vela-xray-form-screen"
        visible={mobile.open} bottomBack title={t('pages.xray.routeTester')} onClose={mobile.onBack}
        footer={
          <button type="button" disabled={!dest.trim() || testing} aria-busy={testing}
            onClick={() => void run()}>{t('pages.xray.routeTesterTest')}</button>
        }>
        <div className="vela-client-mobile-stack">
          <p className="vela-xray-task-note">{t('pages.xray.routeTesterDesc')}</p>
          <ClientMobileGroup>{renderField(destination)}</ClientMobileGroup>
          <ClientMobileGroup>
            <div className="vela-xray-task-pair">
              {renderField(portField)}
              {renderField(networkField)}
            </div>
            {renderField(inboundField)}
            {renderField(protocolField)}
          </ClientMobileGroup>
          {result && (
            <ClientMobileGroup>
              <div role="status">
                {result.matched ? (<>
                  <ClientMobileValue label={t('pages.xray.routeTesterMatchedOutbound')}>
                    {result.outboundTag || '—'}
                  </ClientMobileValue>
                  {Boolean(result.groupTags?.length) && (
                    <ClientMobileValue label={t('pages.xray.routeTesterViaBalancer')}>
                      {result.groupTags?.join(' · ')}
                    </ClientMobileValue>
                  )}
                </>) : <p className="vela-management-note">{t('pages.xray.routeTesterDefaultOutbound')}</p>}
              </div>
            </ClientMobileGroup>
          )}
        </div>
      </MobilePanelSurface>
    );
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Alert type="info" showIcon title={t('pages.xray.routeTesterDesc')} />
      <Row gutter={[8, 8]} align="bottom">
        {fields.map(({ label, span, control }) => (
          <Col key={label} xs={span === 7 ? undefined : 12} sm={span}>
            {control}
          </Col>
        ))}
        <Col sm={3}>{action}</Col>
      </Row>

      {result &&
        (result.matched ? (
          <Alert
            type="success"
            showIcon
            title={
              <Space wrap>
                <span>{t('pages.xray.routeTesterMatchedOutbound')}:</span>
                <Tag color="blue">{result.outboundTag || '—'}</Tag>
                {(result.groupTags || []).length > 0 && (
                  <>
                    <span>{t('pages.xray.routeTesterViaBalancer')}:</span>
                    {(result.groupTags || []).map((tag) => (
                      <Tag key={tag} color="orange">
                        {tag}
                      </Tag>
                    ))}
                  </>
                )}
              </Space>
            }
          />
        ) : (
          <Alert type="info" showIcon title={t('pages.xray.routeTesterDefaultOutbound')} />
        ))}
    </Space>
  );
}

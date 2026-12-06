import { NativeSelect } from '@/components/form/NativeSelect';
import { useContext, useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AutoComplete,
  Button,
  Collapse,
  Divider,
  Form,
  Input,
  InputNumber,
  Space,
  Switch,
  message,
} from 'antd';
import Select, { MobileChoiceContext } from '@/components/form/FormSelect';
import { SyncOutlined } from '@ant-design/icons';
import { useFormContext, useWatch } from 'react-hook-form';

import { selectTagRender } from '@/components/form';
import { FormField } from '@/components/form/rhf';
import InboundSubsectionLinks from '@/pages/inbounds/InboundSubsectionLinks';
import { useNodeCertificates } from '@/api/queries/useNodeCertificates';

export function useTuicCertificate() {
  const { t } = useTranslation();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { control, setValue } = useFormContext();

  const sni = (useWatch({ control, name: 'settings.server.sni' }) ?? '') as string;
  const certificate = (useWatch({ control, name: 'settings.server.certificate' }) ?? '') as string;
  const privateKey = (useWatch({ control, name: 'settings.server.private_key' }) ?? '') as string;
  const nodeId = useWatch({ control, name: 'nodeId' }) as number | null | undefined;
  const managed = useNodeCertificates(nodeId);
  const managedOptions = (managed.data ?? []).flatMap(({ domain, path, ip, source }) => path
    ? [{ value: path, domain, label: ip
      ? `${domain} · ${t(source === 'panel-ip' ? 'velaCertificates.loginIP' : 'velaCertificates.ip')}`
      : domain }] : []);
  const selectedManaged = managedOptions.find(({ value }) => value === certificate && value === privateKey)?.value;
  const useManaged = (value: string) => {
    const chosen = managedOptions.find((entry) => entry.value === value);
    if (!chosen) return;
    setValue('settings.server.sni', chosen.domain, { shouldDirty: true });
    setValue('settings.server.certificate', chosen.value, { shouldDirty: true });
    setValue('settings.server.private_key', chosen.value, { shouldDirty: true });
  };

  const autofillFromSni = () => {
    const cleanSni = (sni || '').trim();
    if (!cleanSni) {
      messageApi.warning(t('pages.xray.tuic.sniRequired'));
      return;
    }
    setValue('settings.server.certificate', `/root/cert/${cleanSni}/fullchain.pem`);
    setValue('settings.server.private_key', `/root/cert/${cleanSni}/privkey.pem`);
  };

  const certOptions = sni
    ? [
        { value: `/root/cert/${sni}/fullchain.pem` },
        { value: `/etc/letsencrypt/live/${sni}/fullchain.pem` },
        { value: '/root/cert.pem' },
      ]
    : [{ value: '/root/cert.pem' }];

  const keyOptions = sni
    ? [
        { value: `/root/cert/${sni}/privkey.pem` },
        { value: `/etc/letsencrypt/live/${sni}/privkey.pem` },
        { value: '/root/privkey.pem' },
      ]
    : [{ value: '/root/privkey.pem' }];

  const clearCertificate = () => {
    setValue('settings.server.certificate', '');
    setValue('settings.server.private_key', '');
  };

  return {
    messageContextHolder, sni, certificate, privateKey, certOptions, keyOptions,
    autofillFromSni, clearCertificate, managedOptions, selectedManaged, useManaged,
  };
}

export default function TuicFields() {
  const { t } = useTranslation();
  const mobile = useContext(MobileChoiceContext);
  const uid = useId();
  const { setValue } = useFormContext();
  const {
    messageContextHolder, sni, certificate, privateKey, certOptions, keyOptions,
    autofillFromSni, clearCertificate, managedOptions, selectedManaged, useManaged,
  } = useTuicCertificate();

  const advancedItems = [
    {
      key: 'advanced',
      label: t('pages.inbounds.advancedTitle'),
      children: (
        <>
          <FormField
            name={['settings', 'server', 'zero_rtt_handshake']}
            label={t('pages.xray.tuic.zeroRttHandshake')}
            valueProp="checked"
          >
            <Switch />
          </FormField>

          <FormField
            name={['settings', 'server', 'log_level']}
            label={t('pages.xray.tuic.logLevel')}
            tooltip={t('pages.xray.tuic.logLevelHint')}
          >
            <NativeSelect
              options={[
                { label: 'Info', value: 'info' },
                { label: 'Warn', value: 'warn' },
                { label: 'Error', value: 'error' },
                { label: 'Debug', value: 'debug' },
              ]}
            />
          </FormField>

          <FormField
            name={['settings', 'server', 'max_idle_time']}
            label={t('pages.xray.tuic.maxIdleTime')}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </FormField>

          <FormField
            name={['settings', 'server', 'authentication_timeout']}
            label={t('pages.xray.tuic.authTimeout')}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </FormField>

          <FormField
            name={['settings', 'server', 'max_udp_relay_packet_size']}
            label={t('pages.xray.tuic.maxUdpRelayPacketSize')}
          >
            <InputNumber min={1} max={65245} style={{ width: '100%' }} />
          </FormField>
        </>
      ),
    },
  ];

  return (
    <>
      {messageContextHolder}
      {managedOptions.length > 0 && <Form.Item label={t('pages.certificates.select')}>
        <NativeSelect aria-label={t('pages.certificates.select')} options={managedOptions}
          value={selectedManaged} placeholder={t('pages.certificates.select')} onChange={useManaged} />
      </Form.Item>}
      <Form.Item htmlFor={`${uid}-certificate`} label={t('pages.inbounds.publicKey')}>
        <AutoComplete
          id={`${uid}-certificate`}
          value={certificate}
          options={certOptions}
          onChange={(v) => setValue('settings.server.certificate', v)}
          placeholder="/root/cert.pem"
        />
      </Form.Item>

      <Form.Item htmlFor={`${uid}-privateKey`} label={t('pages.inbounds.privatekey')}>
        <AutoComplete
          id={`${uid}-privateKey`}
          value={privateKey}
          options={keyOptions}
          onChange={(v) => setValue('settings.server.private_key', v)}
          placeholder="/root/privkey.pem"
        />
      </Form.Item>

      <Form.Item className="vela-inbound-inline-actions" label=" ">
        <Space wrap style={{ display: 'flex', flexWrap: 'wrap', width: '100%' }}>
          <Button icon={<SyncOutlined aria-hidden />} onClick={autofillFromSni}>
            {t('pages.inbounds.form.autoFill')}
          </Button>
          <Button
            danger
            onClick={clearCertificate}
          >
            {t('clear')}
          </Button>
        </Space>
      </Form.Item>

      <FormField
        name={['settings', 'server', 'congestion_control']}
        label={t('pages.xray.tuic.congestionControl')}
        tooltip={t('pages.xray.tuic.congestionControlHint')}
      >
        <NativeSelect
          options={[
            { label: 'BBR', value: 'bbr' },
            { label: 'CUBIC', value: 'cubic' },
            { label: 'New Reno', value: 'new_reno' },
          ]}
        />
      </FormField>

      <FormField name={['settings', 'server', 'alpn']} label={t('pages.xray.tuic.alpn')}>
        <Select
          mode="tags"
          tagRender={selectTagRender}
          tokenSeparators={[',']}
          options={[
            { label: 'h3', value: 'h3' },
            { label: 'spdy/3.1', value: 'spdy/3.1' },
          ]}
        />
      </FormField>

      <Divider titlePlacement="start">{t('pages.xray.tuic.profileOptions')}</Divider>

      <Form.Item
        htmlFor={`${uid}-sni`}
        label={t('pages.xray.tuic.sni')}
        tooltip={t('pages.xray.tuic.sniHint')}
      >
        <Input
          id={`${uid}-sni`}
          aria-describedby={`${uid}-sni-hint`}
          value={sni}
          placeholder="example.com"
          onChange={(e) => setValue('settings.server.sni', e.target.value)}
        />
        <span id={`${uid}-sni-hint`} hidden>
          {t('pages.xray.tuic.sniHint')}
        </span>
      </Form.Item>

      <FormField
        name={['settings', 'server', 'udp_relay_mode']}
        label={t('pages.xray.tuic.udpRelayMode')}
        tooltip={t('pages.xray.tuic.udpRelayModeHint')}
      >
        <NativeSelect
          options={[
            { label: 'Native (Recommended)', value: 'native' },
            { label: 'QUIC', value: 'quic' },
          ]}
        />
      </FormField>

      {mobile ? (
        <InboundSubsectionLinks sections={advancedItems} formFields />
      ) : (
        <Collapse style={{ marginTop: 16, marginBottom: 8 }} items={advancedItems} />
      )}
    </>
  );
}

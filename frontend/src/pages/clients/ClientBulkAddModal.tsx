import ClientTaskModal, { ClientTaskScope } from '@/components/clients/ClientTaskModal';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { useClientDetail } from '@/components/clients/useClientDetail';
import { useContext, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AutoComplete,
  Button,
  Form,
  Input,
  InputNumber,
  Space,
  Switch,
  Tooltip,
  message,
} from 'antd';
import Select from '@/components/form/FormSelect';
import { ControlOutlined, InboxOutlined, MailOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { FormProvider, useForm, useWatch } from 'react-hook-form';

import { RandomUtil, SizeFormatter } from '@/utils';
import { formatInboundLabel } from '@/lib/inbounds/label';
import { TLS_FLOW_CONTROL, TRAFFIC_RESETS } from '@/schemas/primitives';
import { DateTimePicker, SelectAllClearButtons, selectTagRender } from '@/components/form';
import { FormField } from '@/components/form/rhf';
import { useClients, type InboundOption } from '@/hooks/useClients';
import { useFail2banStatusQuery, getLimitIpNotice } from '@/api/queries/useFail2banStatusQuery';
import ClientRenewalFields from './ClientRenewalFields';
import ClientInboundChoices from './ClientInboundChoices';
import { ClientBulkAddFormSchema, type ClientBulkAddFormValues } from '@/schemas/client';

const FLOW_OPTIONS = Object.values(TLS_FLOW_CONTROL);

const MULTI_CLIENT_PROTOCOLS = new Set([
  'shadowsocks',
  'vless',
  'vmess',
  'trojan',
  'hysteria',
  'wireguard',
  'amneziawg',
  'tuic',
  'masque',
]);

const EMPTY: ClientBulkAddFormValues = {
  emailMethod: 0,
  firstNum: 1,
  lastNum: 1,
  emailPrefix: '',
  emailPostfix: '',
  quantity: 1,
  subId: '',
  group: '',
  comment: '',
  flow: '',
  limitIp: 0,
  limitHwid: 0,
  totalGB: 0,
  expiryTime: 0,
  reset: 0,
  resetDay: 0,
  resetWeekday: 0,
  resetMax: 0,
  trafficReset: 'never' as const,
  trafficResetDay: 1,
  inboundIds: [],
};

interface ClientBulkAddModalProps {
  open: boolean;
  inbounds: InboundOption[];
  groups?: string[];
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}

export default function ClientBulkAddModal({
  open,
  inbounds,
  groups = [],
  onOpenChange,
  onSaved,
}: ClientBulkAddModalProps) {
  const { t } = useTranslation();
  const mobile = useContext(ClientTaskScope);
  const section = useClientDetail('bulkAdd');
  const uid = useId();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { bulkCreate } = useClients({ list: false });

  const methods = useForm<ClientBulkAddFormValues>({ defaultValues: EMPTY });
  const inboundIds = useWatch({ control: methods.control, name: 'inboundIds' });
  const emailMethod = useWatch({ control: methods.control, name: 'emailMethod' });
  const firstNum = useWatch({ control: methods.control, name: 'firstNum' });
  const flow = useWatch({ control: methods.control, name: 'flow' });
  const expiryTime = useWatch({ control: methods.control, name: 'expiryTime' });
  const subId = useWatch({ control: methods.control, name: 'subId' });
  const limitIp = useWatch({ control: methods.control, name: 'limitIp' });
  const trafficReset = useWatch({ control: methods.control, name: 'trafficReset' });
  const [delayedStart, setDelayedStart] = useState(false);
  const [saving, setSaving] = useState(false);
  const fail2ban = useFail2banStatusQuery();
  const limitIpDisabled = !fail2ban.usable;
  const limitIpNotice = getLimitIpNotice(fail2ban, t);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      methods.reset(EMPTY);
      setDelayedStart(false);
    }
  }

  const flowCapableIds = useMemo(() => {
    const ids = new Set<number>();
    for (const row of inbounds || []) {
      if (row?.tlsFlowCapable) ids.add(row.id);
    }
    return ids;
  }, [inbounds]);

  const showFlow = useMemo(
    () => (inboundIds || []).some((id) => flowCapableIds.has(id)),
    [inboundIds, flowCapableIds],
  );

  const ss2022Method = useMemo(() => {
    for (const id of inboundIds || []) {
      const ib = (inbounds || []).find((row) => row.id === id);
      const method = ib?.ssMethod;
      if (method && method.substring(0, 4) === '2022') return method;
    }
    return '';
  }, [inboundIds, inbounds]);

  useEffect(() => {
    if (!showFlow && flow) {
      methods.setValue('flow', '');
    }
  }, [showFlow, flow, methods]);

  const inboundOptions = useMemo(
    () =>
      (inbounds || [])
        .filter((ib) => MULTI_CLIENT_PROTOCOLS.has(ib.protocol || ''))
        .map((ib) => ({
          label: formatInboundLabel(ib.tag, ib.remark),
          value: ib.id,
        })),
    [inbounds],
  );

  const expiryDate = useMemo<Dayjs | null>(
    () => (expiryTime > 0 ? dayjs(expiryTime) : null),
    [expiryTime],
  );

  const delayedExpireDays = expiryTime < 0 ? expiryTime / -86400000 : 0;

  function buildEmails(values: ClientBulkAddFormValues): string[] {
    const method = values.emailMethod;
    const out: string[] = [];
    let start: number;
    let end: number;
    if (method > 1) {
      start = values.firstNum;
      end = values.lastNum + 1;
    } else {
      start = 0;
      end = values.quantity;
    }
    const prefix = method > 0 && values.emailPrefix.length > 0 ? values.emailPrefix : '';
    const useNum = method > 1;
    const postfix = method > 2 && values.emailPostfix.length > 0 ? values.emailPostfix : '';
    for (let i = start; i < end; i++) {
      let email = '';
      if (method !== 4) email = RandomUtil.randomLowerAndNum(10);
      email += useNum ? prefix + String(i) + postfix : prefix + postfix;
      out.push(email);
    }
    return out;
  }

  async function submit() {
    const current = methods.getValues();
    const validated = ClientBulkAddFormSchema.safeParse(current);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      messageApi.error(t(issue?.message ?? 'somethingWentWrong'));
      if (mobile && issue?.path[0] === 'inboundIds') section.openDetail('inbounds');
      return;
    }
    const emails = buildEmails(current);
    if (emails.length === 0) return;

    setSaving(true);
    try {
      const payloads = emails.map((email) => ({
        client: {
          email,
          subId: current.subId || RandomUtil.randomLowerAndNum(16),
          id: RandomUtil.randomUUID(),
          password: ss2022Method
            ? RandomUtil.randomShadowsocksPassword(ss2022Method)
            : RandomUtil.randomLowerAndNum(16),
          auth: RandomUtil.randomLowerAndNum(16),
          flow: showFlow ? current.flow || '' : '',
          totalGB: Math.round((current.totalGB || 0) * SizeFormatter.ONE_GB),
          expiryTime: current.expiryTime,
          reset: Number(current.reset) || 0,
          resetDay: Number(current.resetDay) || 0,
          resetWeekday: Number(current.resetWeekday) || 0,
          resetMax: Number(current.resetMax) || 0,
          trafficReset: current.trafficReset || 'never',
          trafficResetDay: Number(current.trafficResetDay) || 1,
          limitIp: Number(current.limitIp) || 0,
          limitHwid: Number(current.limitHwid) || 0,
          group: current.group,
          comment: current.comment,
          enable: true,
        },
        inboundIds: current.inboundIds,
      }));
      const msg = await bulkCreate(payloads);
      const ok = msg?.obj?.created ?? 0;
      const skipped = msg?.obj?.skipped ?? [];
      const failed = skipped.length;
      const firstError = skipped[0]?.reason ?? msg?.msg ?? '';
      if (failed === 0 && msg?.success) {
        messageApi.success(t('pages.clients.toasts.bulkCreated', { count: ok }));
      } else {
        messageApi.warning(
          firstError
            ? `${t('pages.clients.toasts.bulkCreatedMixed', { ok, failed })} — ${firstError}`
            : t('pages.clients.toasts.bulkCreatedMixed', { ok, failed }),
        );
      }
      if (mobile && !msg?.success && ok === 0) return;
      onSaved?.();
      onOpenChange(false);
    } catch {
      messageApi.error(t('somethingWentWrong'));
    } finally {
      setSaving(false);
    }
  }

  const associatedInboundNames = inboundOptions.filter(({ value }) => inboundIds.includes(value))
    .map(({ label }) => label).join('、');
  const inboundField = mobile ? (
    <ClientInboundChoices options={inboundOptions} value={inboundIds} onChange={(next) => {
      methods.setValue('inboundIds', next);
      section.closeDetail();
    }} />
  ) : (
      <Form.Item label={t('pages.clients.attachedInbounds')} required htmlFor={`${uid}-inbounds`}>
        <SelectAllClearButtons
          options={inboundOptions}
          value={inboundIds}
          onChange={(v) => methods.setValue('inboundIds', v)}
        />
        <Select
          id={`${uid}-inbounds`}
          mode="multiple"
          tagRender={selectTagRender}
          value={inboundIds}
          onChange={(v) => methods.setValue('inboundIds', v)}
          options={inboundOptions}
          placeholder={t('pages.clients.selectInbound')}
          showSearch={{
            filterOption: (input, option) =>
              ((option?.label as string) || '').toLowerCase().includes(input.toLowerCase()),
          }}
        />
      </Form.Item>
  );
  const namingFields = (
    <>
      <FormField name="emailMethod" label={t('pages.clients.method')}>
        <Select
          options={[
            { value: 0, label: 'Random' },
            { value: 1, label: 'Random + Prefix' },
            { value: 2, label: 'Random + Prefix + Num' },
            { value: 3, label: 'Random + Prefix + Num + Postfix' },
            { value: 4, label: 'Prefix + Num + Postfix' },
          ]}
        />
      </FormField>

      {emailMethod > 1 && (
        <>
          <FormField
            name="firstNum"
            label={t('pages.clients.first')}
            transform={{ output: (v) => Number(v) || 1 }}
          >
            <InputNumber min={1} />
          </FormField>
          <FormField
            name="lastNum"
            label={t('pages.clients.last')}
            transform={{ output: (v) => Number(v) || 1 }}
          >
            <InputNumber min={firstNum} />
          </FormField>
        </>
      )}
      {emailMethod > 0 && (
        <FormField name="emailPrefix" label={t('pages.clients.prefix')}>
          <Input />
        </FormField>
      )}
      {emailMethod > 2 && (
        <FormField name="emailPostfix" label={t('pages.clients.postfix')}>
          <Input />
        </FormField>
      )}
      {emailMethod < 2 && (
        <FormField
          name="quantity"
          label={t('pages.clients.clientCount')}
          transform={{ output: (v) => Number(v) || 1 }}
        >
          <InputNumber min={1} max={1000} />
        </FormField>
      )}

      <Form.Item label={t('pages.clients.subId')} htmlFor={`${uid}-sub-id`}>
        <Space.Compact style={{ display: 'flex' }}>
          <Input
            id={`${uid}-sub-id`}
            value={subId}
            onChange={(e) => methods.setValue('subId', e.target.value)}
            style={{ flex: 1 }}
          />
          <Button
            aria-label={t('regenerate')}
            icon={<ReloadOutlined aria-hidden />}
            onClick={() => methods.setValue('subId', RandomUtil.randomLowerAndNum(16))}
          />
        </Space.Compact>
      </Form.Item>

      <FormField
        name="group"
        label={t('pages.clients.group')}
        tooltip={t('pages.clients.groupDesc')}
        transform={{ output: (v) => v ?? '' }}
      >
        <AutoComplete
          placeholder={t('pages.clients.groupPlaceholder')}
          options={groups.map((g) => ({ value: g }))}
          allowClear
        />
      </FormField>
    </>
  );
  const hwidField = (
    <>
      <FormField
        name="limitHwid"
        label={t('pages.clients.limitHwid')}
        tooltip={t('pages.clients.limitHwidDesc')}
        transform={{ output: (v) => Number(v) || 0 }}
      >
        <InputNumber min={0} />
      </FormField>
    </>
  );
  const otherFields = (
    <>
      <FormField name="comment" label={t('comment')}>
        <Input />
      </FormField>

      {showFlow && (
        <FormField name="flow" label={t('pages.clients.flow')}>
          <Select
            style={{ width: 220 }}
            options={[
              { value: '', label: t('none') },
              ...FLOW_OPTIONS.map((k) => ({ value: k, label: k })),
            ]}
          />
        </FormField>
      )}
    </>
  );
  const ipLimitHintId = `${uid}-limit-ip-hint`;
  const ipLimitControl = (
    <InputNumber
      id={`${uid}-limit-ip`}
      aria-describedby={mobile ? ipLimitHintId : undefined}
      value={limitIp}
      min={0}
      disabled={limitIpDisabled}
      style={!mobile && limitIpDisabled ? { pointerEvents: 'none' } : undefined}
      onChange={(v) => methods.setValue('limitIp', Number(v) || 0)}
    />
  );
  const limitsFields = (
    <>
      <Form.Item
        label={t('pages.clients.limitIp')}
        htmlFor={`${uid}-limit-ip`}
        extra={mobile ? (
          <span id={ipLimitHintId} className="vela-client-ip-limit-note" role={limitIpNotice ? 'status' : undefined}>
            {limitIpNotice || t('pages.clients.limitIpDesc')}
          </span>
        ) : undefined}
      >
        {mobile ? ipLimitControl : (
          <Tooltip title={limitIpNotice || undefined}>
            <span style={{ display: 'inline-flex' }}>{ipLimitControl}</span>
          </Tooltip>
        )}
      </Form.Item>

      <FormField
        name="totalGB"
        label={t('pages.clients.totalGB')}
        tooltip={t('pages.clients.totalGBDesc')}
        transform={{ input: (v) => v === 0 ? null : v, output: (v) => Number(v) || 0 }}
      >
        <InputNumber min={0} step={1} placeholder="0" />
      </FormField>

      <Form.Item label={t('pages.clients.delayedStart')} htmlFor={`${uid}-delayed-start`}>
        <Switch
          id={`${uid}-delayed-start`}
          checked={delayedStart}
          onClick={() => {
            setDelayedStart(!delayedStart);
            methods.setValue('expiryTime', 0);
          }}
        />
      </Form.Item>

      {delayedStart ? (
        <Form.Item label={t('pages.clients.expireDays')} htmlFor={`${uid}-expire-days`}>
          <InputNumber
            id={`${uid}-expire-days`}
            value={delayedExpireDays}
            min={0}
            onChange={(v) => methods.setValue('expiryTime', -86400000 * (Number(v) || 0))}
          />
        </Form.Item>
      ) : (
        <Form.Item label={t('pages.inbounds.expireDate')} htmlFor={`${uid}-expiry`}>
          <DateTimePicker
            id={`${uid}-expiry`}
            nativeOnMobile
            value={expiryDate}
            onChange={(next) => methods.setValue('expiryTime', next ? next.valueOf() : 0)}
          />
        </Form.Item>
      )}

      <ClientRenewalFields
        active={open}
        delayedStart={delayedStart}
        expiryTime={expiryTime}
        bulk
        setExpiry={(expiry) => methods.setValue('expiryTime', expiry)}
      />

      <FormField name="trafficReset" label={t('pages.inbounds.periodicTrafficResetTitle')}>
        <Select
          presentation="sheet"
          options={TRAFFIC_RESETS.map((r) => ({
            value: r,
            label: t(`pages.inbounds.periodicTrafficReset.${r}`),
          }))}
        />
      </FormField>

      {trafficReset === 'monthly' && (
        <FormField
          name="trafficResetDay"
          label={t('pages.inbounds.periodicTrafficResetDay')}
          transform={{ output: (v) => Number(v) || 1 }}
        >
          <InputNumber min={1} max={31} />
        </FormField>
      )}
    </>
  );
  const sections = [
    {
      key: 'inbounds',
      label: t('pages.clients.attachedInbounds'),
      icon: <InboxOutlined />,
      content: inboundField,
    },
    {
      key: 'identity',
      label: t('pages.clients.tabBasics'),
      icon: <MailOutlined />,
      content: (
        <>
          {namingFields}
          {otherFields}
        </>
      ),
    },
    {
      key: 'limits',
      label: t('pages.clients.bulkAdjustSettings'),
      icon: <ControlOutlined />,
      content: (
        <>
          {hwidField}
          {limitsFields}
        </>
      ),
    },
  ];
  const currentSection = sections.find(({ key }) => key === section.detail);

  return (
    <>
      {messageContextHolder}
      <ClientTaskModal
        open={open}
        title={mobile && currentSection ? currentSection.label : t('pages.clients.bulk')}
        okText={t(mobile && currentSection ? 'done' : 'create')}
        cancelText={t('close')}
        confirmLoading={saving}
        mask={{ closable: false }}
        width={640}
        onOk={mobile && currentSection?.key === 'inbounds' ? undefined : mobile && currentSection ? section.closeDetail : submit}
        onCancel={
          mobile && section.detail !== null ? section.closeDetail : () => onOpenChange(false)
        }
        scrollKey={mobile ? (section.detail ?? 'bulk-add') : undefined}
      >
        <FormProvider {...methods}>
          <Form
            colon={false}
            layout={mobile ? 'vertical' : 'horizontal'}
            labelCol={{ sm: { span: 8 } }}
            wrapperCol={{ sm: { span: 14 } }}
          >
            {mobile ? (
              currentSection ? (
                <div data-client-bulk-add={currentSection.key}>{currentSection.content}</div>
              ) : (
                <div data-client-bulk-add="directory">
                  <ClientMobileGroup>
                    {sections.map(({ key, label, icon }) => (
                      <ClientMobileEntry
                        key={key}
                        icon={icon}
                        detail={key === 'inbounds' ? associatedInboundNames : undefined}
                        onClick={() => section.openDetail(key)}
                      >
                        {label}
                      </ClientMobileEntry>
                    ))}
                  </ClientMobileGroup>
                </div>
              )
            ) : (
              <>
                {inboundField}
                {namingFields}
                {hwidField}
                {otherFields}
                {limitsFields}
              </>
            )}
          </Form>
        </FormProvider>
      </ClientTaskModal>
    </>
  );
}

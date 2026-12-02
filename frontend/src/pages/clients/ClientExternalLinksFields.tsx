import { Button, Input, Switch, Tooltip, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useContext, type ReactNode } from 'react';
import { Controller, useFieldArray, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { DateTimePicker } from '@/components/form';
import { FormField, rhfZodValidateAsync } from '@/components/form/rhf';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { ClientTaskScope } from '@/components/clients/ClientTaskModal';
import { resolveExternalLinkExpiry } from '@/lib/clients/external-link';
import {
  ExternalShareLinkValueSchema,
  ExternalSubscriptionValueSchema,
  type ExternalLinksFormValues,
} from '@/schemas/external-link';

function ExternalLinkCard({ mobile, children }: { mobile: boolean; children: ReactNode }) {
  if (mobile) return <ClientMobileGroup><div className="vela-client-external-link">{children}</div></ClientMobileGroup>;
  return <div className="external-link-card">{children}</div>;
}

export default function ClientExternalLinksFields({
  clientExpiry = 0,
  showFetchStatus = true,
}: {
  clientExpiry?: number;
  showFetchStatus?: boolean;
}) {
  const { t } = useTranslation();
  const mobile = useContext(ClientTaskScope);
  const { control } = useFormContext<ExternalLinksFormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'externalLinks' });

  return (
    <>
      {(['link', 'subscription'] as const).map((kind) => {
        const rows = fields
          .map((field, index) => ({ field, index }))
          .filter(({ field }) => field.kind === kind);
        const addLabel = t(kind === 'link' ? 'pages.clients.addExternalLink' : 'pages.clients.addExternalSubscription');
        const add = () => append({
          kind, value: '', remark: '', enable: true, expiryTime: 0, namePrefix: '',
          lastFetchAt: 0, lastFetchError: '',
        });
        return (
          <div key={kind} className={mobile ? 'vela-client-mobile-stack' : undefined} style={{ marginBottom: kind === 'link' ? (mobile ? 12 : 24) : 0 }}>
            {mobile ? (
              <ClientMobileGroup><ClientMobileEntry next={false} icon={<PlusOutlined />} onClick={add}>{addLabel}</ClientMobileEntry></ClientMobileGroup>
            ) : (
              <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={add}>{addLabel}</Button>
            )}
            <div className={mobile ? 'vela-client-mobile-stack' : undefined} style={mobile ? undefined : { marginTop: 12 }}>
              {rows.length === 0 ? (
                <Typography.Text type="secondary">
                  {t(
                    kind === 'link'
                      ? 'pages.clients.noExternalLinks'
                      : 'pages.clients.noExternalSubscriptions',
                  )}
                </Typography.Text>
              ) : (
                rows.map(({ field, index }) => (
                  <ExternalLinkCard key={field.id} mobile={mobile}>
                    <div className="external-link-row">
                      <div className="external-link-enable">
                        <FormField
                          name={`externalLinks.${index}.enable`}
                          valueProp="checked"
                          noStyle
                        >
                          <Switch size="small" aria-label={t('enable')} />
                        </FormField>
                        <span>{t('enable')}</span>
                      </div>
                      <FormField
                        name={`externalLinks.${index}.value`}
                        style={{ flex: 1, minWidth: 0, marginBottom: 0 }}
                        rules={{
                          validate: rhfZodValidateAsync(
                            kind === 'link'
                              ? ExternalShareLinkValueSchema
                              : ExternalSubscriptionValueSchema,
                          ),
                        }}
                      >
                        <Input
                          aria-label={
                            kind === 'link'
                              ? 'vless:// · vmess:// · trojan:// · ss:// · hysteria2:// · wireguard://'
                              : 'https://provider.example/sub/…'
                          }
                          placeholder={
                            kind === 'link'
                              ? 'vless:// · vmess:// · trojan:// · ss:// · hysteria2:// · wireguard://'
                              : 'https://provider.example/sub/…'
                          }
                        />
                      </FormField>
                      {!mobile && <Tooltip title={t('delete')}>
                        <Button
                          aria-label={t('delete')}
                          danger
                          icon={<DeleteOutlined aria-hidden />}
                          onClick={() => remove(index)}
                        />
                      </Tooltip>}
                    </div>
                    <div
                      className={`external-link-details ${kind === 'link' ? 'two-cols' : 'three-cols'}`}
                    >
                      <FormField name={`externalLinks.${index}.remark`} noStyle>
                        <Input aria-label={t('remark')} placeholder={t('remark')} />
                      </FormField>
                      {kind === 'subscription' && (
                        <FormField name={`externalLinks.${index}.namePrefix`} noStyle>
                          <Input
                            aria-label={t('pages.clients.namePrefix')}
                            placeholder={t('pages.clients.namePrefix')}
                          />
                        </FormField>
                      )}
                      <Controller
                        control={control}
                        name={`externalLinks.${index}.expiryTime`}
                        render={({ field: expiryField }) => {
                          const displayed = resolveExternalLinkExpiry(
                            expiryField.value,
                            clientExpiry,
                          );
                          return (
                            <DateTimePicker
                              aria-label={t('pages.clients.expiryTime')}
                              nativeOnMobile
                              value={displayed > 0 ? dayjs(displayed) : null}
                              onChange={(value) =>
                                expiryField.onChange(value ? value.valueOf() : 0)
                              }
                              placeholder={t('pages.inbounds.leaveBlankToNeverExpire')}
                              allowClear={Number(expiryField.value) > 0}
                              maxDate={clientExpiry > 0 ? dayjs(clientExpiry) : undefined}
                            />
                          );
                        }}
                      />
                    </div>
                    {kind === 'subscription' && showFetchStatus && (
                      <Typography.Text
                        type={field.lastFetchError ? 'danger' : 'secondary'}
                        className="external-link-fetch-status"
                      >
                        {field.lastFetchError
                          ? `${t('pages.clients.lastFetchError')}: ${field.lastFetchError}`
                          : field.lastFetchAt > 0
                            ? `${t('pages.clients.lastFetchAt')}: ${dayjs(field.lastFetchAt).format('YYYY-MM-DD HH:mm:ss')}`
                            : t('pages.clients.neverFetched')}
                      </Typography.Text>
                    )}
                    {mobile && <div className="vela-client-mobile-link-tools">
                      <Button danger icon={<DeleteOutlined aria-hidden />} onClick={() => remove(index)}>{t('delete')}</Button>
                    </div>}
                  </ExternalLinkCard>
                ))
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

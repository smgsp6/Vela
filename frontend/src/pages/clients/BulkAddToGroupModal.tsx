import { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AutoComplete, Button, Form, Input, Modal, message } from 'antd';
import { FormProvider, useForm, useWatch } from 'react-hook-form';

import { FormField } from '@/components/form/rhf';
import FormSelect from '@/components/form/FormSelect';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import MobilePanelSurface, { MobilePanelPageContext } from '@/components/MobilePanelSurface';
import ClientTaskModal, { ClientTaskScope } from '@/components/clients/ClientTaskModal';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { CheckOutlined } from '@ant-design/icons';

type GroupFormValues = { group: string };

const EMPTY: GroupFormValues = { group: '' };

interface BulkAddToGroupModalProps {
  open: boolean;
  count: number;
  groups: string[];
  mobileRootClassName?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (group: string) => Promise<{ affected?: number } | null>;
}

export default function BulkAddToGroupModal({
  open,
  count,
  groups,
  mobileRootClassName,
  onOpenChange,
  onSubmit,
}: BulkAddToGroupModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const page = useContext(MobilePanelPageContext);
  const clientTask = useContext(ClientTaskScope);
  const useMobileDialog = isMobile && Boolean(mobileRootClassName);
  const [messageApi, messageContextHolder] = message.useMessage();
  const [submitting, setSubmitting] = useState(false);
  const methods = useForm<GroupFormValues>({ defaultValues: EMPTY });
  const group = useWatch({ control: methods.control, name: 'group' });

  useEffect(() => {
    if (open) methods.reset(EMPTY);
  }, [open, methods]);

  async function submit() {
    const next = (methods.getValues().group ?? '').trim();
    if (!next) return;
    setSubmitting(true);
    try {
      const result = await onSubmit(next);
      if (result) {
        const affected = result.affected ?? 0;
        messageApi.success(
          t('pages.clients.addToGroupSuccessToast', { count: affected, group: next }),
        );
        onOpenChange(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const title = t('pages.clients.addToGroupTitle', { count });
  const close = () => onOpenChange(false);
  const disabled = !(group ?? '').trim();
  if (clientTask) {
    return (
      <>
        {messageContextHolder}
        <ClientTaskModal open={open} title={title} onCancel={close} onOk={submit} okText={t('add')}
          confirmLoading={submitting} okButtonProps={{ disabled }}>
          <div className="vela-client-mobile-stack" data-client-bulk-group>
            <label className="vela-client-choice-search">
              <input aria-label={t('pages.clients.groupName')} placeholder={t('pages.clients.groupName')}
                value={group ?? ''} onChange={(event) => methods.setValue('group', event.currentTarget.value)} />
            </label>
            {groups.length > 0 && (
              <ClientMobileGroup title={t('pages.clients.group')}>
                {groups.map((value) => (
                  <ClientMobileEntry key={value} next={false} pressed={value === group}
                    endIcon={value === group && <CheckOutlined />} onClick={() => methods.setValue('group', value)}>
                    {value}
                  </ClientMobileEntry>
                ))}
              </ClientMobileGroup>
            )}
          </div>
        </ClientTaskModal>
      </>
    );
  }

  const fields = (
    <FormProvider {...methods}>
      <Form layout="vertical">
        <FormField
          name="group"
          label={t('pages.clients.group')}
          tooltip={t('pages.clients.addToGroupTooltip')}
          transform={{ output: (v) => v ?? '' }}
        >
          {useMobileDialog ? (
            <Input placeholder={t('pages.clients.groupName')} allowClear />
          ) : (
            <AutoComplete
              placeholder={t('pages.clients.groupName')}
              options={groups.map((g) => ({ value: g }))}
              allowClear
              autoFocus
            />
          )}
        </FormField>
        {useMobileDialog && groups.length > 0 && (
          <FormSelect
            aria-label={t('pages.clients.group')}
            placeholder={t('pages.clients.group')}
            value={groups.includes(group) ? group : undefined}
            onChange={(value: string) => methods.setValue('group', value)}
            options={groups.map((value) => ({ value, label: value }))}
          />
        )}
      </Form>
    </FormProvider>
  );

  return (
    <>
      {messageContextHolder}
      {useMobileDialog ? (
        open && (
          <MobilePanelSurface
            className={mobileRootClassName}
            mode="sheet"
            title={title}
            onClose={close}
            footer={
              <>
                {!page && <Button onClick={close}>{t('cancel')}</Button>}
                <Button type="primary" disabled={disabled} loading={submitting} onClick={submit}>
                  {t('add')}
                </Button>
              </>
            }
          >
            {fields}
          </MobilePanelSurface>
        )
      ) : (
        <Modal
          open={open}
          title={title}
          okText={t('add')}
          cancelText={t('cancel')}
          confirmLoading={submitting}
          okButtonProps={{ disabled }}
          onCancel={close}
          onOk={submit}
          destroyOnHidden
        >
          {fields}
        </Modal>
      )}
    </>
  );
}

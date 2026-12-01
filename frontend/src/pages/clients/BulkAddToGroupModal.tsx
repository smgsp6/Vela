import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AutoComplete, Form, Input, Modal, message } from 'antd';
import { FormProvider, useForm, useWatch } from 'react-hook-form';

import { FormField } from '@/components/form/rhf';
import FormSelect from '@/components/form/FormSelect';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { registerTelegramBackAction } from '@/utils/telegramViewport';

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
  const useMobileDialog = isMobile && Boolean(mobileRootClassName);
  const [messageApi, messageContextHolder] = message.useMessage();
  const [submitting, setSubmitting] = useState(false);
  const methods = useForm<GroupFormValues>({ defaultValues: EMPTY });
  const group = useWatch({ control: methods.control, name: 'group' });

  useEffect(() => {
    if (open) methods.reset(EMPTY);
  }, [open, methods]);

  useEffect(() => {
    if (!open || !useMobileDialog) return;
    return registerTelegramBackAction(() => {
      if (!dismissMobileKeyboard()) onOpenChange(false);
    }, 2);
  }, [open, useMobileDialog, onOpenChange]);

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

  return (
    <>
      {messageContextHolder}
      <Modal
        open={open}
        rootClassName={useMobileDialog ? mobileRootClassName : undefined}
        title={t('pages.clients.addToGroupTitle', { count })}
        okText={t('add')}
        cancelText={t('cancel')}
        confirmLoading={submitting}
        okButtonProps={{ disabled: !(group ?? '').trim() }}
        onCancel={() => onOpenChange(false)}
        onOk={submit}
        destroyOnHidden
      >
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
      </Modal>
    </>
  );
}

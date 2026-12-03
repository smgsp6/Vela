import { LoadingOutlined } from '@ant-design/icons';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModalFuncProps } from 'antd';
import type { HookAPI as ModalHookAPI } from 'antd/es/modal/useModal';
import type { MessageInstance } from 'antd/es/message/interface';

import MobilePanelSurface from '@/components/MobilePanelSurface';

export interface InboundConfirmation {
  title: ReactNode;
  content?: ReactNode;
  okText: ReactNode;
  cancelText: ReactNode;
  okType?: 'danger';
  okButtonProps?: ModalFuncProps['okButtonProps'];
  onOk: () => void | Promise<void>;
  onCancel?: () => void;
}

export function useInboundConfirmation(mobile: boolean, modal: ModalHookAPI, messageApi: MessageInstance, telegramBack = false) {
  const { t } = useTranslation();
  const [confirmation, setConfirmation] = useState<InboundConfirmation | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const confirm = useCallback((options: InboundConfirmation) => {
    if (mobile) setConfirmation(options);
    else modal.confirm(options);
  }, [mobile, modal]);

  function cancel() {
    if (inFlight.current) return;
    confirmation?.onCancel?.();
    setConfirmation(null);
  }

  async function apply() {
    if (!confirmation || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await confirmation.onOk();
      setConfirmation(null);
    } catch {
      messageApi.error(t('somethingWentWrong'));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const dialog = mobile && confirmation && (
    <MobilePanelSurface mode="confirm" telegramBack={telegramBack} className="vela-inbound-dialog"
      title={confirmation.title} onClose={cancel} footer={
        <>
          <button type="button" disabled={saving} onClick={cancel}>{confirmation.cancelText}</button>
          <button type="button" data-danger={confirmation.okType === 'danger' || confirmation.okButtonProps?.danger || undefined}
            disabled={saving || confirmation.okButtonProps?.disabled} aria-busy={saving} onClick={apply}>
            {saving && <LoadingOutlined aria-hidden />}
            {confirmation.okText}
          </button>
        </>
      }>
      {confirmation.content}
    </MobilePanelSurface>
  );

  return { confirm, dialog };
}

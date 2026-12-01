import { Modal, type ModalProps } from 'antd';
import { useEffect } from 'react';

import { useMediaQuery } from '@/hooks/useMediaQuery';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { registerTelegramBackAction } from '@/utils/telegramViewport';
import './InboundEditorDialog.css';

type InboundEditorDialogProps = Omit<ModalProps, 'onCancel'> & { onCancel?: () => void };

export default function InboundEditorDialog({ rootClassName, ...props }: InboundEditorDialogProps) {
  const { isMobile } = useMediaQuery();
  const { open, onCancel, keyboard } = props;
  useEffect(() => {
    if (!isMobile || !open || !onCancel || keyboard === false) return;
    return registerTelegramBackAction(() => {
      if (!dismissMobileKeyboard()) onCancel();
    }, 2);
  }, [isMobile, open, onCancel, keyboard]);

  return (
    <Modal
      {...props}
      rootClassName={[rootClassName, isMobile && 'vela-inbound-dialog'].filter(Boolean).join(' ')}
    />
  );
}

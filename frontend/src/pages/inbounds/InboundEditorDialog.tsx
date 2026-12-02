import { Button, Modal, type ModalProps } from 'antd';
import { useTranslation } from 'react-i18next';
import { useContext } from 'react';

import MobilePanelSurface, { MobilePanelPageContext } from '@/components/MobilePanelSurface';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import './InboundEditorDialog.css';

type InboundEditorDialogProps = Omit<ModalProps, 'onCancel'> & { onCancel?: () => void };

export default function InboundEditorDialog({ rootClassName, ...props }: InboundEditorDialogProps) {
  const { isMobile } = useMediaQuery();
  const { t } = useTranslation();
  const page = useContext(MobilePanelPageContext);
  if (isMobile && typeof props.footer !== 'function') {
    if (!props.open) return null;
    const footer = props.footer === undefined ? (
      <>
        {!page && (
          <Button {...props.cancelButtonProps} onClick={props.onCancel}>
            {props.cancelText ?? t('cancel')}
          </Button>
        )}
        <Button type="primary" loading={props.confirmLoading} {...props.okButtonProps} onClick={props.onOk}>
          {props.okText ?? t('confirm')}
        </Button>
      </>
    ) : props.footer;

    return (
      <MobilePanelSurface
        mode="screen"
        nestedPage
        className={['vela-inbound-dialog', rootClassName].filter(Boolean).join(' ')}
        title={props.title}
        footer={footer}
        onClose={props.onCancel}
        zIndex={props.zIndex}
      >
        {props.children}
      </MobilePanelSurface>
    );
  }

  return (
    <Modal
      {...props}
      rootClassName={[rootClassName, isMobile && 'vela-inbound-dialog'].filter(Boolean).join(' ')}
    />
  );
}

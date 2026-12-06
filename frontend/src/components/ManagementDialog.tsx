import { useEffect, useEffectEvent, useRef } from 'react';
import { Modal, type ModalProps } from 'antd';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { ManagementPageActions } from '@/components/ManagementMobilePage';

type Props = Omit<ModalProps, 'onOk' | 'onCancel'> & {
  mobileClassName?: string;
  onOk?: () => void | Promise<unknown>;
  onCancel?: () => void;
};

export default function ManagementDialog({ mobileClassName, ...props }: Props) {
  const { isMobile } = useMediaQuery();
  const { t } = useTranslation();
  const wasOpen = useRef(false);
  const afterClose = useEffectEvent(() => props.afterClose?.());

  useEffect(() => {
    if (isMobile && wasOpen.current && !props.open) afterClose();
    wasOpen.current = Boolean(props.open);
  }, [isMobile, props.open]);

  if (!isMobile) return <Modal {...props} />;
  if (!props.open) return null;

  const busy = props.confirmLoading || Boolean(props.okButtonProps?.loading);
  const footer = props.footer !== undefined
    ? (typeof props.footer === 'function' ? null : props.footer)
    : props.onOk && (
      <button type="button" data-danger={props.okType === 'danger' || props.okButtonProps?.danger || undefined}
        disabled={busy || props.okButtonProps?.disabled} aria-busy={busy || undefined}
        onClick={() => { void props.onOk?.(); }}>
        {props.okText ?? t('confirm')}
      </button>
    );

  return (
    <MobilePanelSurface mode="screen" className={['vela-management-task', mobileClassName].filter(Boolean).join(' ')} bottomBack title={props.title}
      onClose={props.onCancel} closeDisabled={busy} footer={footer} zIndex={props.zIndex}>
      <ManagementPageActions value={footer}>
        <div className="vela-management-dialog-content">{props.children}</div>
      </ManagementPageActions>
    </MobilePanelSurface>
  );
}

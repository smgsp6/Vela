import { createContext, useContext } from 'react';
import { Button, Modal, type ModalProps } from 'antd';
import { useTranslation } from 'react-i18next';
import MobilePanelSurface, { MobilePanelPageContext } from '@/components/MobilePanelSurface';

export const ClientTaskScope = createContext(false);

type ClientTaskModalProps = Omit<ModalProps, 'onCancel' | 'onOk'> & {
  onCancel: () => void;
  onOk?: () => void | Promise<void>;
  detail?: boolean;
};

export default function ClientTaskModal({ detail, ...props }: ClientTaskModalProps) {
  const page = useContext(MobilePanelPageContext);
  const clientTask = useContext(ClientTaskScope);
  const { t } = useTranslation();
  if (!page && !(detail && clientTask)) return <Modal {...props} />;
  if (!props.open) return null;

  const submitting = props.confirmLoading || Boolean(props.okButtonProps?.loading);
  const footer = typeof props.footer === 'function' ? null : props.footer ?? (
    props.onOk && <Button loading={submitting} disabled={props.okButtonProps?.disabled}
      onClick={() => { void props.onOk?.(); }}>{props.okText ?? t('confirm')}</Button>
  );

  return (
    <MobilePanelPageContext value={!detail}>
      <MobilePanelSurface mode="screen" title={props.title} onClose={submitting ? undefined : props.onCancel}
        footer={footer} nestedPage={detail} className="vela-client-task-surface">
        <div className="vela-client-task-body">{props.children}</div>
      </MobilePanelSurface>
    </MobilePanelPageContext>
  );
}

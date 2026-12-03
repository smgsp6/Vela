import { createContext, useContext } from 'react';
import { Modal, type ModalProps } from 'antd';
import { useTranslation } from 'react-i18next';
import MobilePanelSurface, { MobilePanelPageContext } from '@/components/MobilePanelSurface';

export const ClientTaskScope = createContext(false);

type ClientTaskModalProps = Omit<ModalProps, 'onCancel' | 'onOk'> & {
  onCancel: () => void;
  onOk?: () => void | Promise<void>;
  detail?: boolean;
  mobileOverlay?: boolean;
  scrollKey?: string;
};

export default function ClientTaskModal({ detail, mobileOverlay, scrollKey, ...props }: ClientTaskModalProps) {
  const page = useContext(MobilePanelPageContext);
  const clientTask = useContext(ClientTaskScope);
  const { t } = useTranslation();
  if (!page && !mobileOverlay && !(detail && clientTask)) return <Modal {...props} />;
  if (!props.open) return null;

  const submitting = props.confirmLoading || Boolean(props.okButtonProps?.loading);
  const footer =
    typeof props.footer === 'function'
      ? null
      : (props.footer ??
        (props.onOk && (
          <button
            type="button"
            data-danger={props.okButtonProps?.danger || undefined}
            aria-busy={submitting || undefined}
            disabled={submitting || props.okButtonProps?.disabled}
            onClick={() => {
              void props.onOk?.();
            }}
          >
            {props.okText ?? t('confirm')}
          </button>
        )));

  return (
    <MobilePanelPageContext value={!detail && !mobileOverlay}>
      <MobilePanelSurface
        mode="screen"
        bottomBack={mobileOverlay}
        title={props.title}
        onClose={submitting ? undefined : props.onCancel}
        footer={footer}
        nestedPage={detail}
        scrollKey={scrollKey}
        className={mobileOverlay ? 'vela-client-task-surface vela-management-task' : 'vela-client-task-surface'}
      >
        <div className="vela-client-task-body">{props.children}</div>
      </MobilePanelSurface>
    </MobilePanelPageContext>
  );
}

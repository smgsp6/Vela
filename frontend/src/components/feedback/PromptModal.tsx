import { useContext, useEffect, useRef, useState } from 'react';
import { Button, Input, Modal } from 'antd';
import type { InputRef } from 'antd';
import { useTranslation } from 'react-i18next';

import JsonEditor from '@/components/form/JsonEditor';
import MobilePanelSurface, { MobilePanelPageContext } from '@/components/MobilePanelSurface';
import { useMediaQuery } from '@/hooks/useMediaQuery';

interface PromptModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  okText?: string;
  type?: 'input' | 'textarea';
  initialValue?: string;
  loading?: boolean;
  json?: boolean;
  mobileRootClassName?: string;
  mobileDescription?: string;
  onConfirm: (value: string) => void;
}

export default function PromptModal({
  open,
  onClose,
  title,
  okText,
  type = 'input',
  initialValue = '',
  loading = false,
  json = false,
  mobileRootClassName,
  mobileDescription,
  onConfirm,
}: PromptModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const page = useContext(MobilePanelPageContext);
  const useMobileDialog = isMobile && Boolean(mobileRootClassName);
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inputRef = useRef<InputRef | null>(null);

  const [openedWith, setOpenedWith] = useState<string | null>(null);
  const openKey = open ? `${type}\u0000${initialValue}` : null;
  if (openKey !== openedWith) {
    setOpenedWith(openKey);
    if (open) setValue(initialValue);
  }

  useEffect(() => {
    if (!open || useMobileDialog) return;
    const id = setTimeout(() => {
      if (type === 'textarea') textareaRef.current?.focus();
      else inputRef.current?.focus();
    }, 50);
    return () => clearTimeout(id);
  }, [open, type, useMobileDialog]);

  function onKeydown(e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (type !== 'textarea' && e.key === 'Enter') {
      e.preventDefault();
      onConfirm(value);
      return;
    }
    if (type === 'textarea' && e.ctrlKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onConfirm(value);
    }
  }

  const field = json ? (
    <JsonEditor
      nativeOnMobile={useMobileDialog}
      label={useMobileDialog ? title : undefined}
      value={value}
      onChange={setValue}
      minHeight="240px"
      maxHeight="60vh"
    />
  ) : type === 'textarea' ? (
    <Input.TextArea
      ref={(el) => {
        textareaRef.current =
          (el as unknown as { resizableTextArea?: { textArea: HTMLTextAreaElement } })
            ?.resizableTextArea?.textArea ?? null;
      }}
      aria-label={title}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      autoSize={{ minRows: 10, maxRows: 20 }}
      onKeyDown={onKeydown}
    />
  ) : (
    <Input
      ref={inputRef}
      aria-label={title}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={onKeydown}
    />
  );

  if (useMobileDialog) {
    if (!open) return null;
    return (
      <MobilePanelSurface
        className={mobileRootClassName}
        mode="screen"
        title={title}
        onClose={onClose}
        footer={
          <>
            {!page && <Button onClick={onClose}>{t('cancel')}</Button>}
            <Button type="primary" loading={loading} disabled={page && !value.trim()} onClick={() => onConfirm(value)}>
              {okText ?? t('confirm')}
            </Button>
          </>
        }
      >
        {mobileDescription && <p className="vela-inbound-task-description">{mobileDescription}</p>}
        {field}
      </MobilePanelSurface>
    );
  }

  return (
    <Modal
      open={open}
      title={title}
      okText={okText ?? t('confirm')}
      cancelText={t('cancel')}
      mask={{ closable: false }}
      confirmLoading={loading}
      onOk={() => onConfirm(value)}
      onCancel={onClose}
      destroyOnHidden
    >
      {field}
    </Modal>
  );
}

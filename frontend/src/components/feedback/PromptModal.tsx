import { useEffect, useRef, useState } from 'react';
import { Input, Modal } from 'antd';
import type { InputRef } from 'antd';
import { useTranslation } from 'react-i18next';

import JsonEditor from '@/components/form/JsonEditor';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { registerTelegramBackAction } from '@/utils/telegramViewport';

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
  onConfirm,
}: PromptModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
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

  useEffect(() => {
    if (!open || !useMobileDialog) return;
    return registerTelegramBackAction(() => {
      if (!dismissMobileKeyboard()) onClose();
    }, 2);
  }, [open, useMobileDialog, onClose]);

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

  return (
    <Modal
      open={open}
      rootClassName={useMobileDialog ? mobileRootClassName : undefined}
      title={title}
      okText={okText ?? t('confirm')}
      cancelText={t('cancel')}
      mask={{ closable: false }}
      confirmLoading={loading}
      onOk={() => onConfirm(value)}
      onCancel={onClose}
      destroyOnHidden
    >
      {json ? (
        <JsonEditor
          nativeOnMobile={useMobileDialog}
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
      )}
    </Modal>
  );
}

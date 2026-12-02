import { useCallback, useId, useState } from 'react';
import { Button, Input, Modal, Tabs, message } from 'antd';
import { CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import JsonEditor from '@/components/form/JsonEditor';
import { NativeSelect } from '@/components/form/NativeSelect';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ClipboardManager, FileManager } from '@/utils';

export interface TextModalTab {
  key: string;
  label: string;
  content: string;
}

interface TextModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  content: string;
  fileName?: string;
  json?: boolean;
  mobileRootClassName?: string;
  tabs?: TextModalTab[];
}

export default function TextModal({
  open,
  onClose,
  title,
  content,
  fileName = '',
  json = false,
  mobileRootClassName,
  tabs,
}: TextModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const useMobileDialog = isMobile && Boolean(mobileRootClassName);
  const [messageApi, messageContextHolder] = message.useMessage();
  const [activeKey, setActiveKey] = useState('');
  const formatId = useId();

  // Reset on the way out so the next open starts on the first tab; activeTab
  // falls back to tabs[0] whenever activeKey no longer matches.
  const close = useCallback(() => {
    setActiveKey('');
    onClose();
  }, [onClose]);

  const activeTab = tabs?.find((tab) => tab.key === activeKey) ?? tabs?.[0];
  const activeContent = activeTab ? activeTab.content : content;

  async function copy() {
    const ok = await ClipboardManager.copyText(activeContent || '');
    if (ok) {
      messageApi.success(t('copied'));
      close();
    }
  }

  function download() {
    if (!fileName) return;
    FileManager.downloadTextFile(activeContent, fileName);
  }

  const footer = (
    <>
      {fileName && (
        <Button icon={useMobileDialog ? undefined : <DownloadOutlined aria-hidden />} onClick={download}>
          {useMobileDialog ? t('download') : fileName}
        </Button>
      )}
      <Button type="primary" icon={useMobileDialog ? undefined : <CopyOutlined aria-hidden />} onClick={copy}>
        {t('copy')}
      </Button>
    </>
  );

  const body = (
    <>
      {tabs && tabs.length > 0 && (
        useMobileDialog ? (
          <div className="vela-mobile-export-format">
            <label htmlFor={formatId}>{t('pages.inbounds.form.type')}</label>
            <NativeSelect
              id={formatId}
              value={activeTab?.key}
              onChange={setActiveKey}
              options={tabs.map(({ key, label }) => ({ value: key, label }))}
            />
          </div>
        ) : (
          <Tabs
            activeKey={activeTab?.key}
            onChange={setActiveKey}
            items={tabs.map((tab) => ({ key: tab.key, label: tab.label }))}
          />
        )
      )}
      {json ? (
        <JsonEditor
          nativeOnMobile={useMobileDialog}
          value={activeContent}
          readOnly
          minHeight="240px"
          maxHeight="60vh"
        />
      ) : useMobileDialog ? (
        <textarea className="vela-native-text-area" aria-label={title} value={activeContent} readOnly rows={1}
          style={{ minHeight: 'min(240px, 32dvh)', maxHeight: '60vh' }} />
      ) : (
        <Input.TextArea
          aria-label={title}
          value={activeContent}
          readOnly
          autoSize={{ minRows: 10, maxRows: 20 }}
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            fontSize: 12,
            overflowY: 'auto',
          }}
        />
      )}
    </>
  );

  return (
    <>
      {messageContextHolder}
      {useMobileDialog ? (
        open && (
          <MobilePanelSurface
            className={mobileRootClassName}
            mode="screen"
            title={title}
            onClose={close}
            footer={footer}
          >
            {body}
          </MobilePanelSurface>
        )
      ) : (
        <Modal open={open} title={title} onCancel={close} destroyOnHidden footer={footer}>
          {body}
        </Modal>
      )}
    </>
  );
}

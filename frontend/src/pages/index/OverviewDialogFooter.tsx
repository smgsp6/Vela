import type { ReactNode } from 'react';
import { LeftOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import '@/components/ManagementMobilePage.css';
import './OverviewDialogFooter.css';

export default function OverviewDialogFooter({
  onBack,
  children,
}: {
  onBack: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  function back() {
    if (dismissMobileKeyboard()) {
      requestTelegramHideKeyboard();
      return;
    }
    onBack();
  }

  return (
    <div className="vela-mobile-bottom-bar vela-managed-footer ov-dialog-rail">
      <button type="button" className="vela-mobile-panel-back"
        onPointerDown={(event) => {
          if (document.documentElement.hasAttribute('data-vela-keyboard')) event.preventDefault();
        }}
        onClick={back}>
        <LeftOutlined aria-hidden />
        {t('appearance.back')}
      </button>
      {children && <div className="ov-dialog-actions">{children}</div>}
    </div>
  );
}

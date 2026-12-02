import { ExclamationCircleOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import MobilePanelSurface from '@/components/MobilePanelSurface';

export default function InboundMobileFailure({
  text, onClose, onRetry,
}: {
  text: string;
  onClose: () => void;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const labels = 'pages.inbounds.form.mobileFeedback';
  return (
    <MobilePanelSurface mode="confirm" telegramBack={false} className="vela-inbound-dialog vela-inbound-failure"
      title={t(onRetry ? labels + '.saveFailed' : 'somethingWentWrong')}
      onClose={onClose} footer={
        <>
          <button type="button" onClick={onClose}>{t(onRetry ? 'close' : 'confirm')}</button>
          {onRetry && <button type="button" data-retry onClick={onRetry}>{t(labels + '.retry')}</button>}
        </>
      }>
      <div className="vela-inbound-failure-message">
        <ExclamationCircleOutlined aria-hidden />
        <p>{text}</p>
      </div>
    </MobilePanelSurface>
  );
}

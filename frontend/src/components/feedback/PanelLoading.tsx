import { useTranslation } from 'react-i18next';

export default function PanelLoading() {
  const { t } = useTranslation();
  return <span className="vela-panel-loading" role="status">{t('loading')}</span>;
}

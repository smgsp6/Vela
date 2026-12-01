import { LeftOutlined } from '@ant-design/icons';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';

export interface PanelBackState {
  panelBackTo: string;
}

export default function PanelBackLink({ to }: { to: string }) {
  const { t } = useTranslation();
  const { state } = useLocation();
  const navigate = useNavigate();
  const hasParentEntry = (state as PanelBackState | null)?.panelBackTo === to;

  return (
    <Link
      to={to}
      replace
      aria-label={t('appearance.back', { defaultValue: 'Back' })}
      onClick={(event) => {
        if (
          !hasParentEntry ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        navigate(-1);
      }}
    >
      <LeftOutlined aria-hidden />
    </Link>
  );
}

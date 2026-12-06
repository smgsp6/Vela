import { LeftOutlined } from '@ant-design/icons';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { serverPath } from '@/routes/serverScope';
import './ServerScopeHeading.css';

export default function ServerScopeHeading({ id, name }: { id: number; name?: string }) {
  const { t } = useTranslation();
  return (
    <header className="vela-server-scope">
      <Link to={serverPath(id)} aria-label={t('appearance.back')}><LeftOutlined aria-hidden /></Link>
      <strong>{name || (id === 0 ? t('velaServers.local') : `#${id}`)}</strong>
    </header>
  );
}

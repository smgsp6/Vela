import { useLayoutEffect, useRef } from 'react';
import { Layout } from 'antd';
import { LogoutOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import PanelAppearance from '@/components/appearance/PanelAppearance';
import { useCommandPalette } from '@/components/command-palette/useCommandPalette';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import type { PanelBackState } from '@/components/PanelBackLink';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { themeModeKey, useTheme } from '@/hooks/useTheme';
import AppSidebar from '@/layouts/AppSidebar';
import { formatPanelVersion } from '@/lib/panel-version';
import { MOBILE_NAV_PATHS, PANEL_ROUTES, type PanelRoute } from '@/routes/panelRoutes';
import { HttpUtil } from '@/utils';
import { isTelegramWebView } from '@/utils/telegramViewport';
import './ManagementPage.css';

const resourcePaths = new Set(['/groups', '/nodes', '/certificates', '/hosts']);
const resourceRoutes = PANEL_ROUTES.filter(({ path }) => resourcePaths.has(path));
const configurationRoutes = PANEL_ROUTES.filter(
  ({ path }) => !MOBILE_NAV_PATHS.includes(path) && !resourcePaths.has(path),
);
const returnState: PanelBackState = { panelBackTo: '/more' };

let managementScrollTop = 0;

export default function ManagementPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isMobile } = useMediaQuery();
  const { mode, cycleTheme } = useTheme();
  const { open: openCommandPalette } = useCommandPalette();
  const scrollArea = useRef<HTMLElement>(null);
  const version = window.X_UI_CUR_VER;
  const label = t('appearance.management', { defaultValue: 'Manage' });

  useLayoutEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = managementScrollTop;
  }, []);

  async function logout() {
    await HttpUtil.post('/logout');
    window.location.href = window.X_UI_BASE_PATH || '/';
  }

  function renderRoute({ path, titleKey, icon: Icon }: PanelRoute) {
    return (
      <Link key={path} className="vela-management-row" to={path} state={returnState}>
        <span className="vela-management-icon" aria-hidden><Icon /></span>
        <span>{t(titleKey)}</span>
        <RightOutlined className="vela-management-chevron" aria-hidden />
      </Link>
    );
  }

  return (
    <Layout className="vela-management-layout">
      {!isMobile && <AppSidebar />}
      <main
        ref={scrollArea}
        className="content-area vela-management-page"
        aria-label={label}
        onScroll={(event) => { managementScrollTop = event.currentTarget.scrollTop; }}
      >
        <div className="vela-management-content">
          <MobileSlideAdd
            variant="management"
            label={t('menu.settings')}
            caption={t('appearance.slideToPanelSettings', { defaultValue: 'Slide to open panel settings' })}
            onAdd={() => navigate('/settings', { state: returnState })}
          />
          <nav className="vela-management-directory" aria-label={label}>
            <div className="vela-management-card">
              {resourceRoutes.map(renderRoute)}
            </div>
            <div className="vela-management-card">
              {configurationRoutes.map(renderRoute)}
              <button
                className="vela-management-row"
                type="button"
                onClick={openCommandPalette}
                aria-haspopup="dialog"
                aria-label={t('commandPalette.title', { defaultValue: 'Command Palette' })}
              >
                <SearchOutlined className="vela-management-icon" aria-hidden />
                <span>{t('search')}</span>
                <RightOutlined className="vela-management-chevron" aria-hidden />
              </button>
            </div>
          </nav>
          <PanelAppearance theme={t(themeModeKey(mode))} onThemeChange={cycleTheme} />
          {!isTelegramWebView() && (
            <div className="vela-management-card">
              <button className="vela-management-row" type="button" onClick={logout}>
                <LogoutOutlined className="vela-management-icon" aria-hidden />
                <span>{t('logout')}</span>
              </button>
            </div>
          )}
          {version && (
            <details className="vela-management-version">
              <summary>Vela</summary>
              <span>{formatPanelVersion(version)}</span>
            </details>
          )}
        </div>
      </main>
    </Layout>
  );
}

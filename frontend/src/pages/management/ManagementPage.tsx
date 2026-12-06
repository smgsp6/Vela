import { useLayoutEffect, useRef } from 'react';
import { Layout } from 'antd';
import { BellOutlined, LogoutOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

import PanelAppearance from '@/components/appearance/PanelAppearance';
import { useCommandPalette } from '@/components/command-palette/useCommandPalette';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import type { PanelBackState } from '@/routes/PanelBackState';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useMenuVisibility } from '@/hooks/useMenuVisibility';
import { themeModeKey, useTheme } from '@/hooks/useTheme';
import AppSidebar from '@/layouts/AppSidebar';
import { formatPanelVersion } from '@/lib/panel-version';
import { MOBILE_NAV_PATHS, PANEL_ROUTES, type PanelRoute } from '@/routes/panelRoutes';
import { HttpUtil } from '@/utils';
import { isTelegramWebView } from '@/utils/telegramViewport';
import { useNoticeCount } from '@/pages/notifications/notificationApi';
import ManagementMenuVisibility from './ManagementMenuVisibility';
import './ManagementPage.css';

const resourcePaths = new Set(['/groups', '/servers', '/nodes', '/certificates', '/hosts']);
const resourceRoutes = PANEL_ROUTES.filter(({ path }) => resourcePaths.has(path));
const configurationRoutes = PANEL_ROUTES.filter(
  ({ path }) => !MOBILE_NAV_PATHS.includes(path) && !resourcePaths.has(path),
);
const returnState: PanelBackState = { panelBackTo: '/more' };

let managementScrollTop = 0;

export default function ManagementPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { isMobile } = useMediaQuery();
  const { isEntryVisible } = useMenuVisibility();
  const { mode, cycleTheme } = useTheme();
  const { open: openCommandPalette } = useCommandPalette();
  const scrollArea = useRef<HTMLElement>(null);
  const version = window.X_UI_CUR_VER;
  const label = t('appearance.management', { defaultValue: 'Manage' });
  const unread = useNoticeCount(true).data?.unread ?? 0;
  const visibleResources = resourceRoutes.filter(({ path, desktopOnly }) =>
    isEntryVisible(path) && !(isMobile && desktopOnly),
  );

  useLayoutEffect(() => {
    const area = scrollArea.current;
    if (!area) return;
    if (hash === '#menu-visibility') {
      area.querySelector('#menu-visibility')?.scrollIntoView({ block: 'nearest' });
    } else {
      area.scrollTop = managementScrollTop;
    }
  }, [hash]);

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
              <Link className="vela-management-row" to="/notifications" state={returnState}>
                <BellOutlined className="vela-management-icon" aria-hidden />
                <span>{t('velaNotifications.inbox')}{unread > 0 && (
                  <small className="vela-management-unread"> {t('velaNotifications.unread', { count: unread })}</small>
                )}</span>
                <RightOutlined className="vela-management-chevron" aria-hidden />
              </Link>
              <Link className="vela-management-row" to="/notifications/settings" state={returnState}>
                <BellOutlined className="vela-management-icon" aria-hidden />
                <span>{t('velaNotifications.settings')}</span>
                <RightOutlined className="vela-management-chevron" aria-hidden />
              </Link>
            </div>
            {visibleResources.length > 0 && (
              <div className="vela-management-card">{visibleResources.map(renderRoute)}</div>
            )}
            <div className="vela-management-card">
              {configurationRoutes.filter(({ path }) => isEntryVisible(path)).map(renderRoute)}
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
          <ManagementMenuVisibility />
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

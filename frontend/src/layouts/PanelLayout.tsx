import { ConfigProvider } from 'antd';
import { ArrowDownOutlined, CheckOutlined, CloseOutlined, SyncOutlined } from '@ant-design/icons';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router';

import { useWebSocketBridge } from '@/api/websocketBridge';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { usePageTitle } from '@/hooks/usePageTitle';
import { MenuVisibilityProvider } from '@/hooks/useMenuVisibility';
import { useMobilePanelGestures } from '@/hooks/useMobilePanelGestures';
import CommandPalette from '@/components/command-palette/CommandPalette';
import VelaBrandHeader from '@/components/VelaBrandHeader';
import { MobilePanelNav } from '@/layouts/AppSidebar';
import {
  CLIENT_TASK_ROUTE,
  INBOUND_EDIT_ROUTE,
  INBOUND_NEW_ROUTE,
  INBOUND_TASK_ROUTE,
  MOBILE_NAV_PATHS,
  preloadMobileTab,
} from '@/routes/panelRoutes';
import { noticeLaunchPath } from '@/pages/notifications/notificationApi';
import NotificationBanner from '@/pages/notifications/NotificationBanner';
import type { PanelBackState } from '@/routes/PanelBackState';
import { isTelegramWebView, markTelegramReady, registerTelegramBackAction } from '@/utils/telegramViewport';

const pullIcons = {
  pull: ArrowDownOutlined,
  release: ArrowDownOutlined,
  loading: SyncOutlined,
  updated: CheckOutlined,
  failed: CloseOutlined,
};

export default function PanelLayout() {
  useWebSocketBridge();
  usePageTitle();
  const { pathname, hash, state } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const pullFeedback = useRef<HTMLDivElement>(null);
  const inboundEdit = useMatch(INBOUND_EDIT_ROUTE);
  const inboundNew = useMatch(INBOUND_NEW_ROUTE);
  const inboundTask = useMatch(INBOUND_TASK_ROUTE);
  const clientTask = useMatch(CLIENT_TASK_ROUTE);
  const phoneSubpage = Boolean(inboundEdit || inboundNew || inboundTask || clientTask);
  const goBack = useCallback(() => {
    if (document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .ant-drawer-open')) return;
    const button = document.querySelector<HTMLButtonElement>(
      '.vela-panel-surface .vela-managed-page > .vela-managed-footer > .vela-mobile-panel-back',
    );
    if (button) {
      button.click();
      return;
    }
    const parent = /^\/notifications\/\d+$/.test(pathname) ? '/notifications' :
      hash && (pathname === '/settings' || pathname === '/xray') ? pathname : '/more';
    if ((state as PanelBackState | null)?.panelBackTo === parent) void navigate(-1);
    else void navigate(parent, { replace: true });
  }, [hash, navigate, pathname, state]);
  const pullStatus = useMobilePanelGestures(pathname, navigate, goBack);
  const PullIcon = pullStatus && pullIcons[pullStatus];

  useLayoutEffect(() => {
    const element = pullFeedback.current;
    const surface = element?.closest<HTMLElement>('.vela-panel-surface');
    if (!element || !surface) return;
    const measure = () => surface.style.setProperty('--vela-panel-pull-height', `${element.offsetHeight}px`);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => {
      observer.disconnect();
      surface.style.removeProperty('--vela-panel-pull-height');
    };
  }, [isMobile]);

  useEffect(() => {
    markTelegramReady();
    const initData = new URLSearchParams(window.location.hash.slice(1)).get('tgWebAppData');
    const launch = initData && noticeLaunchPath(initData);
    if (launch) void navigate(`/${launch}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (!isMobile || phoneSubpage || pathname === '/more' || MOBILE_NAV_PATHS.includes(pathname)) return;
    return registerTelegramBackAction(goBack);
  }, [goBack, phoneSubpage, isMobile, pathname]);

  useEffect(() => {
    if (!window.matchMedia('(max-width: 768px)').matches) return;
    const load = () => MOBILE_NAV_PATHS.forEach(preloadMobileTab);
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(load, { timeout: 1000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(load, 300);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <ConfigProvider
      button={isMobile && pathname !== '/api-docs' ? { autoInsertSpace: false } : undefined}
    >
      <MenuVisibilityProvider>
        <div className="vela-panel-surface">
          {isMobile && <VelaBrandHeader panel />}
          <Outlet />
          {isMobile && !phoneSubpage && <MobilePanelNav />}
          {isMobile && (
            <div className="vela-panel-top-feedback">
              <div className="vela-panel-pull-feedback" ref={pullFeedback}>
                {PullIcon && (
                  <div className="vela-pull-indicator" data-status={pullStatus} role="status">
                    <PullIcon aria-hidden="true" />{t(`velaPullRefresh.${pullStatus}`)}
                  </div>
                )}
              </div>
              {isTelegramWebView() && <NotificationBanner />}
            </div>
          )}
          <CommandPalette />
        </div>
      </MenuVisibilityProvider>
    </ConfigProvider>
  );
}

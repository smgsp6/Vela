import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType, CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Layout, Menu, Tooltip } from 'antd';
import type { MenuProps } from 'antd';
import {
  ApartmentOutlined,
  CloudServerOutlined,
  ClusterOutlined,
  CodeOutlined,
  DatabaseOutlined,
  DiscordOutlined,
  LogoutOutlined,
  MailOutlined,
  MoonOutlined,
  PushpinFilled,
  PushpinOutlined,
  SafetyOutlined,
  SearchOutlined,
  SettingOutlined,
  SunOutlined,
  TelegramFilled,
  WechatOutlined,
} from '@ant-design/icons';

import { HttpUtil } from '@/utils';
import { isTelegramWebView } from '@/utils/telegramViewport';
import { formatPanelVersion } from '@/lib/panel-version';
import { pauseAnimationsUntilLeave, themeModeKey, useTheme } from '@/hooks/useTheme';
import { useAllSettings } from '@/api/queries/useAllSettings';
import { useCommandPalette } from '@/components/command-palette/useCommandPalette';
import { MOBILE_NAV_PATHS, PANEL_ROUTES, preloadMobileTab } from '@/routes/panelRoutes';
import PanelAppearance from '@/components/appearance/PanelAppearance';
import MobileNavIcon from '@/components/MobileNavIcon';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import type { PanelBackState } from '@/components/PanelBackLink';
import './AppSidebar.css';

// The palette listens for Ctrl as well as Cmd, so the chip must not show a
// Mac glyph to the Linux and Windows operators who are most of this panel's.
const SHORTCUT_MODIFIER = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? '⌘' : 'Ctrl';
const LOGOUT_KEY = '__logout__';
const RAIL_WIDTH = 72;
const SIDER_WIDTH = 220;
const SIDEBAR_PINNED_KEY = 'sidebar-pinned';

let hoveredAcrossRemounts = false;
let moreScrollTop = 0;

export function MobilePanelNav() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();

  return (
    <nav className="vela-mobile-nav vela-mobile-bottom-bar" aria-label={t('menu.openMenu')}>
      {PANEL_ROUTES.filter(({ path }) => MOBILE_NAV_PATHS.includes(path)).map(
        ({ path, titleKey }) => (
          <button
            key={path}
            type="button"
            aria-current={pathname === path ? 'page' : undefined}
            onPointerDown={() => preloadMobileTab(path)}
            onClick={() => navigate(path, { flushSync: true })}
          >
            <MobileNavIcon
              name={path === '/' ? 'dashboard' : path === '/inbounds' ? 'inbounds' : 'clients'}
            />
            <span>{path === '/' ? t('menu.mobileHome', { defaultValue: t(titleKey) }) : t(titleKey)}</span>
          </button>
        ),
      )}
      <button
        type="button"
        aria-current={
          pathname === '/more'
            ? 'page'
            : MOBILE_NAV_PATHS.includes(pathname)
              ? undefined
              : 'location'
        }
        onClick={() => {
          if (pathname === '/more') return;
          if ((state as PanelBackState | null)?.panelBackTo === '/more') navigate(-1);
          else navigate('/more');
        }}
      >
        <MobileNavIcon name="more" />
        <span>{t('appearance.management', { defaultValue: 'Manage' })}</span>
      </button>
    </nav>
  );
}

function VersionBadge({ version }: { version: string }) {
  return version ? <span className="sider-version">{formatPanelVersion(version)}</span> : null;
}

function ThemeCycleButton({
  id,
  isDark,
  onCycle,
  ariaLabel,
}: {
  id: string;
  isDark: boolean;
  onCycle: () => void;
  ariaLabel: string;
}) {
  const icon = isDark ? <MoonOutlined aria-hidden /> : <SunOutlined aria-hidden />;
  return (
    <button
      id={id}
      type="button"
      className="sidebar-theme-cycle"
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={onCycle}
    >
      {icon}
    </button>
  );
}

function readSidebarPinned() {
  try {
    return localStorage.getItem(SIDEBAR_PINNED_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveSidebarPinned(pinned: boolean) {
  try {
    localStorage.setItem(SIDEBAR_PINNED_KEY, String(pinned));
  } catch {}
}

export default function AppSidebar() {
  const { t } = useTranslation();
  const { mode, isDark, cycleTheme: advanceTheme } = useTheme();
  const { open: openCommandPalette } = useCommandPalette();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const { allSetting } = useAllSettings();
  const showSubFormats = !!(allSetting.subJsonEnable || allSetting.subClashEnable);
  const showSubBalancers = !!allSetting.subJsonEnable;

  const [hovered, setHovered] = useState(() => hoveredAcrossRemounts);
  const [pinned, setPinned] = useState(readSidebarPinned);
  const railCollapsed = !hovered && !pinned;
  const railStyle = useMemo(
    () => ({ '--sider-rail': `${pinned ? SIDER_WIDTH : RAIL_WIDTH}px` }) as CSSProperties,
    [pinned],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const morePageRef = useRef<HTMLElement>(null);
  const [openingSettings, setOpeningSettings] = useState(false);
  useLayoutEffect(() => {
    if (pathname === '/more' && morePageRef.current) morePageRef.current.scrollTop = moreScrollTop;
  }, [pathname]);

  const updateHovered = useCallback((value: boolean) => {
    hoveredAcrossRemounts = value;
    setHovered(value);
  }, []);

  const togglePinned = useCallback(() => {
    const next = !pinned;
    saveSidebarPinned(next);
    setPinned(next);
  }, [pinned]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const el = rootRef.current;
      if (el) updateHovered(el.matches(':hover'));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [updateHovered]);

  const currentTheme: 'light' | 'dark' = isDark ? 'dark' : 'light';
  const panelVersion = window.X_UI_CUR_VER || '';

  const tabs = useMemo<{ key: string; icon: ComponentType; title: string }[]>(
    () => [
      ...PANEL_ROUTES.map((route) => ({
        key: route.path,
        icon: route.icon,
        title: t(route.titleKey),
      })),
      { key: LOGOUT_KEY, icon: LogoutOutlined, title: t('logout') },
    ],
    [t],
  );

  const navItems = useMemo(() => tabs.filter((tab) => tab.key !== LOGOUT_KEY), [tabs]);
  const utilItems = useMemo(() => tabs.filter((tab) => tab.key === LOGOUT_KEY), [tabs]);

  const settingsChildren = useMemo<NonNullable<MenuProps['items']>>(() => {
    const children: NonNullable<MenuProps['items']> = [
      {
        key: '/settings#general',
        icon: <SettingOutlined aria-hidden />,
        label: t('pages.settings.panelSettings'),
      },
      {
        key: '/settings#security',
        icon: <SafetyOutlined aria-hidden />,
        label: t('pages.settings.securitySettings'),
      },
      {
        key: '/settings#telegram',
        icon: <TelegramFilled aria-hidden />,
        label: t('pages.settings.TGBotSettings'),
      },
      {
        key: '/settings#email',
        icon: <MailOutlined aria-hidden />,
        label: t('pages.settings.emailSettings'),
      },
      {
        key: '/settings#discord',
        icon: <DiscordOutlined aria-hidden />,
        label: t('pages.settings.discordSettings'),
      },
      {
        key: '/settings#wechat',
        icon: <WechatOutlined aria-hidden />,
        label: t('pages.settings.wechatSettings'),
      },
      {
        key: '/settings#subscription',
        icon: <CloudServerOutlined aria-hidden />,
        label: t('pages.settings.subSettings'),
      },
    ];
    if (showSubFormats) {
      children.push({
        key: '/settings#subscription-formats',
        icon: <CodeOutlined aria-hidden />,
        label: t('menu.subFormats'),
      });
    }
    if (showSubBalancers) {
      children.push({
        key: '/settings#subscription-balancers',
        icon: <ApartmentOutlined aria-hidden />,
        label: t('pages.settings.subBalancers.menu'),
      });
    }
    return children;
  }, [t, showSubFormats, showSubBalancers]);

  const xrayChildren = useMemo<NonNullable<MenuProps['items']>>(
    () => [
      {
        key: '/xray#basic',
        icon: <SettingOutlined aria-hidden />,
        label: t('pages.xray.basicTemplate'),
      },
      {
        key: '/xray#balancer',
        icon: <ClusterOutlined aria-hidden />,
        label: t('pages.xray.Balancers'),
      },
      { key: '/xray#dns', icon: <DatabaseOutlined aria-hidden />, label: 'DNS' },
      {
        key: '/xray#advanced',
        icon: <CodeOutlined aria-hidden />,
        label: t('pages.xray.advancedTemplate'),
      },
    ],
    [t],
  );

  const settingsActive = pathname === '/settings';
  const xrayActive = pathname === '/xray';
  const selectedKey = settingsActive
    ? `/settings${hash || '#general'}`
    : xrayActive
      ? `/xray${hash || '#basic'}`
      : pathname === ''
        ? '/'
        : pathname;

  const openSubmenu = settingsActive ? '/settings' : xrayActive ? '/xray' : null;
  const [openKeys, setOpenKeys] = useState<string[]>(() => (openSubmenu ? [openSubmenu] : []));
  if (openSubmenu && !openKeys.includes(openSubmenu)) {
    setOpenKeys([...openKeys, openSubmenu]);
  }

  const toMenuItems = useCallback(
    (items: typeof tabs): MenuProps['items'] =>
      items.map((tab) => {
        const Icon = tab.icon;
        if (tab.key === '/settings') {
          return {
            key: tab.key,
            icon: <Icon aria-hidden />,
            label: tab.title,
            children: settingsChildren,
          };
        }
        if (tab.key === '/xray') {
          return {
            key: tab.key,
            icon: <Icon aria-hidden />,
            label: tab.title,
            children: xrayChildren,
          };
        }
        return { key: tab.key, icon: <Icon aria-hidden />, label: tab.title, title: '' };
      }),
    [settingsChildren, xrayChildren],
  );

  const openLink = useCallback(
    async (key: string) => {
      if (key === LOGOUT_KEY) {
        await HttpUtil.post('/logout');
        window.location.href = window.X_UI_BASE_PATH || '/';
        return;
      }
      navigate(key, {
        state:
          pathname === '/more' ? ({ panelBackTo: '/more' } satisfies PanelBackState) : undefined,
      });
    },
    [navigate, pathname],
  );

  const onMenuClick = useCallback<NonNullable<MenuProps['onClick']>>(
    ({ key }) => {
      openLink(String(key));
    },
    [openLink],
  );

  const cycleTheme = useCallback(
    (id: string) => {
      pauseAnimationsUntilLeave(id);
      advanceTheme();
    },
    [advanceTheme],
  );

  const themeLabel = `${t('menu.theme')}: ${t(themeModeKey(mode))}`;

  return (
    <>
      <div
        ref={rootRef}
        className={`ant-sidebar${pinned ? ' sidebar-pinned' : ''}`}
        style={railStyle}
        onMouseEnter={() => updateHovered(true)}
        onMouseLeave={() => updateHovered(false)}
      >
        <Layout.Sider
          theme={currentTheme}
          width={SIDER_WIDTH}
          collapsedWidth={RAIL_WIDTH}
          collapsed={railCollapsed}
        >
          <div className="sider-brand">
            <div className="brand-block">
              <span className="brand-text">Vela</span>
            </div>
            {!railCollapsed && (
              <div className="brand-actions">
                <button
                  type="button"
                  className="sidebar-pin"
                  aria-label={t('menu.pinSidebar')}
                  aria-pressed={pinned}
                  title={t(pinned ? 'menu.unpinSidebar' : 'menu.pinSidebar')}
                  onClick={togglePinned}
                >
                  {pinned ? <PushpinFilled aria-hidden /> : <PushpinOutlined aria-hidden />}
                </button>

                <ThemeCycleButton
                  id="theme-cycle"
                  isDark={isDark}
                  onCycle={() => cycleTheme('theme-cycle')}
                  ariaLabel={themeLabel}
                />
              </div>
            )}
          </div>
          <Tooltip
            title={
              railCollapsed ? t('commandPalette.title') || 'Command Palette (Ctrl + K)' : undefined
            }
            placement="right"
          >
            <button
              type="button"
              className={`sidebar-command-trigger${railCollapsed ? ' collapsed' : ''}`}
              onClick={openCommandPalette}
              aria-label={t('commandPalette.title') || 'Command Palette (Ctrl + K)'}
            >
              <span className="sidebar-command-left">
                <SearchOutlined aria-hidden className="sidebar-command-icon" />
                <span className="sidebar-command-text">
                  {t('commandPalette.search') || 'Search...'}
                </span>
              </span>
              <span className="sidebar-command-kbd">
                <span className="kbd-cmd">{SHORTCUT_MODIFIER}</span>
                <span className="kbd-key">K</span>
              </span>
            </button>
          </Tooltip>
          <Menu
            theme={currentTheme}
            mode="inline"
            selectedKeys={[selectedKey]}
            openKeys={railCollapsed ? undefined : openKeys}
            onOpenChange={(keys) => setOpenKeys(keys as string[])}
            className="sider-nav"
            items={toMenuItems(navItems)}
            onClick={onMenuClick}
          />
          <Menu
            theme={currentTheme}
            mode="inline"
            selectedKeys={[selectedKey]}
            className="sider-utility"
            items={toMenuItems(utilItems)}
            onClick={onMenuClick}
          />
          <div className="sider-footer">
            <VersionBadge version={panelVersion} />
          </div>
        </Layout.Sider>
      </div>
      {pathname === '/more' && (
        <main
          ref={morePageRef}
          className="vela-more-page content-area"
          aria-label={t('appearance.management', { defaultValue: 'Manage' })}
          onScroll={(event) => {
            moreScrollTop = event.currentTarget.scrollTop;
          }}
        >
          <MobileSlideAdd
            variant="management"
            label={t('menu.settings')}
            caption={t('appearance.slideToPanelSettings', { defaultValue: 'Slide to open panel settings' })}
            editorOpen={openingSettings}
            onAdd={() => {
              setOpeningSettings(true);
              void navigate('/settings', { state: { panelBackTo: '/more' } satisfies PanelBackState });
            }}
          />
          <PanelAppearance theme={t(themeModeKey(mode))} onThemeChange={advanceTheme} />
          <button
            type="button"
            className="sidebar-command-trigger"
            onClick={openCommandPalette}
            aria-label={t('commandPalette.title') || 'Command Palette (Ctrl + K)'}
            style={{ margin: '8px 12px 4px', width: 'calc(100% - 24px)' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <SearchOutlined aria-hidden className="sidebar-command-icon" />
              <span>{t('commandPalette.search') || 'Search...'}</span>
            </span>
            <span className="sidebar-command-kbd">
              <span className="kbd-cmd">{SHORTCUT_MODIFIER}</span>
              <span className="kbd-key">K</span>
            </span>
          </button>
          <Menu
            theme={currentTheme}
            mode="inline"
            selectedKeys={[pathname]}
            className="drawer-menu drawer-nav"
            items={navItems
              .filter(({ key }) => !MOBILE_NAV_PATHS.includes(key))
              .map(({ key, icon: Icon, title }) => ({
                key,
                icon: <Icon aria-hidden />,
                label: title,
              }))}
            onClick={onMenuClick}
          />
          {!isTelegramWebView() && (
            <Menu
              theme={currentTheme}
              mode="inline"
              className="drawer-menu drawer-utility"
              items={toMenuItems(utilItems)}
              onClick={onMenuClick}
            />
          )}
          <div className="drawer-footer">
            <details>
              <summary>Vela</summary>
              <VersionBadge version={panelVersion} />
            </details>
          </div>
        </main>
      )}
    </>
  );
}

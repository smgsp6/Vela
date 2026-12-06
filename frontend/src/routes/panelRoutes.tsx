import { lazy } from 'react';
import type { ComponentType } from 'react';
import {
  ApiOutlined,
  ClusterOutlined,
  CloudServerOutlined,
  ClockCircleOutlined,
  DashboardOutlined,
  ExportOutlined,
  FileProtectOutlined,
  GlobalOutlined,
  ImportOutlined,
  SettingOutlined,
  SwapOutlined,
  TagsOutlined,
  TeamOutlined,
  ToolOutlined,
} from '@ant-design/icons';

const mobileTabImports = {
  '/': () => import('@/pages/index/IndexPage'),
  '/inbounds': () => import('@/pages/inbounds/InboundsPage'),
  '/clients': () => import('@/pages/clients/ClientsPage'),
};

const IndexPage = lazy(mobileTabImports['/']);
const InboundsPage = lazy(mobileTabImports['/inbounds']);
const ClientsPage = lazy(mobileTabImports['/clients']);
const GroupsPage = lazy(() => import('@/pages/groups/GroupsPage'));
const ServersPage = lazy(() => import('@/pages/servers/ServersPage'));
const NodesPage = lazy(() => import('@/pages/nodes/NodesPage'));
const CertificatesPage = lazy(() => import('@/pages/certificates/CertificatesPage'));
const BBRPage = lazy(() => import('@/pages/bbr/BBRPage'));
const SystemClockPage = lazy(() => import('@/pages/system-clock/SystemClockPage'));
const NetworkQuotaPage = lazy(() => import('@/pages/network-quota/NetworkQuotaPage'));
const HostsPage = lazy(() => import('@/pages/hosts/HostsPage'));
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage'));
const XrayPage = lazy(() => import('@/pages/xray/XrayPage'));
const ApiDocsPage = lazy(() => import('@/pages/api-docs/ApiDocsPage'));

export interface PanelRoute {
  path: string;
  titleKey: string;
  icon: ComponentType;
  component: ComponentType;
  desktopOnly?: boolean;
}

// The router, the sidebar, the page titles and the command palette all read this list, so a
// page cannot go missing from one of them.
export const PANEL_ROUTES: PanelRoute[] = [
  { path: '/', titleKey: 'menu.dashboard', icon: DashboardOutlined, component: IndexPage },
  { path: '/inbounds', titleKey: 'menu.inbounds', icon: ImportOutlined, component: InboundsPage },
  { path: '/clients', titleKey: 'menu.clients', icon: TeamOutlined, component: ClientsPage },
  { path: '/groups', titleKey: 'menu.groups', icon: TagsOutlined, component: GroupsPage },
  { path: '/servers', titleKey: 'menu.servers', icon: CloudServerOutlined, component: ServersPage },
  { path: '/nodes', titleKey: 'menu.nodes', icon: ClusterOutlined, component: NodesPage, desktopOnly: true },
  {
    path: '/certificates',
    titleKey: 'menu.certificates',
    icon: FileProtectOutlined,
    component: CertificatesPage,
  },
  { path: '/hosts', titleKey: 'menu.hosts', icon: GlobalOutlined, component: HostsPage },
  { path: '/outbound', titleKey: 'menu.outbounds', icon: ExportOutlined, component: XrayPage },
  { path: '/routing', titleKey: 'menu.routing', icon: SwapOutlined, component: XrayPage },
  { path: '/settings', titleKey: 'menu.settings', icon: SettingOutlined, component: SettingsPage },
  { path: '/xray', titleKey: 'menu.xray', icon: ToolOutlined, component: XrayPage },
  { path: '/bbr', titleKey: 'velaBbr.title', icon: DashboardOutlined, component: BBRPage },
  { path: '/system-clock', titleKey: 'velaClock.title', icon: ClockCircleOutlined, component: SystemClockPage },
  { path: '/network-quota', titleKey: 'velaQuota.title', icon: DashboardOutlined, component: NetworkQuotaPage },
  { path: '/api-docs', titleKey: 'menu.apiDocs', icon: ApiOutlined, component: ApiDocsPage },
];

export const PANEL_ROUTE_PATHS = PANEL_ROUTES.map((route) => route.path);
export const INBOUND_EDIT_ROUTE = '/inbounds/:inboundId/edit/:section?';
export const INBOUND_NEW_ROUTE = '/inbounds/new/:section?';
export const INBOUND_TASK_ROUTE = '/inbounds/actions/:task';
export const CLIENT_TASK_ROUTE = '/clients/actions/:task';
export const MOBILE_NAV_PATHS = Object.keys(mobileTabImports);
export const MOBILE_PANEL_TABS = [...MOBILE_NAV_PATHS, '/more'];

export function preloadMobileTab(path: string) {
  const load = mobileTabImports[path as keyof typeof mobileTabImports];
  return (
    load?.().then(
      () => true,
      () => false,
    ) ?? Promise.resolve(true)
  );
}

export const PANEL_TITLE_KEYS: Record<string, string> = Object.fromEntries(
  PANEL_ROUTES.map((route) => [route.path, route.titleKey]),
);

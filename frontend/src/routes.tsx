import { Suspense } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { Layout } from 'antd';
import AppSidebar from '@/layouts/AppSidebar';
import PanelLayout from '@/layouts/PanelLayout';
import { MOBILE_NAV_PATHS, PANEL_ROUTES } from '@/routes/panelRoutes';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <PanelLayout />,
    children: [
      {
        path: 'more',
        element: (
          <Layout className="vela-more-layout">
            <AppSidebar />
          </Layout>
        ),
      },
      ...PANEL_ROUTES.map((route) => {
        const element = (
          <Suspense
            key={MOBILE_NAV_PATHS.includes(route.path) ? route.path : undefined}
            fallback={null}
          >
            <route.component />
          </Suspense>
        );
        if (route.path === '/inbounds') {
          return {
            path: 'inbounds',
            element,
            children: [
              { path: ':inboundId/edit/:section?', element: null },
              { path: 'new/:section?', element: null },
              { path: 'actions/:task', element: null },
            ],
          };
        }
        if (route.path === '/clients') {
          return { path: 'clients', element, children: [{ path: 'actions/:task', element: null }] };
        }
        return route.path === '/'
          ? { index: true, element }
          : { path: route.path.slice(1), element };
      }),
    ],
  },
];

function computeBasename() {
  const raw = (typeof window !== 'undefined' && window.X_UI_BASE_PATH) || '/';
  const trimmed = raw.replace(/\/+$/, '');
  return `${trimmed}/panel`;
}

export const router = createBrowserRouter(routes, {
  basename: computeBasename(),
});

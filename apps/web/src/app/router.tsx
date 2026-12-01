import { useMemo } from 'react';
import { createBrowserRouter, createHashRouter, Navigate, RouterProvider } from 'react-router-dom';
import type { RouterProviderProps } from 'react-router-dom';
import { SystemStatusPage } from '../features/system-status/pages/SystemStatusPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { OnboardingPage } from '../features/onboarding/pages/OnboardingPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import { AppLayout } from '../features/shell/AppLayout';
import { ModulePlaceholderPage } from '../features/shell/ModulePlaceholderPage';
import { PosPage } from '../features/pos/PosPage';
import type { TranslationKey } from '../lib/i18n/en';

interface ModuleRoute {
  path: string;
  titleKey: TranslationKey;
}

/** Management modules rendered as honest placeholders inside the shell. */
const MODULE_ROUTES: ModuleRoute[] = [
  { path: 'products', titleKey: 'nav.products' },
  { path: 'inventory', titleKey: 'nav.inventory' },
  { path: 'stock-operations', titleKey: 'nav.stockOps' },
  { path: 'sales', titleKey: 'nav.sales' },
  { path: 'purchasing', titleKey: 'nav.purchasing' },
  { path: 'employees', titleKey: 'nav.employees' },
  { path: 'reports', titleKey: 'nav.reports' },
  { path: 'ai-insights', titleKey: 'nav.aiInsights' },
  { path: 'settings', titleKey: 'nav.settings' },
];

const routes = [
  {
    path: '/',
    element: <SystemStatusPage />,
  },
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    // Public for now: authentication is not yet wired to the backend, so the
    // onboarding demo must be reachable without a session. Move behind
    // RequireAuth once the auth contract exists.
    path: '/onboarding',
    element: <OnboardingPage />,
  },
  {
    // Management workspace shell. Public for now for the same reason;
    // navigation inside is already permission-filtered by role.
    path: '/app',
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      ...MODULE_ROUTES.map((m) => ({
        path: m.path,
        element: <ModulePlaceholderPage titleKey={m.titleKey} />,
      })),
    ],
  },
  {
    // POS workspace — dedicated till chrome, no management sidebar.
    path: '/pos',
    element: <PosPage />,
  },
  {
    // Backwards-compatible redirect: the dashboard now lives inside /app.
    path: '/dashboard',
    element: <Navigate to="/app" replace />,
  },
];

/**
 * The packaged Electron renderer runs on a file:// origin where the History
 * API cannot address real paths — hash routing keeps navigation working in
 * both web and desktop without a second router implementation.
 */
function createAppRouter(): RouterProviderProps['router'] {
  const isFileOrigin = typeof window !== 'undefined' && window.location.protocol === 'file:';
  return isFileOrigin ? createHashRouter(routes) : createBrowserRouter(routes);
}

export function AppRouter() {
  const router = useMemo(createAppRouter, []);
  return <RouterProvider router={router} />;
}

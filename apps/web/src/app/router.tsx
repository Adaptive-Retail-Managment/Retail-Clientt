import { useMemo } from 'react';
import {
  createBrowserRouter,
  createHashRouter,
  Navigate,
  Outlet,
  RouterProvider,
} from 'react-router-dom';
import type { RouterProviderProps } from 'react-router-dom';
import { LandingPage } from '../features/landing/LandingPage';
import { DemoEntryPage } from '../features/demo-entry/DemoEntryPage';
import { SystemStatusPage } from '../features/system-status/pages/SystemStatusPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { OnboardingPage } from '../features/onboarding/pages/OnboardingPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import { AppLayout } from '../features/shell/AppLayout';
import { ModulePlaceholderPage } from '../features/shell/ModulePlaceholderPage';
import { PosPage } from '../features/pos/PosPage';
import { ProductsPage } from '../features/catalog/pages/ProductsPage';
import { ProductFormPage } from '../features/catalog/pages/ProductFormPage';
import { ProductDetailPage } from '../features/catalog/pages/ProductDetailPage';
import { CategoriesPage } from '../features/catalog/pages/CategoriesPage';
import { InventoryLayout } from '../features/inventory/pages/InventoryLayout';
import { InventoryOverviewPage } from '../features/inventory/pages/InventoryOverviewPage';
import { StockPage } from '../features/inventory/pages/StockPage';
import { MovementsPage } from '../features/inventory/pages/MovementsPage';
import { StocktakesPage } from '../features/inventory/pages/StocktakesPage';
import { StocktakeDetailPage } from '../features/inventory/pages/StocktakeDetailPage';
import { TransfersPage } from '../features/inventory/pages/TransfersPage';
import { TransferDetailPage } from '../features/inventory/pages/TransferDetailPage';
import { ReceivingPage } from '../features/inventory/pages/ReceivingPage';
import { ExpiryPage } from '../features/inventory/pages/ExpiryPage';
import { SalesPage } from '../features/pos/pages/SalesPage';
import { SaleDetailPage } from '../features/pos/pages/SaleDetailPage';
import { PurchasingLayout } from '../features/purchasing/pages/PurchasingLayout';
import { PurchasingOverviewPage } from '../features/purchasing/pages/PurchasingOverviewPage';
import { PurchaseOrdersPage } from '../features/purchasing/pages/PurchaseOrdersPage';
import { PurchaseOrderFormPage } from '../features/purchasing/pages/PurchaseOrderFormPage';
import { PurchaseOrderDetailPage } from '../features/purchasing/pages/PurchaseOrderDetailPage';
import { SuppliersPage } from '../features/purchasing/pages/SuppliersPage';
import { SupplierDetailPage } from '../features/purchasing/pages/SupplierDetailPage';
import { ReportsLayout } from '../features/reports/pages/ReportsLayout';
import { ReportsOverviewPage } from '../features/reports/pages/ReportsOverviewPage';
import { SalesReportPage } from '../features/reports/pages/SalesReportPage';
import { InventoryReportPage } from '../features/reports/pages/InventoryReportPage';
import { ProductReportPage } from '../features/reports/pages/ProductReportPage';
import { PurchasingReportPage } from '../features/reports/pages/PurchasingReportPage';
import { BranchComparisonPage } from '../features/reports/pages/BranchComparisonPage';
import { ActivityReportPage } from '../features/reports/pages/ActivityReportPage';
import { NotificationsPage } from '../features/notifications/pages/NotificationsPage';
import { SettingsPage } from '../features/settings/pages/SettingsPage';
import type { TranslationKey } from '../lib/i18n/en';
import { RequireAuth, RequireModuleAccess, RequirePermission } from './guards';
import { POS_PERMISSION } from '../features/shell/nav';

interface ModuleRoute {
  path: string;
  titleKey: TranslationKey;
  descKey: TranslationKey;
}

/** Management modules rendered as honest placeholders inside the shell. */
const MODULE_ROUTES: ModuleRoute[] = [
  { path: 'ai-insights', titleKey: 'nav.aiInsights', descKey: 'placeholder.ai.desc' },
  { path: 'employees', titleKey: 'nav.employees', descKey: 'placeholder.employees.desc' },
  {
    path: 'subscription',
    titleKey: 'nav.subscription',
    descKey: 'placeholder.subscription.desc',
  },
];

const routes = [
  {
    // Public SaaS landing page — the entry point for new visitors.
    path: '/',
    element: <LandingPage />,
  },
  {
    // Guided demo entry: explains the simulated environment, then offers
    // the same demo-role selection as /login.
    path: '/demo',
    element: <DemoEntryPage />,
  },
  {
    // Backend connectivity diagnostics — still useful, no longer the root.
    path: '/status',
    element: <SystemStatusPage />,
  },
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    // Onboarding stays public: it is the entry point for creating a first
    // demo business and signs in as owner when no session exists.
    path: '/onboarding',
    element: <OnboardingPage />,
  },
  {
    // Management workspace shell — requires a demo session. Module-level
    // routes are additionally gated by RequireModuleAccess using the same
    // permission map as the sidebar (see app/guards.tsx).
    path: '/app',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      {
        element: (
          <RequireModuleAccess>
            <Outlet />
          </RequireModuleAccess>
        ),
        children: [
          { index: true, element: <DashboardPage /> },
          // Product catalog — real module (demo service until the API exists).
          // Static segments must precede ':productId' for correct matching.
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductFormPage /> },
          { path: 'products/categories', element: <CategoriesPage /> },
          { path: 'products/:productId', element: <ProductDetailPage /> },
          { path: 'products/:productId/edit', element: <ProductFormPage /> },
          // Inventory management — real module (demo service until the API
          // exists). Nested under InventoryLayout for the sub-tab navigation.
          {
            path: 'inventory',
            element: <InventoryLayout />,
            children: [
              { index: true, element: <InventoryOverviewPage /> },
              { path: 'stock', element: <StockPage /> },
              { path: 'movements', element: <MovementsPage /> },
              { path: 'stocktakes', element: <StocktakesPage /> },
              { path: 'stocktakes/:stocktakeId', element: <StocktakeDetailPage /> },
              { path: 'transfers', element: <TransfersPage /> },
              { path: 'transfers/:transferId', element: <TransferDetailPage /> },
              { path: 'receiving', element: <ReceivingPage /> },
              { path: 'expiry', element: <ExpiryPage /> },
            ],
          },
          // Sales management — real module (demo service until the API exists).
          // Static 'sales' segments must precede nothing dynamic here.
          { path: 'sales', element: <SalesPage /> },
          { path: 'sales/:saleId', element: <SaleDetailPage /> },
          // Suppliers & purchasing — real module (demo service until the API
          // exists). Nested under PurchasingLayout for the sub-tab navigation.
          {
            path: 'purchasing',
            element: <PurchasingLayout />,
            children: [
              { index: true, element: <PurchasingOverviewPage /> },
              { path: 'orders', element: <PurchaseOrdersPage /> },
              { path: 'orders/new', element: <PurchaseOrderFormPage /> },
              { path: 'orders/:orderId', element: <PurchaseOrderDetailPage /> },
              { path: 'orders/:orderId/edit', element: <PurchaseOrderFormPage /> },
              { path: 'suppliers', element: <SuppliersPage /> },
              { path: 'suppliers/:supplierId', element: <SupplierDetailPage /> },
            ],
          },
          // Reports & BI — real module aggregating catalog/inventory/sales/
          // purchasing data (demo service until the API exists).
          {
            path: 'reports',
            element: <ReportsLayout />,
            children: [
              { index: true, element: <ReportsOverviewPage /> },
              { path: 'sales', element: <SalesReportPage /> },
              { path: 'inventory', element: <InventoryReportPage /> },
              { path: 'products', element: <ProductReportPage /> },
              { path: 'purchasing', element: <PurchasingReportPage /> },
              { path: 'branches', element: <BranchComparisonPage /> },
              { path: 'activity', element: <ActivityReportPage /> },
            ],
          },
          // Notifications center — real read-only alert feed.
          { path: 'notifications', element: <NotificationsPage /> },
          // Settings — real page: language preference + business/branch info.
          { path: 'settings', element: <SettingsPage /> },
          ...MODULE_ROUTES.map((m) => ({
            path: m.path,
            element: <ModulePlaceholderPage titleKey={m.titleKey} descKey={m.descKey} />,
          })),
        ],
      },
    ],
  },
  {
    // POS workspace — dedicated till chrome, no management sidebar.
    // Requires a session AND pos.access (cashier-only by default).
    path: '/pos',
    element: (
      <RequireAuth>
        <RequirePermission permission={POS_PERMISSION}>
          <PosPage />
        </RequirePermission>
      </RequireAuth>
    ),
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

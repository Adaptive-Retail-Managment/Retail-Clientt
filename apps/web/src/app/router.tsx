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
import { RegisterPage } from '../features/auth/pages/RegisterPage';
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage';
import { VerifyEmailPage } from '../features/auth/pages/VerifyEmailPage';
import { ResendVerificationPage } from '../features/auth/pages/ResendVerificationPage';
import { AcceptInvitationPage } from '../features/auth/pages/AcceptInvitationPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import { AppLayout } from '../features/shell/AppLayout';
import { PosPage } from '../features/pos/PosPage';

import { ProductFormPage } from '../features/catalog/pages/ProductFormPage';
import { ProductDetailPage } from '../features/catalog/pages/ProductDetailPage';
import { CategoriesPage } from '../features/catalog/pages/CategoriesPage';
import { ProductImportPage } from '../features/catalog/pages/ProductImportPage';

import { StocktakeDetailPage } from '../features/inventory/pages/StocktakeDetailPage';
import { TransferDetailPage } from '../features/inventory/pages/TransferDetailPage';

import { ProductsInventoryLayout } from '../features/products-inventory/pages/ProductsInventoryLayout';
import { ProductsInventoryPage } from '../features/products-inventory/pages/ProductsInventoryPage';
import { ProductCataloguePage } from '../features/products-inventory/pages/ProductCataloguePage';
import { StockOperationsPage } from '../features/stock-operations/pages/StockOperationsPage';
import { ExpiryPageWrapper } from '../features/products-inventory/pages/ExpiryPage';

import { SalesPage } from '../features/pos/pages/SalesPage';
import { SaleDetailPage } from '../features/pos/pages/SaleDetailPage';

import { ReportsLayout } from '../features/reports/pages/ReportsLayout';
import { ReportsUnifiedPage } from '../features/reports/pages/ReportsUnifiedPage';
import { NotificationsPage } from '../features/notifications/pages/NotificationsPage';
import { BusinessSettingsLayout } from '../features/settings/components/BusinessSettingsLayout';
import { ProfileSettings } from '../features/settings/components/ProfileSettings';
import { PreferencesSettings } from '../features/settings/components/PreferencesSettings';
import { SecuritySettings } from '../features/settings/components/SecuritySettings';
import { NotificationSettings } from '../features/settings/components/NotificationSettings';
import { BusinessInfoSettings } from '../features/settings/components/BusinessInfoSettings';
import { BranchSettings } from '../features/settings/components/BranchSettings';
import { POSSettings } from '../features/settings/components/POSSettings';
import { SubscriptionSettings } from '../features/settings/components/SubscriptionSettings';
import { PeopleBranchPage } from '../features/branches/pages/PeopleBranchPage';
import { MoneyManagementPage } from '../features/money-management/pages/MoneyManagementPage';
import { BusinessesPage } from '../features/businesses/pages/BusinessesPage';
import { OnboardingPage } from '../features/onboarding/pages/OnboardingPage';
import { PaymentInitializePage } from '../features/subscription/pages/PaymentInitializePage';
import { PaymentReturnPage } from '../features/subscription/pages/PaymentReturnPage';
import { SubscriptionPage } from '../features/subscription/pages/SubscriptionPage';

// Preserved for API access (hidden from navigation)
import { PurchasingLayout } from '../features/purchasing/pages/PurchasingLayout';
import { PurchasingOverviewPage } from '../features/purchasing/pages/PurchasingOverviewPage';
import { PurchaseOrdersPage } from '../features/purchasing/pages/PurchaseOrdersPage';
import { PurchaseOrderFormPage } from '../features/purchasing/pages/PurchaseOrderFormPage';
import { PurchaseOrderDetailPage } from '../features/purchasing/pages/PurchaseOrderDetailPage';
import { SuppliersPage } from '../features/purchasing/pages/SuppliersPage';
import { SupplierDetailPage } from '../features/purchasing/pages/SupplierDetailPage';

import {
  RequireAuth,
  RequireModuleAccess,
  RequirePermission,
  RequirePlatformOwner,
} from './guards';
import { POS_PERMISSION } from '../features/shell/nav';
import { PlatformLayout } from '../features/platform-admin/components/PlatformLayout';
import { PlatformOverviewPage } from '../features/platform-admin/pages/PlatformOverviewPage';
import { PlatformBusinessesPage } from '../features/platform-admin/pages/PlatformBusinessesPage';
import { PlatformUsersPage } from '../features/platform-admin/pages/PlatformUsersPage';
import { PlatformSubscriptionsPage } from '../features/platform-admin/pages/PlatformSubscriptionsPage';
import { PlatformPaymentsPage } from '../features/platform-admin/pages/PlatformPaymentsPage';
import { PlatformActivityPage } from '../features/platform-admin/pages/PlatformActivityPage';
import { PlatformSettingsPage } from '../features/platform-admin/pages/PlatformSettingsPage';

const routes = [
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/demo',
    element: <DemoEntryPage />,
  },
  {
    path: '/status',
    element: <SystemStatusPage />,
  },
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/register',
    element: <RegisterPage />,
  },
  {
    path: '/verify-email',
    element: <VerifyEmailPage />,
  },
  {
    path: '/forgot-password',
    element: <ForgotPasswordPage />,
  },
  {
    // Password-reset link target from the emailed URL (?token=…).
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    path: '/resend-verification',
    element: <ResendVerificationPage />,
  },
  {
    path: '/accept-invitation',
    element: <AcceptInvitationPage />,
  },
  {
    // Chapa browser return URL — verifies server-side, never trusts params.
    path: '/payment/return',
    element: <PaymentReturnPage />,
  },
  {
    // Payment initialization for registration flow — redirects to Chapa
    // checkout. Requires an authenticated session: the access token lives
    // only in memory, so firing before session restore completes would send
    // the request with no Authorization header and earn a bare 401.
    path: '/payment/initialize',
    element: (
      <RequireAuth>
        <PaymentInitializePage />
      </RequireAuth>
    ),
  },
  {
    path: '/onboarding',
    element: <Navigate to="/register" replace />,
  },
  {
    // Authenticated "add another business" wizard — standalone page like
    // /register, guarded by session only (the API enforces ownership).
    path: '/new-business',
    element: (
      <RequireAuth>
        <OnboardingPage />
      </RequireAuth>
    ),
  },
  {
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
          { path: 'businesses', element: <BusinessesPage /> },
          // Unified Products & Stock module
          {
            path: 'products-inventory',
            element: <ProductsInventoryLayout />,
            children: [
              { index: true, element: <ProductsInventoryPage /> },
              { path: 'catalogue', element: <ProductCataloguePage /> },
              { path: 'catalogue/new', element: <ProductFormPage /> },
              { path: 'catalogue/import', element: <ProductImportPage /> },
              { path: 'catalogue/categories', element: <CategoriesPage /> },
              { path: 'catalogue/:productId', element: <ProductDetailPage /> },
              { path: 'catalogue/:productId/edit', element: <ProductFormPage /> },
              // Stock Operations module — five cards, all stock-changing
              // operations live here (receiving included, never under
              // Products & Inventory proper).
              { path: 'stock', element: <StockOperationsPage /> },
              { path: 'movements', element: <StockOperationsPage initialPanel="movements" /> },
              { path: 'receiving', element: <StockOperationsPage initialPanel="receiving" /> },
              { path: 'adjustments', element: <StockOperationsPage initialPanel="adjustments" /> },
              { path: 'stocktakes', element: <StockOperationsPage initialPanel="counts" /> },
              { path: 'stocktakes/:stocktakeId', element: <StocktakeDetailPage /> },
              { path: 'transfers', element: <StockOperationsPage initialPanel="transfers" /> },
              { path: 'transfers/:transferId', element: <TransferDetailPage /> },
              { path: 'expiry', element: <ExpiryPageWrapper /> },
            ],
          },
          // Legacy redirects for backward compatibility
          {
            path: 'products',
            element: <Navigate to="/app/products-inventory/catalogue" replace />,
          },
          {
            path: 'products/new',
            element: <Navigate to="/app/products-inventory/catalogue/new" replace />,
          },
          {
            path: 'products/import',
            element: <Navigate to="/app/products-inventory/catalogue/import" replace />,
          },
          {
            path: 'products/categories',
            element: <Navigate to="/app/products-inventory/catalogue/categories" replace />,
          },
          {
            path: 'products/:productId',
            element: <Navigate to="/app/products-inventory/catalogue/:productId" replace />,
          },
          {
            path: 'products/:productId/edit',
            element: <Navigate to="/app/products-inventory/catalogue/:productId/edit" replace />,
          },
          {
            path: 'inventory',
            element: <Navigate to="/app/products-inventory/catalogue" replace />,
          },
          {
            path: 'inventory/stock',
            element: <Navigate to="/app/products-inventory/stock" replace />,
          },
          {
            path: 'inventory/movements',
            element: <Navigate to="/app/products-inventory/movements" replace />,
          },
          {
            path: 'inventory/stocktakes',
            element: <Navigate to="/app/products-inventory/stocktakes" replace />,
          },
          { path: 'inventory/stocktakes/:stocktakeId', element: <StocktakeDetailPage /> },
          {
            path: 'inventory/transfers',
            element: <Navigate to="/app/products-inventory/transfers" replace />,
          },
          { path: 'inventory/transfers/:transferId', element: <TransferDetailPage /> },
          {
            path: 'inventory/receiving',
            element: <Navigate to="/app/products-inventory/receiving" replace />,
          },
          {
            path: 'inventory/expiry',
            element: <Navigate to="/app/products-inventory/expiry" replace />,
          },
          { path: 'sales', element: <SalesPage /> },
          { path: 'sales/:saleId', element: <SaleDetailPage /> },
          // Retired modules - preserved for API access but hidden from UI
          // Legacy redirects — employees live under People & Branch
          // Management; salary payments belong to Money Management.
          {
            path: 'employees',
            element: <Navigate to="/app/branches?panel=employees" replace />,
          },
          {
            path: 'employees/salary',
            element: <Navigate to="/app/expenses" replace />,
          },
          // Purchasing and Expenses hidden from navigation but routes preserved for API access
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
          {
            // Money Management — expenses, supplier payments, cash book and
            // the unified financial records viewer (four-card workspace)
            path: 'expenses',
            element: <MoneyManagementPage />,
          },
          {
            path: 'reports',
            element: <ReportsLayout />,
            children: [
              { index: true, element: <ReportsUnifiedPage /> },
              // Legacy report sub-routes redirect into the matching Action
              // Viewer on the module page (?viewer=… deep-links the dialog).
              { path: 'overview', element: <Navigate to="/app/reports?viewer=sales" replace /> },
              { path: 'sales', element: <Navigate to="/app/reports?viewer=sales" replace /> },
              {
                path: 'inventory',
                element: <Navigate to="/app/reports?viewer=inventory" replace />,
              },
              { path: 'products', element: <Navigate to="/app/reports?viewer=sales" replace /> },
              // Hide purchasing and profit-loss reports from inventory-focused scope
              { path: 'purchasing', element: <Navigate to="/app/reports" replace /> },
              {
                path: 'profit-loss',
                element: <Navigate to="/app/reports?viewer=financial" replace />,
              },
              { path: 'branches', element: <Navigate to="/app/reports?viewer=sales" replace /> },
              {
                path: 'activity',
                element: <Navigate to="/app/reports?viewer=inventory" replace />,
              },
              { path: 'forecasts', element: <Navigate to="/app/reports?viewer=ai" replace /> },
              {
                path: 'recommendations',
                element: <Navigate to="/app/reports?viewer=ai" replace />,
              },
            ],
          },
          { path: 'notifications', element: <NotificationsPage /> },
          // People & Branch Management — Employees / Branches / Roles & Access
          {
            path: 'branches',
            element: <PeopleBranchPage />,
          },
          {
            path: 'settings',
            element: <BusinessSettingsLayout />,
            children: [
              { index: true, element: <ProfileSettings /> },
              { path: 'profile', element: <ProfileSettings /> },
              { path: 'preferences', element: <PreferencesSettings /> },
              { path: 'security', element: <SecuritySettings /> },
              { path: 'notifications', element: <NotificationSettings /> },
              { path: 'business', element: <BusinessInfoSettings /> },
              { path: 'branches', element: <BranchSettings /> },
              { path: 'pos', element: <POSSettings /> },
              { path: 'subscription', element: <SubscriptionSettings /> },
            ],
          },
          // AI insights now accessed through Reports module
          { path: 'ai-insights', element: <Navigate to="/app/reports" replace /> },
          // Subscription & billing — dedicated page (settings section links here)
          { path: 'subscription', element: <SubscriptionPage /> },
        ],
      },
    ],
  },
  {
    path: '/platform',
    element: (
      <RequireAuth>
        <RequirePlatformOwner>
          <PlatformLayout />
        </RequirePlatformOwner>
      </RequireAuth>
    ),
    children: [
      { index: true, element: <PlatformOverviewPage /> },
      { path: 'businesses', element: <PlatformBusinessesPage /> },
      { path: 'users', element: <PlatformUsersPage /> },
      { path: 'subscriptions', element: <PlatformSubscriptionsPage /> },
      { path: 'payments', element: <PlatformPaymentsPage /> },
      { path: 'activity', element: <PlatformActivityPage /> },
      { path: 'settings', element: <PlatformSettingsPage /> },
    ],
  },
  {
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

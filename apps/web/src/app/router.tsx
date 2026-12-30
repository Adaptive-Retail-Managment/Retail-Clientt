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

import { ProductsPage } from '../features/catalog/pages/ProductsPage';
import { ProductFormPage } from '../features/catalog/pages/ProductFormPage';
import { ProductDetailPage } from '../features/catalog/pages/ProductDetailPage';
import { CategoriesPage } from '../features/catalog/pages/CategoriesPage';
import { ProductImportPage } from '../features/catalog/pages/ProductImportPage';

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

import { ProductsInventoryLayout } from '../features/products-inventory/pages/ProductsInventoryLayout';
import { ProductsInventoryOverviewPage } from '../features/products-inventory/pages/ProductsInventoryOverviewPage';
import { ProductCataloguePage } from '../features/products-inventory/pages/ProductCataloguePage';
import { StockManagementPage } from '../features/products-inventory/pages/StockManagementPage';
import { StockMovementsPage } from '../features/products-inventory/pages/StockMovementsPage';
import { StockReceivingPage } from '../features/products-inventory/pages/StockReceivingPage';
import { StockAdjustmentsPage } from '../features/products-inventory/pages/StockAdjustmentsPage';
import { StockCountsPage } from '../features/products-inventory/pages/StockCountsPage';
import { TransfersPageWrapper } from '../features/products-inventory/pages/TransfersPage';
import { ExpiryPageWrapper } from '../features/products-inventory/pages/ExpiryPage';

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
import { ProfitLossReportPage } from '../features/reports/pages/ProfitLossReportPage';
import { BranchComparisonPage } from '../features/reports/pages/BranchComparisonPage';
import { ActivityReportPage } from '../features/reports/pages/ActivityReportPage';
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
import { BranchesPage } from '../features/branches/pages/BranchesPage';
import { EmployeesPage } from '../features/employees/pages/EmployeesPage';
import { SalaryPage } from '../features/employees/pages/SalaryPage';
import { ExpensesPage } from '../features/finance/pages/ExpensesPage';
import { AiInsightsPage } from '../features/ai-insights/pages/AiInsightsPage';
import { SubscriptionPage } from '../features/subscription/pages/SubscriptionPage';
import { PaymentInitializePage } from '../features/subscription/pages/PaymentInitializePage';
import { PaymentReturnPage } from '../features/subscription/pages/PaymentReturnPage';
import { BusinessesPage } from '../features/businesses/pages/BusinessesPage';
import { OnboardingPage } from '../features/onboarding/pages/OnboardingPage';

import { RequireAuth, RequireModuleAccess, RequirePermission } from './guards';
import { POS_PERMISSION } from '../features/shell/nav';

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
    // Payment initialization for registration flow — redirects to Chapa checkout.
    path: '/payment/initialize',
    element: <PaymentInitializePage />,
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
          // Unified Products & Inventory module
          {
            path: 'products-inventory',
            element: <ProductsInventoryLayout />,
            children: [
              { index: true, element: <ProductsInventoryOverviewPage /> },
              { path: 'catalogue', element: <ProductCataloguePage /> },
              { path: 'catalogue/new', element: <ProductFormPage /> },
              { path: 'catalogue/import', element: <ProductImportPage /> },
              { path: 'catalogue/categories', element: <CategoriesPage /> },
              { path: 'catalogue/:productId', element: <ProductDetailPage /> },
              { path: 'catalogue/:productId/edit', element: <ProductFormPage /> },
              { path: 'stock', element: <StockManagementPage /> },
              { path: 'movements', element: <StockMovementsPage /> },
              { path: 'receiving', element: <StockReceivingPage /> },
              { path: 'adjustments', element: <StockAdjustmentsPage /> },
              { path: 'stocktakes', element: <StockCountsPage /> },
              { path: 'stocktakes/:stocktakeId', element: <StocktakeDetailPage /> },
              { path: 'transfers', element: <TransfersPageWrapper /> },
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
          { path: 'inventory', element: <Navigate to="/app/products-inventory" replace /> },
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
            path: 'reports',
            element: <ReportsLayout />,
            children: [
              { index: true, element: <ReportsOverviewPage /> },
              { path: 'sales', element: <SalesReportPage /> },
              { path: 'inventory', element: <InventoryReportPage /> },
              { path: 'products', element: <ProductReportPage /> },
              { path: 'purchasing', element: <PurchasingReportPage /> },
              { path: 'profit-loss', element: <ProfitLossReportPage /> },
              { path: 'branches', element: <BranchComparisonPage /> },
              { path: 'activity', element: <ActivityReportPage /> },
            ],
          },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'branches', element: <BranchesPage /> },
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
          { path: 'employees', element: <EmployeesPage /> },
          { path: 'employees/salary', element: <SalaryPage /> },
          { path: 'expenses', element: <ExpensesPage /> },
          { path: 'ai-insights', element: <AiInsightsPage /> },
          { path: 'subscription', element: <SubscriptionPage /> },
        ],
      },
    ],
  },
  // Platform admin routes - temporarily disabled
  // {
  //   path: '/platform',
  //   element: (
  //     <RequireAuth>
  //       <RequirePlatformOwner>
  //         <PlatformLayout />
  //       </RequirePlatformOwner>
  //     </RequireAuth>
  //   ),
  //   children: [
  //     { index: true, element: <PlatformOverviewPage /> },
  //     { path: 'businesses', element: <PlatformBusinessesPage /> },
  //     { path: 'businesses/:businessId', element: <PlatformBusinessDetailPage /> },
  //     { path: 'users', element: <PlatformUsersPage /> },
  //     { path: 'subscriptions', element: <PlatformSubscriptionsPage /> },
  //     { path: 'payments', element: <PlatformPaymentsPage /> },
  //     { path: 'audit-logs', element: <PlatformAuditLogsPage /> },
  //     { path: 'settings', element: <PlatformSettingsPage /> },
  //   ],
  // },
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

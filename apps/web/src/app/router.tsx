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
import { ProductFormModal } from '../features/catalog/pages/ProductFormModal';
import { ProductDetailPage } from '../features/catalog/pages/ProductDetailPage';
import { CategoriesPage } from '../features/catalog/pages/CategoriesPage';
import { ProductImportPage } from '../features/catalog/pages/ProductImportPage';

import { ProductsInventoryLayout } from '../features/inventory/pages/ProductsInventoryLayout';
import { StockFlowPage, ReceivingRedirect } from '../features/inventory/pages/StockFlowPage';
import { AdjustmentsCountsPage } from '../features/inventory/pages/AdjustmentsCountsPage';
import { MovementsPage } from '../features/inventory/pages/MovementsPage';
import { StocktakeDetailPage } from '../features/inventory/pages/StocktakeDetailPage';
import { TransferDetailPage } from '../features/inventory/pages/TransferDetailPage';
import { ExpiryPage } from '../features/inventory/pages/ExpiryPage';

import { SalesLayout } from '../features/pos/pages/SalesLayout';
import { SalesHistoryPage } from '../features/pos/pages/SalesHistoryPage';
import { RegisterSettingsPage } from '../features/pos/pages/RegisterSettingsPage';
import { SalesAnalyticsPage } from '../features/pos/pages/SalesAnalyticsPage';
import { SaleDetailPage } from '../features/pos/pages/SaleDetailPage';

import { PurchasingLayout } from '../features/purchasing/pages/PurchasingLayout';
import { PurchasingOverviewPage } from '../features/purchasing/pages/PurchasingOverviewPage';
import { PurchaseOrdersPage } from '../features/purchasing/pages/PurchaseOrdersPage';
import { PurchaseOrderDrawer } from '../features/purchasing/pages/PurchaseOrderDrawer';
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
import {
  EmployeeBranchLayout,
  EmployeeBranchRedirect,
} from '../features/employees/pages/EmployeeBranchLayout';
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
          {
            // Products & Inventory module — four sections only: product
            // catalogue (with stock visibility/actions), receiving &
            // transfers, adjustments & counts, and stock movements.
            // Legacy inventory routes redirect into the combined sections.
            element: <ProductsInventoryLayout />,
            children: [
              { path: 'products', element: <ProductsPage /> },
              { path: 'products/new', element: <ProductFormModal /> },
              { path: 'products/import', element: <ProductImportPage /> },
              { path: 'products/categories', element: <CategoriesPage /> },
              { path: 'products/:productId', element: <ProductDetailPage /> },
              { path: 'products/:productId/edit', element: <ProductFormModal /> },
              {
                path: 'inventory',
                element: <Outlet />,
                children: [
                  { index: true, element: <Navigate to="/app/inventory/stock-flow" replace /> },
                  { path: 'stock-flow', element: <StockFlowPage /> },
                  { path: 'adjustments', element: <AdjustmentsCountsPage /> },
                  { path: 'movements', element: <MovementsPage /> },
                  // Pharmacy-only expiry/quarantine workflow — kept reachable
                  // (e.g. from the dashboard) without a module tab.
                  { path: 'expiry', element: <ExpiryPage /> },
                  // Legacy routes → combined sections (deep links preserved).
                  { path: 'receiving', element: <ReceivingRedirect /> },
                  {
                    path: 'transfers',
                    element: <Navigate to="/app/inventory/stock-flow?tab=transfer" replace />,
                  },
                  { path: 'transfers/:transferId', element: <TransferDetailPage /> },
                  {
                    path: 'stocktakes',
                    element: <Navigate to="/app/inventory/adjustments?tab=count" replace />,
                  },
                  { path: 'stocktakes/:stocktakeId', element: <StocktakeDetailPage /> },
                  {
                    path: 'stock',
                    element: <Navigate to="/app/inventory/adjustments?tab=adjust" replace />,
                  },
                ],
              },
            ],
          },
          {
            // Sales module — three sections only: sales history, register
            // settings and sales analytics & reports (analytics, reports,
            // pending sync and exceptions are internal tabs of the last
            // section). The POS checkout remains the separate /pos route.
            element: <SalesLayout />,
            children: [
              { index: true, element: <SalesHistoryPage /> },
              { path: 'registers', element: <RegisterSettingsPage /> },
              { path: 'analytics', element: <SalesAnalyticsPage /> },
            ],
          },
          // Sale detail stays a standalone page (receipt, returns) outside
          // the section tab bar; deep links keep working.
          { path: 'sales/:saleId', element: <SaleDetailPage /> },
          {
            // Purchasing & Expenses module — one tab bar across purchasing
            // and business expenses; all existing routes are preserved.
            element: <PurchasingLayout />,
            children: [
              {
                path: 'purchasing',
                element: <Outlet />,
                children: [
                  { index: true, element: <PurchasingOverviewPage /> },
                  { path: 'orders', element: <PurchaseOrdersPage /> },
                  { path: 'orders/new', element: <PurchaseOrderDrawer /> },
                  { path: 'orders/:orderId', element: <PurchaseOrderDetailPage /> },
                  { path: 'orders/:orderId/edit', element: <PurchaseOrderDrawer /> },
                  { path: 'suppliers', element: <SuppliersPage /> },
                  { path: 'suppliers/:supplierId', element: <SupplierDetailPage /> },
                ],
              },
              { path: 'expenses', element: <ExpensesPage /> },
            ],
          },
          {
            // Financial Reports & AI Insights module — report categories and
            // AI insights share one tab bar; all existing routes preserved.
            element: <ReportsLayout />,
            children: [
              {
                path: 'reports',
                element: <Outlet />,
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
              { path: 'ai-insights', element: <AiInsightsPage /> },
            ],
          },
          { path: 'notifications', element: <NotificationsPage /> },
          {
            // Employee & Branch Management module — /app/people redirects to
            // the first section the caller's role and plan allow.
            element: <EmployeeBranchLayout />,
            children: [
              { path: 'people', element: <EmployeeBranchRedirect /> },
              { path: 'employees', element: <EmployeesPage /> },
              { path: 'employees/salary', element: <SalaryPage /> },
              { path: 'branches', element: <BranchesPage /> },
            ],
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

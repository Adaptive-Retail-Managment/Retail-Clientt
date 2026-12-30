import type { TranslationKey } from '../../lib/i18n/en';

/**
 * Management-shell navigation. Visibility is filtered by the active
 * membership's role permissions (ROLE_PERMISSIONS) — cashier roles never see
 * this nav at all (they get the POS workspace instead).
 *
 * `permission` / `anyOf` reference the planned permission keys in
 * app/contexts/session.tsx. Server-side authorization remains authoritative.
 */
export interface NavItem {
  to: string;
  labelKey: TranslationKey;
  /** Permission required, or any-of list when `anyOf` is set. */
  permission?: string;
  anyOf?: readonly string[];
  /**
   * Demo-mode plan entitlements (subscription.feature.* keys from
   * SUBSCRIPTION_PLANS). The item is plan-locked when the active demo
   * business's plan includes none of them. API mode ignores this — real
   * entitlements are enforced server-side.
   */
  planFeatures?: readonly string[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/app', labelKey: 'nav.overview' },
  { to: '/app/businesses', labelKey: 'nav.businesses' },
  {
    to: '/app/products',
    labelKey: 'nav.products',
    anyOf: ['catalog.manage', 'catalog.view'],
  },
  {
    // Inventory covers business-wide records (owner) and physical
    // branch operations (manager) — one module, role-gated inside.
    to: '/app/inventory',
    labelKey: 'nav.inventory',
    anyOf: ['inventory.manage', 'inventory.records', 'inventory.physical'],
  },
  { to: '/app/sales', labelKey: 'nav.sales', permission: 'sales.view' },
  {
    to: '/app/purchasing',
    labelKey: 'nav.purchasing',
    anyOf: ['purchasing.manage', 'purchasing.records', 'purchasing.prepare'],
    planFeatures: ['subscription.feature.purchasing'],
  },
  {
    to: '/app/employees',
    labelKey: 'nav.employees',
    permission: 'employees.manage',
    planFeatures: ['subscription.feature.employees'],
  },
  {
    to: '/app/branches',
    labelKey: 'nav.branches',
    permission: 'business.manage',
  },
  {
    to: '/app/expenses',
    labelKey: 'nav.expenses',
    permission: 'expenses.manage',
    planFeatures: ['subscription.feature.expenses'],
  },
  {
    to: '/app/reports',
    labelKey: 'nav.reports',
    anyOf: ['reports.view', 'reports.branch'],
    // Starter includes basic reports only; Growth/Business include full.
    planFeatures: ['subscription.feature.reports', 'subscription.feature.reportsBasic'],
  },
  {
    to: '/app/ai-insights',
    labelKey: 'nav.aiInsights',
    permission: 'ai.insights',
    planFeatures: ['subscription.feature.aiInsights'],
  },
  {
    to: '/app/settings',
    labelKey: 'nav.settings',
    anyOf: ['business.settings', 'business.settings.digital'],
  },
  {
    to: '/app/subscription',
    labelKey: 'nav.subscription',
    permission: 'subscription.manage',
  },
  { to: '/app/notifications', labelKey: 'nav.notifications' },
];

/**
 * Business-user sidebar modules — exactly six top-level entries plus the
 * separate POS entry point. Each module groups several NAV_ITEMS routes
 * under one label; the routes themselves (and their permission/plan
 * guards) are unchanged.
 *
 * `activePrefixes` lists the route prefixes that highlight the module —
 * the literal '/app' prefix matches the overview route exactly so it
 * doesn't claim every /app/* path.
 */
export interface ModuleNavItem {
  to: string;
  labelKey: TranslationKey;
  permission?: string;
  anyOf?: readonly string[];
  planFeatures?: readonly string[];
  activePrefixes: readonly string[];
}

export const MODULE_NAV: readonly ModuleNavItem[] = [
  {
    to: '/app',
    labelKey: 'nav.overview',
    activePrefixes: ['/app'],
  },
  {
    to: '/app/products',
    labelKey: 'nav.productsInventory',
    anyOf: [
      'catalog.manage',
      'catalog.view',
      'inventory.manage',
      'inventory.records',
      'inventory.physical',
    ],
    activePrefixes: ['/app/products', '/app/inventory'],
  },
  {
    to: '/app/sales',
    labelKey: 'nav.sales',
    permission: 'sales.view',
    activePrefixes: ['/app/sales'],
  },
  {
    to: '/app/purchasing',
    labelKey: 'nav.purchasingExpenses',
    anyOf: [
      'purchasing.manage',
      'purchasing.records',
      'purchasing.prepare',
      'expenses.manage',
    ],
    planFeatures: ['subscription.feature.purchasing', 'subscription.feature.expenses'],
    activePrefixes: ['/app/purchasing', '/app/expenses'],
  },
  {
    to: '/app/reports',
    labelKey: 'nav.financialInsights',
    anyOf: ['reports.view', 'reports.branch', 'ai.insights'],
    planFeatures: [
      'subscription.feature.reports',
      'subscription.feature.reportsBasic',
      'subscription.feature.aiInsights',
    ],
    activePrefixes: ['/app/reports', '/app/ai-insights'],
  },
  {
    to: '/app/people',
    labelKey: 'nav.peopleBranches',
    anyOf: ['employees.manage', 'business.manage'],
    planFeatures: ['subscription.feature.employees'],
    activePrefixes: ['/app/people', '/app/employees', '/app/branches'],
  },
];

/** Whether `pathname` falls under one of the module's active prefixes. */
export function moduleMatchesPath(
  module: Pick<ModuleNavItem, 'activePrefixes'>,
  pathname: string,
): boolean {
  return module.activePrefixes.some((prefix) =>
    prefix === '/app' ? pathname === '/app' : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** POS is a separate full-screen workspace for till operators. */
export const POS_PERMISSION = 'pos.access';
export const POS_ROUTE = '/pos';

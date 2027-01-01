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
  /** Pinned to the bottom of the sidebar instead of the main module list. */
  pinnedBottom?: boolean;
}

/**
 * Exactly six management modules plus POS & Sales pinned at the bottom.
 * POS & Sales is not a seventh module — it is a pinned entry that opens the
 * dedicated POS workspace.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/app', labelKey: 'nav.overview' },
  {
    // Products & Inventory — unified product catalog and stock visibility
    to: '/app/products-inventory',
    labelKey: 'nav.productsInventory',
    anyOf: [
      'catalog.manage',
      'catalog.view',
      'inventory.manage',
      'inventory.records',
      'inventory.physical',
    ],
  },
  {
    // Stock Operations — stock levels, movements, adjustments, counts,
    // transfers and expiry (all under the products-inventory section)
    to: '/app/products-inventory/stock',
    labelKey: 'nav.stockOperations',
    anyOf: ['inventory.manage', 'inventory.records', 'inventory.physical'],
  },
  {
    // Money Management — expenses, supplier payments, cash book and the
    // unified financial records viewer. Financial administration is
    // owner-only; managers keep read access via Reports & Intelligence.
    to: '/app/expenses',
    labelKey: 'nav.moneyManagement',
    permission: 'expenses.manage',
  },
  {
    // People & Branch Management — branches and employee access (no salary)
    to: '/app/branches',
    labelKey: 'nav.peopleBranch',
    anyOf: ['business.manage', 'employees.manage'],
    planFeatures: ['subscription.feature.employees'],
  },
  {
    // Reports & Intelligence — sales, inventory, branch and AI insights
    to: '/app/reports',
    labelKey: 'nav.reportsIntelligence',
    anyOf: ['reports.view', 'reports.branch', 'ai.insights'],
    planFeatures: [
      'subscription.feature.reports',
      'subscription.feature.reportsBasic',
      'subscription.feature.aiInsights',
    ],
  },
  {
    // POS & Sales — pinned at the bottom; opens the dedicated POS workspace
    to: '/pos',
    labelKey: 'nav.posSales',
    permission: 'pos.access',
    pinnedBottom: true,
  },
];

/**
 * Permission gates for routes that no longer have a dedicated sidebar entry
 * but must keep their original (stricter) access rules. Stock Receiving is
 * reached through in-page actions and direct URLs; it previously required
 * inventory.manage/inventory.records, which is narrower than the parent
 * Products & Inventory module, so the gate is preserved here.
 */
export const ROUTE_PERMISSION_GATES: readonly NavItem[] = [
  {
    to: '/app/products-inventory/receiving',
    labelKey: 'nav.stockReceiving',
    anyOf: ['inventory.manage', 'inventory.records'],
  },
];

/**
 * Longest-prefix nav match for a pathname — the same resolution used by
 * RequireModuleAccess, the demo switchers and the sidebar's active state.
 * NAV_ITEMS are checked together with ROUTE_PERMISSION_GATES so hidden
 * sub-routes keep their original permission requirements.
 */
export function navItemForPath(pathname: string): NavItem | undefined {
  return [...NAV_ITEMS, ...ROUTE_PERMISSION_GATES]
    .filter((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0];
}

/** POS is a separate full-screen workspace for till operators. */
export const POS_PERMISSION = 'pos.access';
export const POS_ROUTE = '/pos';

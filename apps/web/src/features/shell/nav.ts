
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
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/app', labelKey: 'nav.overview' },
  {
    to: '/app/products',
    labelKey: 'nav.products',
    anyOf: ['catalog.manage', 'catalog.view'],
  },
  {
    // Inventory covers both digital records (owner/admin) and physical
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
  },
  { to: '/app/employees', labelKey: 'nav.employees', permission: 'employees.manage' },
  {
    to: '/app/reports',
    labelKey: 'nav.reports',
    anyOf: ['reports.view', 'reports.branch'],
  },
  { to: '/app/ai-insights', labelKey: 'nav.aiInsights', permission: 'ai.insights' },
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

/** POS is a separate full-screen workspace for till operators. */
export const POS_PERMISSION = 'pos.access';
export const POS_ROUTE = '/pos';

import { describe, expect, it } from 'vitest';
import { pathAllowed } from './DemoExperienceSwitcher';
import type { AppRole } from '../../../app/contexts/session';

/**
 * Nine-combination matrix: plan entitlement AND role permission must both
 * hold. Mirrors RequireModuleAccess + the sidebar's NAV_ITEMS rules.
 */
const PLANS = ['starter', 'growth', 'business'] as const;
const ROLES: AppRole[] = ['owner', 'manager', 'cashier'];

describe('demo experience matrix (plan × role)', () => {
  it.each(PLANS.flatMap((p) => ROLES.map((r) => [p, r] as const)))(
    '%s plan / %s role',
    (plan, role) => {
      // POS is in every plan; every role with pos.access may open it.
      // (/pos resolves to the pinned POS & Sales nav item → pos.access.)
      expect(pathAllowed('/pos', role, plan)).toBe(true);

      // Reports: every plan includes at least reportsBasic.
      const reportsOk = role !== 'cashier';
      expect(pathAllowed('/app/reports', role, plan)).toBe(reportsOk);

      // Dashboard is always allowed.
      expect(pathAllowed('/app', role, plan)).toBe(true);

      // Products & Stock: requires catalog.view or inventory.* permissions
      const inventoryOk = role !== 'cashier';
      expect(pathAllowed('/app/products-inventory', role, plan)).toBe(inventoryOk);

      // Stock Receiving: hidden-route gate requires inventory.manage/records
      // (owner only) — preserved after it left the sidebar.
      const receivingOk = role === 'owner';
      expect(pathAllowed('/app/products-inventory/receiving', role, plan)).toBe(receivingOk);

      // Stock Operations: requires inventory.manage or inventory.physical
      const operationsOk = role === 'owner' || role === 'manager';
      expect(pathAllowed('/app/products-inventory/stock', role, plan)).toBe(operationsOk);

      // Branch & Access: requires employees.manage or business.manage plus plan
      const branchAccessOk = role === 'owner' && plan !== 'starter';
      expect(pathAllowed('/app/branches', role, plan)).toBe(branchAccessOk);
    },
  );
});

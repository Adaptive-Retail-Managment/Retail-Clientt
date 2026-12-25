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
      // (pathAllowed treats /pos as outside the /app nav map → allowed.)
      expect(pathAllowed('/pos', role, plan)).toBe(true);

      // Reports: every plan includes at least reportsBasic.
      const reportsOk = role !== 'cashier';
      expect(pathAllowed('/app/reports', role, plan)).toBe(reportsOk);

      // Purchasing: role needs purchasing.* (owner+manager); plan needs
      // the purchasing feature (growth+business, not starter).
      const purchasingExpected = role !== 'cashier' && plan !== 'starter';
      expect(pathAllowed('/app/purchasing', role, plan)).toBe(purchasingExpected);

      // Purchasing REPORT is a sub-route gate: same plan requirement even
      // though /app/reports itself is available on every plan.
      expect(pathAllowed('/app/reports/purchasing', role, plan)).toBe(
        reportsOk && plan !== 'starter',
      );

      // Employees: owner-only permission AND growth+business plan.
      expect(pathAllowed('/app/employees', role, plan)).toBe(
        role === 'owner' && plan !== 'starter',
      );

      // AI insights: owner-only permission AND business plan only.
      expect(pathAllowed('/app/ai-insights', role, plan)).toBe(
        role === 'owner' && plan === 'business',
      );

      // Dashboard is always allowed.
      expect(pathAllowed('/app', role, plan)).toBe(true);
    },
  );
});

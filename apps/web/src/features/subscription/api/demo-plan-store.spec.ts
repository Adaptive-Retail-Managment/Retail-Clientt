import { beforeEach, describe, expect, it } from 'vitest';
import {
  getDemoPlanId,
  setDemoPlanId,
  demoPlanAllows,
  demoBranchActivatable,
  demoPlanGateFor,
  planFeaturesInclude,
  requiredPlanFor,
} from './demo-plan-store';
import { SUBSCRIPTION_PLANS } from './subscription-plans';

const BIZ = 'biz-1';
const KEY = 'arp.demo.billing.v1';

describe('demo-plan-store', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to growth when no subscription exists', () => {
    expect(getDemoPlanId(BIZ)).toBe('growth');
    expect(getDemoPlanId(null)).toBe('growth');
  });

  it('sets and reads the plan per business', () => {
    setDemoPlanId(BIZ, 'starter');
    expect(getDemoPlanId(BIZ)).toBe('starter');
    expect(getDemoPlanId('other-biz')).toBe('growth');
  });

  it('preserves existing subscription fields when switching plans', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        [BIZ]: {
          subscription: {
            businessId: BIZ,
            planId: 'growth',
            status: 'trialing',
            billingCycle: 'yearly',
            cancelAtPeriodEnd: true,
          },
          attempts: [{ id: 'a1' }],
        },
      }),
    );
    setDemoPlanId(BIZ, 'business');
    const store = JSON.parse(window.localStorage.getItem(KEY)!);
    const sub = store[BIZ].subscription;
    expect(sub.planId).toBe('business');
    expect(sub.status).toBe('trialing');
    expect(sub.billingCycle).toBe('yearly');
    expect(sub.cancelAtPeriodEnd).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(KEY)!)[BIZ].attempts).toHaveLength(1);
  });

  it('ignores unknown plan ids', () => {
    setDemoPlanId(BIZ, 'starter');
    setDemoPlanId(BIZ, 'platinum');
    expect(getDemoPlanId(BIZ)).toBe('starter');
  });

  it('demoPlanAllows reflects real plan feature keys', () => {
    // Starter: pos/catalog/inventory + full reports, no AI.
    setDemoPlanId(BIZ, 'starter');
    expect(demoPlanAllows(BIZ, ['subscription.feature.purchasing'])).toBe(false);
    expect(demoPlanAllows(BIZ, ['subscription.feature.employees'])).toBe(false);
    expect(demoPlanAllows(BIZ, ['subscription.feature.aiInsights'])).toBe(false);
    expect(demoPlanAllows(BIZ, ['subscription.feature.reports'])).toBe(true);
    expect(
      demoPlanAllows(BIZ, ['subscription.feature.reports', 'subscription.feature.reportsBasic']),
    ).toBe(true);

    // Growth: full reports AND aiInsights (corrected entitlement).
    setDemoPlanId(BIZ, 'growth');
    expect(demoPlanAllows(BIZ, ['subscription.feature.reports'])).toBe(true);
    expect(demoPlanAllows(BIZ, ['subscription.feature.aiInsights'])).toBe(true);

    // Business: everything including aiInsights.
    setDemoPlanId(BIZ, 'business');
    expect(demoPlanAllows(BIZ, ['subscription.feature.purchasing'])).toBe(true);
    expect(demoPlanAllows(BIZ, ['subscription.feature.aiInsights'])).toBe(true);
  });

  it('every catalog plan id round-trips', () => {
    for (const plan of SUBSCRIPTION_PLANS) {
      setDemoPlanId(BIZ, plan.id);
      expect(getDemoPlanId(BIZ)).toBe(plan.id);
    }
  });

  it('branch limits match the authoritative plan definitions', () => {
    const limits = Object.fromEntries(SUBSCRIPTION_PLANS.map((p) => [p.id, p.maxBranches]));
    expect(limits).toEqual({ starter: 1, growth: 3, business: 10 });
  });

  it('demoBranchActivatable enforces limits without deactivating', () => {
    // Starter: only branch index 0 may be activated.
    expect(demoBranchActivatable(0, 1, false)).toBe(true);
    expect(demoBranchActivatable(1, 1, false)).toBe(false);
    expect(demoBranchActivatable(2, 1, false)).toBe(false);
    // An already-active over-limit branch stays activatable (no data loss).
    expect(demoBranchActivatable(1, 1, true)).toBe(true);

    // Growth: indexes 0-2 allowed.
    expect(demoBranchActivatable(2, 3, false)).toBe(true);
    expect(demoBranchActivatable(3, 3, false)).toBe(false);

    // Business: indexes 0-9 allowed.
    expect(demoBranchActivatable(9, 10, false)).toBe(true);
    expect(demoBranchActivatable(10, 10, false)).toBe(false);
  });

  it('downgrading plans preserves the stored subscription fields', () => {
    setDemoPlanId(BIZ, 'business');
    setDemoPlanId(BIZ, 'starter');
    expect(getDemoPlanId(BIZ)).toBe('starter');
    const store = JSON.parse(window.localStorage.getItem(KEY)!);
    // Billing data itself is untouched by plan switches.
    expect(store[BIZ].subscription.planId).toBe('starter');
    expect(store[BIZ].subscription.status).toBe('trialing');
  });

  it('sub-route gates resolve the purchasing report correctly', () => {
    expect(demoPlanGateFor('/app/reports/purchasing')?.features).toEqual([
      'subscription.feature.purchasing',
    ]);
    expect(demoPlanGateFor('/app/reports/purchasing/123')).not.toBeNull();
    expect(demoPlanGateFor('/app/reports/sales')).toBeNull();
    expect(demoPlanGateFor('/app/purchasing/orders')).toBeNull();
  });

  it('planFeaturesInclude and requiredPlanFor use real feature keys', () => {
    expect(planFeaturesInclude('starter', ['subscription.feature.purchasing'])).toBe(false);
    expect(planFeaturesInclude('growth', ['subscription.feature.purchasing'])).toBe(true);
    expect(planFeaturesInclude('starter', ['subscription.feature.reportsBasic'])).toBe(true);
    expect(requiredPlanFor(['subscription.feature.purchasing'])?.id).toBe('growth');
    expect(requiredPlanFor(['subscription.feature.aiInsights'])?.id).toBe('growth');
    expect(requiredPlanFor(['subscription.feature.pos'])?.id).toBe('starter');
  });
});

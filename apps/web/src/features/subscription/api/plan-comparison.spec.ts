import { describe, expect, it } from 'vitest';
import {
  PLAN_COMPARISON_ROWS,
  gainedFeatureKeys,
  lostFeatureKeys,
  planComparisonCell,
  planRank,
} from './plan-comparison';
import { SUBSCRIPTION_PLANS, findPlan } from './subscription-plans';

const starter = findPlan('starter')!;
const growth = findPlan('growth')!;
const business = findPlan('business')!;

describe('PLAN_COMPARISON_ROWS', () => {
  it('covers the authoritative capability set', () => {
    expect(PLAN_COMPARISON_ROWS.map((r) => r.key)).toEqual([
      'pos',
      'catalog',
      'inventory',
      'reportsBasic',
      'reports',
      'purchasing',
      'employees',
      'expenses',
      'aiInsights',
      'branches',
      'prioritySupport',
    ]);
  });

  it('every feature row maps to a real catalog featureKey', () => {
    for (const row of PLAN_COMPARISON_ROWS.filter((r) => r.kind === 'feature')) {
      expect(row.featureKey).toBeTruthy();
      for (const plan of SUBSCRIPTION_PLANS) {
        expect(typeof planComparisonCell(plan, row)).toBe('boolean');
      }
    }
  });
});

describe('planComparisonCell', () => {
  it('matches the authoritative matrix', () => {
    const cell = (planId: string, key: string) => {
      const row = PLAN_COMPARISON_ROWS.find((r) => r.key === key)!;
      return planComparisonCell(findPlan(planId)!, row);
    };
    // Purchasing: starter no, growth/business yes
    expect(cell('starter', 'purchasing')).toBe(false);
    expect(cell('growth', 'purchasing')).toBe(true);
    expect(cell('business', 'purchasing')).toBe(true);
    // AI insights: business only
    expect(cell('starter', 'aiInsights')).toBe(false);
    expect(cell('growth', 'aiInsights')).toBe(false);
    expect(cell('business', 'aiInsights')).toBe(true);
    // Reports split: basic everywhere, full on growth+
    expect(cell('starter', 'reportsBasic')).toBe(true);
    expect(cell('starter', 'reports')).toBe(false);
    expect(cell('growth', 'reports')).toBe(true);
    // Core modules everywhere
    for (const key of ['pos', 'catalog', 'inventory']) {
      expect(cell('starter', key)).toBe(true);
      expect(cell('growth', key)).toBe(true);
      expect(cell('business', key)).toBe(true);
    }
    // Branch limits
    expect(cell('starter', 'branches')).toBe(1);
    expect(cell('growth', 'branches')).toBe(3);
    expect(cell('business', 'branches')).toBe(10);
    // Priority support: business only
    expect(cell('starter', 'prioritySupport')).toBe(false);
    expect(cell('business', 'prioritySupport')).toBe(true);
  });
});

describe('planRank / gained / lost', () => {
  it('orders plans starter < growth < business', () => {
    expect(planRank('starter')).toBeLessThan(planRank('growth'));
    expect(planRank('growth')).toBeLessThan(planRank('business'));
  });

  it('gained/lost feature keys reflect real catalog differences', () => {
    expect(gainedFeatureKeys(starter, growth)).toEqual([
      'subscription.feature.purchasing',
      'subscription.feature.reports',
      'subscription.feature.multiBranch',
      'subscription.feature.employees',
      'subscription.feature.expenses',
    ]);
    expect(lostFeatureKeys(growth, starter)).toEqual(gainedFeatureKeys(starter, growth));
    expect(gainedFeatureKeys(growth, business)).toEqual([
      'subscription.feature.aiInsights',
      'subscription.feature.prioritySupport',
    ]);
  });
});

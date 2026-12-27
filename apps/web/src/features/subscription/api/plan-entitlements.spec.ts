import { describe, expect, it } from 'vitest';
import { apiPlanAllows, apiSubscriptionGrants } from './plan-entitlements';
import type { SessionPlanInfo } from '../../../app/contexts/session';

function plan(overrides: Partial<SessionPlanInfo> = {}): SessionPlanInfo {
  return {
    code: 'growth',
    name: 'Growth',
    status: 'ACTIVE',
    trialEndsAt: null,
    featureKeys: [
      'pos',
      'catalog',
      'inventory',
      'purchasing',
      'reports',
      'multi_branch',
      'employees',
      'branches',
    ],
    branchLimit: 3,
    ...overrides,
  };
}

describe('apiPlanAllows', () => {
  it('undefined plan (demo/legacy) is not gated', () => {
    expect(apiPlanAllows(undefined, ['subscription.feature.purchasing'])).toBe(true);
  });

  it('null plan (no subscription) denies gated features', () => {
    expect(apiPlanAllows(null, ['subscription.feature.purchasing'])).toBe(false);
  });

  it('allows features present in the plan (any-of semantics)', () => {
    expect(
      apiPlanAllows(plan(), ['subscription.feature.reports', 'subscription.feature.reportsBasic']),
    ).toBe(true);
    expect(apiPlanAllows(plan(), ['subscription.feature.purchasing'])).toBe(true);
    expect(apiPlanAllows(plan(), ['subscription.feature.employees'])).toBe(true);
  });

  it('denies features missing from the plan', () => {
    expect(apiPlanAllows(plan(), ['subscription.feature.aiInsights'])).toBe(false);
  });

  it('maps frontend keys to backend PlanFeature keys', () => {
    const starter = plan({
      code: 'starter',
      featureKeys: ['pos', 'catalog', 'inventory', 'reports_basic', 'branches'],
    });
    expect(apiPlanAllows(starter, ['subscription.feature.purchasing'])).toBe(false);
    expect(apiPlanAllows(starter, ['subscription.feature.reportsBasic'])).toBe(true);
    expect(
      apiPlanAllows(starter, ['subscription.feature.reports', 'subscription.feature.reportsBasic']),
    ).toBe(true);
  });

  it.each(['SUSPENDED', 'CANCELLED', 'EXPIRED'] as const)('denies when status is %s', (status) => {
    expect(apiPlanAllows(plan({ status }), ['subscription.feature.purchasing'])).toBe(false);
  });

  it('TRIALING grants while unexpired and denies after trialEndsAt', () => {
    const future = new Date(Date.now() + 86400_000).toISOString();
    const past = new Date(Date.now() - 1000).toISOString();
    expect(
      apiPlanAllows(plan({ status: 'TRIALING', trialEndsAt: future }), [
        'subscription.feature.purchasing',
      ]),
    ).toBe(true);
    expect(
      apiPlanAllows(plan({ status: 'TRIALING', trialEndsAt: past }), [
        'subscription.feature.purchasing',
      ]),
    ).toBe(false);
  });

  it('PAST_DUE still grants (mirrors backend grace semantics)', () => {
    expect(apiPlanAllows(plan({ status: 'PAST_DUE' }), ['subscription.feature.purchasing'])).toBe(
      true,
    );
  });
});

describe('apiSubscriptionGrants', () => {
  it('mirrors backend status rules', () => {
    expect(apiSubscriptionGrants(plan({ status: 'ACTIVE' }))).toBe(true);
    expect(apiSubscriptionGrants(plan({ status: 'PAST_DUE' }))).toBe(true);
    expect(apiSubscriptionGrants(plan({ status: 'SUSPENDED' }))).toBe(false);
  });
});

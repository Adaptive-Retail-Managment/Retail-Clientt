import { beforeEach, describe, expect, it } from 'vitest';
import { DemoSubscriptionService, DemoSubscriptionError } from './demo-subscription.service';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import { SUBSCRIPTION_PLANS, priceFor } from './subscription-plans';

const OWNER: ReportsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ['subscription.manage'],
  branchIds: [],
};

const MANAGER: ReportsActor = {
  userId: 'u2',
  displayName: 'Manager',
  permissions: ['reports.branch'],
  branchIds: ['br1'],
};

const BIZ = 'biz-sub-test';

describe('DemoSubscriptionService', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('rejects non-owners on every operation', async () => {
    const svc = new DemoSubscriptionService(MANAGER);
    await expect(svc.getSnapshot(BIZ)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(svc.initiatePayment(BIZ, 'growth', 'monthly')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(svc.setCancelAtPeriodEnd(BIZ, true)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(new DemoSubscriptionService(null).getSnapshot(BIZ)).rejects.toBeInstanceOf(
      DemoSubscriptionError,
    );
  });

  it('seeds a trialing subscription snapshot', async () => {
    const svc = new DemoSubscriptionService(OWNER);
    const snap = await svc.getSnapshot(BIZ);
    expect(snap.subscription?.status).toBe('trialing');
    expect(snap.subscription?.planId).toBe('growth');
    expect(snap.pendingAttempt).toBeNull();
  });

  it('creates a pending ETB payment attempt for a valid plan', async () => {
    const svc = new DemoSubscriptionService(OWNER);
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === 'starter')!;
    const attempt = await svc.initiatePayment(BIZ, 'starter', 'yearly');
    expect(attempt.status).toBe('pending');
    expect(attempt.amountEtb).toBe(priceFor(plan, 'yearly'));
    expect(attempt.provider).toBe('manual');
    expect(attempt.reference).toMatch(/^SUB-/);
    // Second pending attempt is rejected.
    await expect(svc.initiatePayment(BIZ, 'growth', 'monthly')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(svc.initiatePayment(BIZ, 'nope', 'monthly')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('confirming payment activates the plan and extends the period', async () => {
    const svc = new DemoSubscriptionService(OWNER);
    const before = await svc.getSnapshot(BIZ);
    const endBefore = new Date(before.subscription!.currentPeriodEnd).getTime();

    const attempt = await svc.initiatePayment(BIZ, 'business', 'monthly');
    const paid = await svc.confirmPayment(BIZ, attempt.id);
    expect(paid.status).toBe('paid');
    expect(paid.paidAt).toBeTruthy();

    const after = await svc.getSnapshot(BIZ);
    const sub = after.subscription!;
    expect(sub.status).toBe('active');
    expect(sub.planId).toBe('business');
    expect(sub.billingCycle).toBe('monthly');
    // Period extends from the later of now / previous end — trial end wins.
    expect(new Date(sub.currentPeriodEnd).getTime()).toBeGreaterThan(endBefore);
    // Attempt leaves pending; history records the payment.
    expect(after.pendingAttempt).toBeNull();
    expect(
      after.history.some((h) => h.reference === attempt.reference && h.status === 'paid'),
    ).toBe(true);
    // Confirming twice fails.
    await expect(svc.confirmPayment(BIZ, attempt.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('cancelAttempt voids a pending payment without touching the subscription', async () => {
    const svc = new DemoSubscriptionService(OWNER);
    const attempt = await svc.initiatePayment(BIZ, 'starter', 'monthly');
    const cancelled = await svc.cancelAttempt(BIZ, attempt.id);
    expect(cancelled.status).toBe('cancelled');
    const snap = await svc.getSnapshot(BIZ);
    expect(snap.pendingAttempt).toBeNull();
    expect(snap.subscription?.status).toBe('trialing');
  });

  it('toggles cancel-at-period-end and reports history', async () => {
    const svc = new DemoSubscriptionService(OWNER);
    const sub = await svc.setCancelAtPeriodEnd(BIZ, true);
    expect(sub.cancelAtPeriodEnd).toBe(true);
    const back = await svc.setCancelAtPeriodEnd(BIZ, false);
    expect(back.cancelAtPeriodEnd).toBe(false);
    const snap = await svc.getSnapshot(BIZ);
    expect(Array.isArray(snap.history)).toBe(true);
  });
});

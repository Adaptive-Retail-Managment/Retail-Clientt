import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportsActor } from '../../reports/api/demo-reports.service';

vi.mock('../../../lib/api-payments', () => ({
  apiGetSubscriptionOverview: vi.fn(),
  apiInitializePayment: vi.fn(),
  apiVerifyPayment: vi.fn(),
  apiSetSubscriptionCancelAtPeriodEnd: vi.fn(),
  apiCancelPaymentAttempt: vi.fn(),
  apiSchedulePlanChange: vi.fn(),
  apiCancelPlanChange: vi.fn(),
}));

import {
  apiCancelPaymentAttempt,
  apiCancelPlanChange,
  apiGetSubscriptionOverview,
  apiInitializePayment,
  apiSchedulePlanChange,
  apiSetSubscriptionCancelAtPeriodEnd,
  apiVerifyPayment,
} from '../../../lib/api-payments';
import { ApiSubscriptionService } from './api-subscription.service';
import { DemoSubscriptionError } from './demo-subscription.service';

const OWNER: ReportsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ['subscription.manage'],
  branchIds: [],
};

const overview = {
  subscription: {
    id: 'sub-1',
    planCode: 'growth',
    planName: 'Growth',
    status: 'ACTIVE' as const,
    billingCycle: 'MONTHLY' as const,
    trialEndsAt: null,
    currentPeriodStart: '2026-01-01T00:00:00Z',
    currentPeriodEnd: '2026-02-01T00:00:00Z',
    cancelAtPeriodEnd: false,
    createdAt: '2026-01-01T00:00:00Z',
  },
  usage: { activeBranches: 2, branchLimit: 3 },
  pendingPlanChange: null,
  attempts: [
    {
      id: 'att-1',
      txRef: 'tx-abc',
      planCode: 'growth',
      planName: 'Growth',
      billingCycle: 'MONTHLY' as const,
      amount: 1499,
      currency: 'ETB',
      status: 'SUCCESS' as const,
      createdAt: '2026-01-01T00:00:00Z',
      verifiedAt: '2026-01-01T00:05:00Z',
    },
    {
      id: 'att-2',
      txRef: 'tx-def',
      planCode: 'business',
      planName: 'Business',
      billingCycle: 'ANNUAL' as const,
      amount: 29990,
      currency: 'ETB',
      status: 'PENDING' as const,
      createdAt: '2026-02-01T00:00:00Z',
      verifiedAt: null,
    },
  ],
};

describe('ApiSubscriptionService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('maps the backend overview into a snapshot with usage', async () => {
    vi.mocked(apiGetSubscriptionOverview).mockResolvedValue(overview);
    const snap = await new ApiSubscriptionService(OWNER).getSnapshot('biz-1');
    expect(snap.subscription).toMatchObject({
      planId: 'growth',
      status: 'active',
      billingCycle: 'monthly',
    });
    expect(snap.usage).toEqual({ activeBranches: 2, branchLimit: 3 });
    expect(snap.pendingAttempt).toMatchObject({
      id: 'att-2',
      status: 'pending',
      provider: 'chapa',
      reference: 'tx-def',
      amountEtb: 29990,
      cycle: 'yearly',
    });
    expect(snap.history).toHaveLength(1);
    expect(snap.history[0]).toMatchObject({ kind: 'payment', status: 'paid', amountEtb: 1499 });
  });

  it('returns null subscription when the business has none', async () => {
    vi.mocked(apiGetSubscriptionOverview).mockResolvedValue({
      ...overview,
      subscription: null,
      attempts: [],
    });
    const snap = await new ApiSubscriptionService(OWNER).getSnapshot('biz-1');
    expect(snap.subscription).toBeNull();
    expect(snap.pendingAttempt).toBeNull();
  });

  it('denies non-owners before any API call', async () => {
    const svc = new ApiSubscriptionService({ ...OWNER, permissions: [] });
    await expect(svc.getSnapshot('biz-1')).rejects.toBeInstanceOf(DemoSubscriptionError);
    expect(apiGetSubscriptionOverview).not.toHaveBeenCalled();
  });

  it('initiatePayment redirects to the hosted checkout', async () => {
    vi.mocked(apiInitializePayment).mockResolvedValue({
      txRef: 'tx-new',
      checkoutUrl: 'https://checkout.chapa.co/x',
      amount: 499,
      currency: 'ETB',
      status: 'PENDING',
    });
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      value: { ...original, assign },
      writable: true,
    });
    try {
      const attempt = await new ApiSubscriptionService(OWNER).initiatePayment(
        'biz-1',
        'starter',
        'monthly',
      );
      expect(apiInitializePayment).toHaveBeenCalledWith(
        expect.objectContaining({
          businessId: 'biz-1',
          planCode: 'starter',
          billingCycle: 'MONTHLY',
        }),
      );
      expect(assign).toHaveBeenCalledWith('https://checkout.chapa.co/x');
      expect(attempt).toMatchObject({ status: 'pending', reference: 'tx-new', amountEtb: 499 });
    } finally {
      Object.defineProperty(window, 'location', { value: original, writable: true });
    }
  });

  it('confirmPayment resolves the attempt txRef and verifies server-side', async () => {
    vi.mocked(apiGetSubscriptionOverview).mockResolvedValue(overview);
    vi.mocked(apiVerifyPayment).mockResolvedValue({ status: 'SUCCESS', txRef: 'tx-def' });
    const attempt = await new ApiSubscriptionService(OWNER).confirmPayment('biz-1', 'att-2');
    expect(apiVerifyPayment).toHaveBeenCalledWith({ businessId: 'biz-1', txRef: 'tx-def' });
    expect(attempt.status).toBe('paid');
  });

  it('setCancelAtPeriodEnd and cancelAttempt hit the subscription endpoints', async () => {
    const svc = new ApiSubscriptionService(OWNER);
    vi.mocked(apiGetSubscriptionOverview)
      .mockResolvedValueOnce({
        ...overview,
        subscription: { ...overview.subscription, cancelAtPeriodEnd: true },
      })
      .mockResolvedValue(overview);
    await svc.setCancelAtPeriodEnd('biz-1', true);
    expect(apiSetSubscriptionCancelAtPeriodEnd).toHaveBeenCalledWith('biz-1', true);

    vi.mocked(apiCancelPaymentAttempt).mockResolvedValue(undefined);
    const cancelled = await svc.cancelAttempt('biz-1', 'att-2');
    expect(apiCancelPaymentAttempt).toHaveBeenCalledWith('biz-1', 'att-2');
    expect(cancelled.status).toBe('cancelled');
  });

  it('schedulePlanChange forwards the plan code and maps the pending change', async () => {
    vi.mocked(apiSchedulePlanChange).mockResolvedValue({
      planCode: 'starter',
      planName: 'Starter',
      effectiveAt: '2026-02-01T00:00:00Z',
      renewalAmount: 499,
      currency: 'ETB',
    });
    const change = await new ApiSubscriptionService(OWNER).schedulePlanChange('biz-1', 'starter');
    expect(apiSchedulePlanChange).toHaveBeenCalledWith('biz-1', 'starter');
    expect(change).toMatchObject({ planCode: 'starter', renewalAmount: 499 });
  });

  it('cancelPlanChange hits the plan-change endpoint', async () => {
    vi.mocked(apiCancelPlanChange).mockResolvedValue(undefined);
    await new ApiSubscriptionService(OWNER).cancelPlanChange('biz-1');
    expect(apiCancelPlanChange).toHaveBeenCalledWith('biz-1');
  });
});

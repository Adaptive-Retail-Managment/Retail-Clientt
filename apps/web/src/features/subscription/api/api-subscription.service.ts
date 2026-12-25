import type { ReportsActor } from '../../reports/api/demo-reports.service';
import { DemoSubscriptionError } from './demo-subscription.service';
import { findPlan, type BillingCycle } from './subscription-plans';
import type {
  BillingHistoryEntry,
  BusinessSubscription,
  PaymentAttempt,
  PaymentAttemptStatus,
  PendingPlanChange,
  SubscriptionService,
  SubscriptionSnapshot,
  SubscriptionStatus,
} from './subscription.types';
import {
  apiCancelPaymentAttempt,
  apiCancelPlanChange,
  apiGetSubscriptionOverview,
  apiInitializePayment,
  apiSchedulePlanChange,
  apiSetSubscriptionCancelAtPeriodEnd,
  apiVerifyPayment,
  type ApiSubscriptionOverview,
} from '../../../lib/api-payments';

/**
 * API-mode subscription service — real backend data only.
 *
 * - Reads GET /v1/businesses/:id/subscription (owner-only, server-enforced).
 * - initiatePayment calls POST /v1/payments/initialize and redirects the
 *   browser to the hosted Chapa checkout; activation happens exclusively
 *   through server-side verification (webhook or /payment/return).
 * - confirmPayment re-verifies with Chapa via POST /v1/payments/verify —
 *   redirect parameters are never trusted.
 * - No simulateCheckoutOutcome: demo simulation never leaks into API mode.
 */

const SUB_STATUS: Record<string, SubscriptionStatus> = {
  TRIALING: 'trialing',
  ACTIVE: 'active',
  PAST_DUE: 'past_due',
  SUSPENDED: 'suspended',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

const ATTEMPT_STATUS: Record<string, PaymentAttemptStatus> = {
  PENDING: 'pending',
  SUCCESS: 'paid',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

function toCatalogCycle(c: 'MONTHLY' | 'ANNUAL'): BillingCycle {
  return c === 'ANNUAL' ? 'yearly' : 'monthly';
}

function toApiCycle(c: BillingCycle): 'MONTHLY' | 'ANNUAL' {
  return c === 'yearly' ? 'ANNUAL' : 'MONTHLY';
}

function mapAttempt(a: ApiSubscriptionOverview['attempts'][number]): PaymentAttempt {
  return {
    id: a.id,
    businessId: '',
    subscriptionId: '',
    planId: a.planCode ?? '',
    cycle: toCatalogCycle(a.billingCycle),
    amountEtb: a.amount,
    status: ATTEMPT_STATUS[a.status] ?? 'pending',
    provider: 'chapa',
    reference: a.txRef,
    instructionsKey: 'subscription.pay.chapa',
    createdAt: a.createdAt,
    paidAt: a.verifiedAt ?? undefined,
  };
}

function mapSubscription(
  s: NonNullable<ApiSubscriptionOverview['subscription']>,
): BusinessSubscription {
  return {
    businessId: '',
    planId: s.planCode,
    status: SUB_STATUS[s.status] ?? 'expired',
    billingCycle: toCatalogCycle(s.billingCycle),
    currentPeriodStart: s.currentPeriodStart ?? s.createdAt,
    currentPeriodEnd: s.currentPeriodEnd ?? s.createdAt,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd,
    trialEndsAt: s.trialEndsAt ?? undefined,
    createdAt: s.createdAt,
  };
}

export class ApiSubscriptionService implements SubscriptionService {
  constructor(private readonly actor: ReportsActor | null) {}

  private requireOwner(): void {
    if (!this.actor || !this.actor.permissions.includes('subscription.manage')) {
      throw new DemoSubscriptionError('subscription.manage permission required', 'FORBIDDEN');
    }
  }

  async getSnapshot(businessId: string): Promise<SubscriptionSnapshot> {
    this.requireOwner();
    const overview = await apiGetSubscriptionOverview(businessId);
    const pendingAttempt =
      overview.attempts
        .map(mapAttempt)
        .find((a) => a.status === 'pending') ?? null;
    const history: BillingHistoryEntry[] = overview.attempts
      .filter((a) => a.status !== 'PENDING')
      .map((a) => ({
        id: `pay-${a.id}`,
        at: a.verifiedAt ?? a.createdAt,
        kind: 'payment' as const,
        planId: a.planCode ?? undefined,
        cycle: toCatalogCycle(a.billingCycle),
        amountEtb: a.amount,
        status: ATTEMPT_STATUS[a.status] ?? 'pending',
        reference: a.txRef,
      }));
    return {
      subscription: overview.subscription ? mapSubscription(overview.subscription) : null,
      pendingAttempt,
      pendingPlanChange: overview.pendingPlanChange ?? null,
      history,
      usage: overview.usage,
    };
  }

  async initiatePayment(
    businessId: string,
    planId: string,
    cycle: BillingCycle,
  ): Promise<PaymentAttempt> {
    this.requireOwner();
    if (!findPlan(planId)) {
      throw new DemoSubscriptionError('Unknown plan', 'FORBIDDEN');
    }
    const res = await apiInitializePayment({
      businessId,
      planCode: planId,
      billingCycle: toApiCycle(cycle),
      idempotencyKey: crypto.randomUUID(),
    });
    // Hand the browser to the hosted Chapa checkout. If the provider is
    // unavailable the API already rejected — there is no fallback.
    if (res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
    }
    return {
      id: res.txRef,
      businessId,
      subscriptionId: '',
      planId,
      cycle,
      amountEtb: res.amount,
      status: 'pending',
      provider: 'chapa',
      reference: res.txRef,
      instructionsKey: 'subscription.pay.chapa',
      createdAt: new Date().toISOString(),
    };
  }

  async confirmPayment(businessId: string, attemptId: string): Promise<PaymentAttempt> {
    this.requireOwner();
    // attemptId is the PaymentAttempt UUID — resolve its txRef, then ask
    // the backend to re-verify with Chapa (redirect params are never trusted).
    const overview = await apiGetSubscriptionOverview(businessId);
    const attempt = overview.attempts.find((a) => a.id === attemptId);
    if (!attempt) throw new DemoSubscriptionError('Payment attempt not found', 'FORBIDDEN');
    const res = await apiVerifyPayment({ businessId, txRef: attempt.txRef });
    const status =
      res.status === 'SUCCESS'
        ? 'paid'
        : res.status === 'CANCELLED'
          ? 'cancelled'
          : res.status === 'EXPIRED'
            ? 'expired'
            : res.status === 'FAILED'
              ? 'failed'
              : 'pending';
    return {
      id: attemptId,
      businessId,
      subscriptionId: '',
      planId: attempt.planCode ?? '',
      cycle: toCatalogCycle(attempt.billingCycle),
      amountEtb: attempt.amount,
      status,
      provider: 'chapa',
      reference: attempt.txRef,
      instructionsKey: 'subscription.pay.chapa',
      createdAt: attempt.createdAt,
      paidAt: res.status === 'SUCCESS' ? new Date().toISOString() : undefined,
    };
  }

  async cancelAttempt(businessId: string, attemptId: string): Promise<PaymentAttempt> {
    this.requireOwner();
    await apiCancelPaymentAttempt(businessId, attemptId);
    return {
      id: attemptId,
      businessId,
      subscriptionId: '',
      planId: '',
      cycle: 'monthly',
      amountEtb: 0,
      status: 'cancelled',
      provider: 'chapa',
      reference: attemptId,
      instructionsKey: 'subscription.pay.chapa',
      createdAt: new Date().toISOString(),
    };
  }

  async setCancelAtPeriodEnd(businessId: string, cancel: boolean): Promise<BusinessSubscription> {
    this.requireOwner();
    await apiSetSubscriptionCancelAtPeriodEnd(businessId, cancel);
    const overview = await apiGetSubscriptionOverview(businessId);
    if (!overview.subscription) {
      throw new DemoSubscriptionError('No subscription for this business', 'FORBIDDEN');
    }
    return mapSubscription(overview.subscription);
  }

  async schedulePlanChange(
    businessId: string,
    planCode: string,
  ): Promise<PendingPlanChange> {
    this.requireOwner();
    const target = findPlan(planCode);
    if (!target) {
      throw new DemoSubscriptionError('Unknown plan', 'FORBIDDEN');
    }
    // Server enforces the downgrade-only rule; the client just forwards.
    const res = await apiSchedulePlanChange(businessId, planCode);
    return {
      planCode: res.planCode,
      planName: res.planName,
      effectiveAt: res.effectiveAt,
      renewalAmount: res.renewalAmount,
      currency: res.currency,
    };
  }

  async cancelPlanChange(businessId: string): Promise<void> {
    this.requireOwner();
    await apiCancelPlanChange(businessId);
  }
}

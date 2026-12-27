import type { ReportsActor } from '../../reports/api/demo-reports.service';
import { DemoNotificationsError } from '../../notifications/api/demo-notifications.service';
import { findPlan, priceFor, type BillingCycle } from './subscription-plans';
import type {
  BillingHistoryEntry,
  BusinessSubscription,
  PaymentAttempt,
  PendingPlanChange,
  SubscriptionService,
  SubscriptionSnapshot,
} from './subscription.types';
import { planRank } from './plan-comparison';
import { discountPercentFor, finalAmountFor } from './multi-business-discounts';

export { DemoNotificationsError as DemoSubscriptionError };

const STORAGE_KEY = 'arp.demo.billing.v1';
const TRIAL_DAYS = 14;

interface BusinessBilling {
  subscription?: BusinessSubscription;
  attempts: PaymentAttempt[];
  events: BillingHistoryEntry[];
  pendingPlanChange?: PendingPlanChange;
}

type Store = Record<string, BusinessBilling>;

function readStore(): Store {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: Store): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage blocked — billing state stays in-memory for this session.
  }
}

function isoDaysFrom(now: Date, days: number): string {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function addCycle(iso: string, cycle: BillingCycle): string {
  const d = new Date(iso);
  if (cycle === 'yearly') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString();
}

function seedSubscription(businessId: string): BusinessSubscription {
  const now = new Date();
  const end = isoDaysFrom(now, TRIAL_DAYS);
  return {
    businessId,
    planId: 'growth',
    status: 'trialing',
    billingCycle: 'monthly',
    currentPeriodStart: now.toISOString(),
    currentPeriodEnd: end,
    cancelAtPeriodEnd: false,
    trialEndsAt: end,
    createdAt: now.toISOString(),
  };
}

function billingFor(store: Store, businessId: string): BusinessBilling {
  const existing = store[businessId];
  if (existing) return existing;
  const seeded: BusinessBilling = {
    subscription: seedSubscription(businessId),
    attempts: [],
    events: [],
  };
  store[businessId] = seeded;
  return seeded;
}

let attemptCounter = 0;

/**
 * Subscription service — owner-only (`subscription.manage`), ETB-only,
 * explicit-renewal billing. Payment attempts are recorded; confirmation is
 * an owner action until a real Chapa adapter exists.
 */
export class DemoSubscriptionService implements SubscriptionService {
  constructor(private readonly actor: ReportsActor | null) {}

  private requireOwner(): void {
    if (!this.actor || !this.actor.permissions.includes('subscription.manage')) {
      throw new DemoNotificationsError('subscription.manage permission required', 'FORBIDDEN');
    }
  }

  async getSnapshot(businessId: string): Promise<SubscriptionSnapshot> {
    this.requireOwner();
    const store = readStore();
    const b = billingFor(store, businessId);
    writeStore(store);
    const pendingAttempt = [...b.attempts].reverse().find((a) => a.status === 'pending') ?? null;
    const history: BillingHistoryEntry[] = [
      ...b.events,
      ...b.attempts
        .filter((a) => a.status !== 'pending')
        .map((a) => ({
          id: `pay-${a.id}`,
          at: a.paidAt ?? a.createdAt,
          kind: 'payment' as const,
          planId: a.planId,
          cycle: a.cycle,
          amountEtb: a.amountEtb,
          status: a.status,
          reference: a.reference,
        })),
    ].sort((x, y) => y.at.localeCompare(x.at));
    return {
      subscription: b.subscription ?? null,
      pendingAttempt,
      pendingPlanChange: b.pendingPlanChange ?? null,
      history,
    };
  }

  async initiatePayment(
    businessId: string,
    planId: string,
    cycle: BillingCycle,
    opts?: { eligibleBusinesses?: number },
  ): Promise<PaymentAttempt> {
    this.requireOwner();
    const plan = findPlan(planId);
    if (!plan) {
      throw new DemoNotificationsError('Unknown plan', 'FORBIDDEN');
    }
    const store = readStore();
    const b = billingFor(store, businessId);
    if (b.attempts.some((a) => a.status === 'pending')) {
      throw new DemoNotificationsError('A payment is already pending', 'FORBIDDEN');
    }
    // Mirror the API rule: a scheduled plan change pins payments to the
    // target plan until it is cancelled or applied.
    if (b.pendingPlanChange && b.pendingPlanChange.planCode !== planId) {
      throw new DemoNotificationsError(
        'A plan change is already scheduled — cancel it or pay for the scheduled plan',
        'FORBIDDEN',
      );
    }
    attemptCounter += 1;
    const now = new Date();
    const attempt: PaymentAttempt = {
      id: `att-${now.getTime().toString(36)}-${attemptCounter}`,
      businessId,
      subscriptionId: b.subscription?.businessId ?? businessId,
      planId,
      cycle,
      // Demo mirror of the backend multi-business discount — same tier
      // table, same rounding; the API resolves this authoritatively.
      amountEtb: finalAmountFor(
        priceFor(plan, cycle),
        discountPercentFor(opts?.eligibleBusinesses ?? 1),
      ),
      status: 'pending',
      // Demo attempts simulate the real Chapa checkout — clearly labeled
      // in the UI; no provider credentials or network calls involved.
      provider: 'chapa',
      reference: `SUB-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(attemptCounter).padStart(4, '0')}`,
      instructionsKey: 'subscription.pay.chapaDemo',
      createdAt: now.toISOString(),
    };
    b.attempts.push(attempt);
    b.events.push({
      id: `evt-${attempt.id}`,
      at: attempt.createdAt,
      kind: 'subscription_change',
      planId,
      cycle,
      status: 'pending',
      reference: attempt.reference,
    });
    writeStore(store);
    return attempt;
  }

  async confirmPayment(businessId: string, attemptId: string): Promise<PaymentAttempt> {
    this.requireOwner();
    const store = readStore();
    const b = billingFor(store, businessId);
    const attempt = b.attempts.find((a) => a.id === attemptId);
    if (!attempt) {
      throw new DemoNotificationsError('Payment attempt not found', 'FORBIDDEN');
    }
    if (attempt.status !== 'pending') {
      throw new DemoNotificationsError('Attempt is not pending', 'FORBIDDEN');
    }
    const now = new Date();
    attempt.status = 'paid';
    attempt.paidAt = now.toISOString();

    // Extend the subscription from the later of now / current period end.
    const sub = b.subscription ?? seedSubscription(businessId);
    const periodStart =
      new Date(sub.currentPeriodEnd).getTime() > now.getTime()
        ? sub.currentPeriodEnd
        : now.toISOString();
    sub.planId = attempt.planId;
    sub.billingCycle = attempt.cycle;
    sub.status = 'active';
    sub.currentPeriodStart = periodStart;
    sub.currentPeriodEnd = addCycle(periodStart, attempt.cycle);
    sub.cancelAtPeriodEnd = false;
    sub.trialEndsAt = undefined;
    sub.createdAt = sub.createdAt ?? now.toISOString();
    b.subscription = sub;
    // Paying for the scheduled target plan early completes the change.
    if (b.pendingPlanChange?.planCode === attempt.planId) {
      delete b.pendingPlanChange;
    }

    writeStore(store);
    return attempt;
  }

  /**
   * Simulated Chapa checkout resolution (demo only). 'success' runs the
   * same activation path as confirmPayment; 'failed'/'cancelled' mark the
   * attempt without touching the subscription.
   */
  async simulateCheckoutOutcome(
    businessId: string,
    attemptId: string,
    outcome: 'success' | 'failed' | 'cancelled',
  ): Promise<PaymentAttempt> {
    this.requireOwner();
    if (outcome === 'success') {
      return this.confirmPayment(businessId, attemptId);
    }
    const store = readStore();
    const b = billingFor(store, businessId);
    const attempt = b.attempts.find((a) => a.id === attemptId);
    if (!attempt) {
      throw new DemoNotificationsError('Payment attempt not found', 'FORBIDDEN');
    }
    if (attempt.status !== 'pending') {
      throw new DemoNotificationsError('Attempt is not pending', 'FORBIDDEN');
    }
    attempt.status = outcome === 'failed' ? 'failed' : 'cancelled';
    writeStore(store);
    return attempt;
  }

  async cancelAttempt(businessId: string, attemptId: string): Promise<PaymentAttempt> {
    this.requireOwner();
    const store = readStore();
    const b = billingFor(store, businessId);
    const attempt = b.attempts.find((a) => a.id === attemptId);
    if (!attempt) {
      throw new DemoNotificationsError('Payment attempt not found', 'FORBIDDEN');
    }
    if (attempt.status !== 'pending') {
      throw new DemoNotificationsError('Attempt is not pending', 'FORBIDDEN');
    }
    attempt.status = 'cancelled';
    writeStore(store);
    return attempt;
  }

  async setCancelAtPeriodEnd(businessId: string, cancel: boolean): Promise<BusinessSubscription> {
    this.requireOwner();
    const store = readStore();
    const b = billingFor(store, businessId);
    const sub = b.subscription;
    if (!sub || sub.status === 'cancelled') {
      throw new DemoNotificationsError('No active subscription', 'FORBIDDEN');
    }
    sub.cancelAtPeriodEnd = cancel;
    if (cancel) delete b.pendingPlanChange; // mirrors backend cancel transition
    writeStore(store);
    return sub;
  }

  /**
   * Demo downgrade scheduling — same rules as the API: owner-only, ACTIVE
   * subscription, strictly lower tier, effective at currentPeriodEnd, no
   * payment taken and no refund/credit recorded.
   */
  async schedulePlanChange(businessId: string, planCode: string): Promise<PendingPlanChange> {
    this.requireOwner();
    const target = findPlan(planCode);
    if (!target) {
      throw new DemoNotificationsError('Unknown plan', 'FORBIDDEN');
    }
    const store = readStore();
    const b = billingFor(store, businessId);
    const sub = b.subscription;
    if (!sub || sub.status !== 'active' || sub.cancelAtPeriodEnd) {
      throw new DemoNotificationsError(
        'A plan change requires an active subscription not scheduled for cancellation',
        'FORBIDDEN',
      );
    }
    if (sub.planId === planCode) {
      throw new DemoNotificationsError('This is already the current plan', 'FORBIDDEN');
    }
    if (planRank(planCode) >= planRank(sub.planId)) {
      throw new DemoNotificationsError(
        'Only a downgrade to a lower plan can be scheduled',
        'FORBIDDEN',
      );
    }
    const change: PendingPlanChange = {
      planCode: target.id,
      planName: target.nameKey,
      effectiveAt: sub.currentPeriodEnd,
      renewalAmount: priceFor(target, sub.billingCycle),
      currency: 'ETB',
    };
    b.pendingPlanChange = change;
    b.events.push({
      id: `evt-pc-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      kind: 'subscription_change',
      planId: planCode,
      cycle: sub.billingCycle,
      status: 'pending',
      reference: `plan-change-${planCode}`,
    });
    writeStore(store);
    return change;
  }

  async cancelPlanChange(businessId: string): Promise<void> {
    this.requireOwner();
    const store = readStore();
    const b = billingFor(store, businessId);
    if (!b.pendingPlanChange) {
      throw new DemoNotificationsError('No pending plan change to cancel', 'FORBIDDEN');
    }
    delete b.pendingPlanChange;
    writeStore(store);
  }
}

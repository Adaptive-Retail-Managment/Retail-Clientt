import type { ReportsActor } from '../../reports/api/demo-reports.service';
import { DemoNotificationsError } from '../../notifications/api/demo-notifications.service';
import { findPlan, priceFor, type BillingCycle } from './subscription-plans';
import type {
  BillingHistoryEntry,
  BusinessSubscription,
  PaymentAttempt,
  SubscriptionService,
  SubscriptionSnapshot,
} from './subscription.types';

export { DemoNotificationsError as DemoSubscriptionError };

const STORAGE_KEY = 'arp.demo.billing.v1';
const TRIAL_DAYS = 14;

interface BusinessBilling {
  subscription?: BusinessSubscription;
  attempts: PaymentAttempt[];
  events: BillingHistoryEntry[];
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
    return { subscription: b.subscription ?? null, pendingAttempt, history };
  }

  async initiatePayment(
    businessId: string,
    planId: string,
    cycle: BillingCycle,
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
    attemptCounter += 1;
    const now = new Date();
    const attempt: PaymentAttempt = {
      id: `att-${now.getTime().toString(36)}-${attemptCounter}`,
      businessId,
      subscriptionId: b.subscription?.businessId ?? businessId,
      planId,
      cycle,
      amountEtb: priceFor(plan, cycle),
      status: 'pending',
      provider: 'manual',
      reference: `SUB-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(attemptCounter).padStart(4, '0')}`,
      instructionsKey: 'subscription.pay.instructions',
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
    writeStore(store);
    return sub;
  }
}

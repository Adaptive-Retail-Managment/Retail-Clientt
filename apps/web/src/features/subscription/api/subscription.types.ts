import type { BillingCycle } from './subscription-plans';

/**
 * Subscription & billing domain — owner-managed, ETB-only, manual renewal.
 *
 * No automatic recurring billing: every period extension requires an
 * explicit owner action that creates a pending payment attempt. Payment
 * confirmation is recorded against the attempt (Chapa webhook/manual
 * transfer reference) — the demo service simulates the confirmation step
 * because no payment provider credentials exist yet.
 */

export type SubscriptionStatus =
  'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';

export interface BusinessSubscription {
  businessId: string;
  planId: string;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  trialEndsAt?: string;
  createdAt: string;
}

export type PaymentAttemptStatus = 'pending' | 'paid' | 'failed' | 'cancelled' | 'expired';

export interface PaymentAttempt {
  id: string;
  businessId: string;
  subscriptionId: string;
  planId: string;
  cycle: BillingCycle;
  amountEtb: number;
  status: PaymentAttemptStatus;
  /** 'manual' until a Chapa adapter exists. */
  provider: 'manual' | 'chapa';
  /** Customer-facing reference shown on the attempt (e.g. SUB-XXXX). */
  reference: string;
  /** Payment instructions shown to the owner (telebirr/bank details). */
  instructionsKey: string;
  createdAt: string;
  paidAt?: string;
}

export interface BillingHistoryEntry {
  id: string;
  at: string;
  kind: 'payment' | 'subscription_change';
  planId?: string;
  cycle?: BillingCycle;
  amountEtb?: number;
  status?: PaymentAttemptStatus;
  reference?: string;
}

/**
 * A scheduled downgrade: takes effect at `effectiveAt` (the end of the
 * current paid period). No refund, credit or proration is issued — the
 * current plan and entitlements stay active until then, and the next
 * manual renewal uses the target plan's price.
 */
export interface PendingPlanChange {
  planCode: string;
  planName: string;
  effectiveAt: string;
  /** Authoritative renewal price for the target plan on the current cycle. */
  renewalAmount: number | null;
  currency: string;
}

export interface SubscriptionSnapshot {
  subscription: BusinessSubscription | null;
  pendingAttempt: PaymentAttempt | null;
  pendingPlanChange: PendingPlanChange | null;
  history: BillingHistoryEntry[];
  /**
   * Real usage against defined quotas. Only resources with an authoritative
   * limit appear here — currently just active branches.
   */
  usage?: { activeBranches: number; branchLimit: number | null };
}

export interface SubscriptionService {
  getSnapshot(businessId: string): Promise<SubscriptionSnapshot>;
  /**
   * Owner action: start or change plan → creates a pending payment attempt.
   * `eligibleBusinesses` is the caller's current qualifying-portfolio size —
   * demo mode uses it for the mirrored multi-business discount; API mode
   * ignores it because the server resolves pricing authoritatively.
   */
  initiatePayment(
    businessId: string,
    planId: string,
    cycle: BillingCycle,
    opts?: { eligibleBusinesses?: number },
  ): Promise<PaymentAttempt>;
  /** Owner action: confirm a pending attempt was paid (manual/Chapa callback). */
  confirmPayment(businessId: string, attemptId: string): Promise<PaymentAttempt>;
  /** Owner action: cancel pending attempt. */
  cancelAttempt(businessId: string, attemptId: string): Promise<PaymentAttempt>;
  /**
   * DEMO ONLY: resolve a simulated Chapa checkout — 'success' activates the
   * subscription exactly like a verified payment; 'failed'/'cancelled'
   * mark the attempt without activating. Absent in API implementations.
   */
  simulateCheckoutOutcome?(
    businessId: string,
    attemptId: string,
    outcome: 'success' | 'failed' | 'cancelled',
  ): Promise<PaymentAttempt>;
  /** Owner action: schedule cancellation at period end (no charge). */
  setCancelAtPeriodEnd(businessId: string, cancel: boolean): Promise<BusinessSubscription>;
  /**
   * Owner action: schedule a downgrade to a lower plan. Takes effect at
   * the end of the current paid period — no payment is taken now and no
   * refund/credit is issued. Re-submitting replaces the pending change.
   */
  schedulePlanChange(businessId: string, planCode: string): Promise<PendingPlanChange>;
  /** Owner action: cancel a pending scheduled plan change. */
  cancelPlanChange(businessId: string): Promise<void>;
}

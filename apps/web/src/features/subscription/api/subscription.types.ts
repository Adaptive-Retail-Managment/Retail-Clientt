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

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled';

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

export type PaymentAttemptStatus = 'pending' | 'paid' | 'failed' | 'cancelled';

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

export interface SubscriptionSnapshot {
  subscription: BusinessSubscription | null;
  pendingAttempt: PaymentAttempt | null;
  history: BillingHistoryEntry[];
}

export interface SubscriptionService {
  getSnapshot(businessId: string): Promise<SubscriptionSnapshot>;
  /** Owner action: start or change plan → creates a pending payment attempt. */
  initiatePayment(businessId: string, planId: string, cycle: BillingCycle): Promise<PaymentAttempt>;
  /** Owner action: confirm a pending attempt was paid (manual/Chapa callback). */
  confirmPayment(businessId: string, attemptId: string): Promise<PaymentAttempt>;
  /** Owner action: cancel pending attempt. */
  cancelAttempt(businessId: string, attemptId: string): Promise<PaymentAttempt>;
  /** Owner action: schedule cancellation at period end (no charge). */
  setCancelAtPeriodEnd(businessId: string, cancel: boolean): Promise<BusinessSubscription>;
}

import { apiRequestOrThrow } from './api-client';

const API_V1 = '/api/v1';

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body) {
    return (body as { data: T }).data;
  }
  return body as T;
}

export interface PaymentPricingBreakdown {
  listAmount: number;
  discountPercent: number;
  discountAmount: number;
  finalAmount: number;
  eligibleBusinesses: number;
  currency: string;
}

export interface InitializePaymentResponse {
  txRef: string;
  checkoutUrl: string | null;
  amount: number;
  currency: string;
  status: string;
  /** Server-computed price breakdown; null for pre-discount attempts. */
  pricing?: PaymentPricingBreakdown | null;
}

export interface VerifyPaymentResponse {
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  txRef: string;
}

/** POST /v1/payments/initialize — owner-only; amount resolved server-side. */
export async function apiInitializePayment(input: {
  businessId: string;
  planCode: string;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  idempotencyKey?: string;
}): Promise<InitializePaymentResponse> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/payments/initialize`, {
    method: 'POST',
    body: {
      businessId: input.businessId,
      planCode: input.planCode,
      billingCycle: input.billingCycle,
    },
    headers: input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : undefined,
  });
  return unwrap<InitializePaymentResponse>(body);
}

/**
 * POST /v1/payments/verify — server-side Chapa verification. `businessId`
 * is optional: the backend resolves the tenant from the attempt's txRef,
 * which is what the Chapa return URL carries.
 */
export async function apiVerifyPayment(input: {
  txRef: string;
  businessId?: string;
}): Promise<VerifyPaymentResponse> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/payments/verify`, {
    method: 'POST',
    body: input.businessId ? input : { txRef: input.txRef },
  });
  return unwrap<VerifyPaymentResponse>(body);
}

// -- Owner-facing subscription surface (GET/PATCH /v1/businesses/:id/subscription)

export interface ApiPendingPlanChange {
  planCode: string;
  planName: string;
  effectiveAt: string;
  renewalAmount: number | null;
  currency: string;
}

export interface ApiSubscriptionOverview {
  subscription: {
    id: string;
    planCode: string;
    planName: string;
    status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED' | 'EXPIRED';
    billingCycle: 'MONTHLY' | 'ANNUAL';
    trialEndsAt: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    createdAt: string;
  } | null;
  usage: { activeBranches: number; branchLimit: number | null };
  pendingPlanChange: ApiPendingPlanChange | null;
  attempts: {
    id: string;
    txRef: string;
    planCode: string | null;
    planName: string | null;
    billingCycle: 'MONTHLY' | 'ANNUAL';
    amount: number;
    currency: string;
    status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
    createdAt: string;
    verifiedAt: string | null;
  }[];
}

export interface ApiPricingQuote {
  planCode: string;
  planName: string;
  listAmount: number;
  discountPercent: number;
  discountAmount: number;
  finalAmount: number;
  currency: string;
}

export interface ApiPricingQuotes {
  billingCycle: 'MONTHLY' | 'ANNUAL';
  currency: string;
  eligibleBusinesses: number;
  discountPercent: number;
  tiers: { minBusinesses: number; discountPercent: number }[];
  plans: ApiPricingQuote[];
}

/**
 * GET /v1/businesses/{id}/subscription/pricing?billingCycle= — plan price
 * quotes with the owner's current multi-business discount applied.
 * Display-only: initialize re-resolves the discount server-side.
 */
export async function apiGetSubscriptionPricing(
  businessId: string,
  billingCycle: 'MONTHLY' | 'ANNUAL',
): Promise<ApiPricingQuotes> {
  const body = await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/subscription/pricing?billingCycle=${billingCycle}`,
  );
  return unwrap<ApiPricingQuotes>(body);
}

/** GET /v1/businesses/{id}/subscription — owner-only overview. */
export async function apiGetSubscriptionOverview(
  businessId: string,
): Promise<ApiSubscriptionOverview> {
  const body = await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/subscription`,
  );
  return unwrap<ApiSubscriptionOverview>(body);
}

/** PATCH /v1/businesses/{id}/subscription — schedule/undo period-end cancel. */
export async function apiSetSubscriptionCancelAtPeriodEnd(
  businessId: string,
  cancel: boolean,
): Promise<void> {
  await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/subscription`,
    { method: 'PATCH', body: { cancelAtPeriodEnd: cancel } },
  );
}

/**
 * POST /v1/businesses/{id}/subscription/plan-change — schedule a downgrade
 * effective at the current period end. No payment is taken; re-submitting
 * a different plan replaces the pending change.
 */
export async function apiSchedulePlanChange(
  businessId: string,
  planCode: string,
): Promise<ApiPendingPlanChange> {
  const body = await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/subscription/plan-change`,
    { method: 'POST', body: { planCode } },
  );
  return unwrap<ApiPendingPlanChange>(body);
}

/** DELETE /v1/businesses/{id}/subscription/plan-change — cancel pending change. */
export async function apiCancelPlanChange(businessId: string): Promise<void> {
  await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/subscription/plan-change`,
    { method: 'DELETE' },
  );
}

/** POST /v1/businesses/{id}/subscription/attempts/{attemptId}/cancel */
export async function apiCancelPaymentAttempt(
  businessId: string,
  attemptId: string,
): Promise<void> {
  await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/subscription/attempts/${encodeURIComponent(attemptId)}/cancel`,
    { method: 'POST' },
  );
}

import { apiRequestOrThrow } from '../../../lib/api-client';
import { getServiceMode } from '../../../lib/service-mode';
import * as demo from './demo-platform-admin.service';

/**
 * Typed client for the platform administration API
 * (Retail-Server `apps/api/src/platform`, `/api/v1/platform/*`).
 *
 * Every endpoint requires PLATFORM_OWNER; the server re-checks on each call.
 * Like api-auth, bodies may be bare or `{data}` enveloped during the backend
 * transition — `unwrap` accepts both.
 */

const API_V1 = '/api/v1';

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') search.set(k, String(v));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

async function get<T>(path: string): Promise<T> {
  const body = await apiRequestOrThrow<unknown>(path);
  return unwrap<T>(body);
}

/**
 * Paged endpoints return `{ data: T[], page, pageSize, total }` where `data`
 * is the items field — NOT an envelope — so they must bypass `unwrap`,
 * which would strip the array and lose the pagination metadata.
 */
async function getPaged<T>(path: string): Promise<Paged<T>> {
  const body = await apiRequestOrThrow<unknown>(path);
  if (body && typeof body === 'object' && 'total' in (body as Record<string, unknown>)) {
    return body as Paged<T>;
  }
  return unwrap<Paged<T>>(body);
}

// ---------------------------------------------------------------------------
// Types (mirror platform-admin.service.ts responses)
// ---------------------------------------------------------------------------

export interface PlatformOverview {
  businesses: { total: number; active: number; suspended: number; archived: number };
  users: { total: number; active: number; platformOwners: number };
  subscriptions: {
    total: number;
    byStatus: Record<string, number>;
    pendingRenewals: number;
  };
  revenue: { currency: string; month: number; year: number };
  industries: { type: string; count: number }[];
  registrationsByMonth: { month: string; count: number }[];
  recentEvents: {
    id: string;
    action: string;
    targetType: string;
    targetId: string | null;
    actorUserId: string | null;
    businessId: string | null;
    businessName: string | null;
    occurredAt: string;
  }[];
}

export interface PlatformBusinessRow {
  id: string;
  name: string;
  slug: string;
  type: string;
  status: string;
  currency: string;
  createdAt: string;
  owner: { id: string; email: string; fullName: string } | null;
  branchCount: number;
  memberCount: number;
  subscription: {
    status: string;
    billingCycle: string;
    currentPeriodEnd: string | null;
    plan: { code: string; name: string };
  } | null;
}

export interface PlatformBusinessDetail {
  id: string;
  name: string;
  slug: string;
  type: string;
  status: string;
  defaultCurrency: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  ownerMembership: {
    id: string;
    isOwner: boolean;
    status: string;
    user: { id: string; email: string; fullName: string; status: string };
  } | null;
  _count: { branches: number; memberships: number };
  branches: { id: string; name: string; code: string; isActive: boolean; createdAt: string }[];
  subscription: {
    id: string;
    status: string;
    billingCycle: string;
    trialStartedAt: string | null;
    trialEndsAt: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    graceEndsAt: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt: string | null;
    createdAt: string;
    plan: {
      id: string;
      code: string;
      name: string;
      status: string;
      prices: { billingCycle: string; currency: string; amount: string }[];
    };
  } | null;
  invoices: {
    id: string;
    number: string;
    status: string;
    currency: string;
    subtotal: string;
    total: string;
    periodStart: string;
    periodEnd: string;
    issuedAt: string;
    dueAt: string;
    paidAt: string | null;
  }[];
  paymentAttempts: {
    id: string;
    txRef: string;
    status: string;
    provider: string;
    amount: string;
    currency: string;
    providerReference: string | null;
    failureReason: string | null;
    createdAt: string;
    verifiedAt: string | null;
  }[];
  auditEvents: {
    id: string;
    action: string;
    actorType: string;
    actorUserId: string | null;
    outcome: string;
    before: unknown;
    after: unknown;
    occurredAt: string;
  }[];
}

export interface PlatformSubscriptionRow {
  id: string;
  status: string;
  billingCycle: string;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  createdAt: string;
  business: { id: string; name: string; slug: string; status: string };
  plan: { id: string; code: string; name: string };
}

export interface PlatformPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: string;
  isPublic: boolean;
  features: {
    featureKey: string;
    limitValue: number | null;
    isUnlimited: boolean;
    unit: string | null;
  }[];
  prices: { billingCycle: string; currency: string; amount: string; isActive: boolean }[];
}

export interface PlatformPaymentRow {
  id: string;
  txRef: string;
  status: string;
  provider: string;
  amount: string;
  currency: string;
  providerReference: string | null;
  failureReason: string | null;
  billingCycle: string;
  createdAt: string;
  expiresAt: string | null;
  verifiedAt: string | null;
  business: { id: string; name: string };
  plan: { code: string; name: string };
}

export interface PlatformPaymentDetail extends Omit<PlatformPaymentRow, 'business' | 'plan'> {
  pricingBreakdown: unknown;
  business: { id: string; name: string; slug: string; status: string };
  plan: {
    id: string;
    code: string;
    name: string;
    prices: { billingCycle: string; currency: string; amount: string }[];
  };
  subscription: {
    id: string;
    status: string;
    billingCycle: string;
    currentPeriodEnd: string | null;
  };
  invoice: {
    id: string;
    number: string;
    status: string;
    total: string;
    currency: string;
    issuedAt: string;
    paidAt: string | null;
  } | null;
  webhooks: {
    id: string;
    provider: string;
    eventType: string;
    status: string;
    signatureValid: boolean;
    outcome: string | null;
    receivedAt: string;
    processedAt: string | null;
  }[];
  reconciliationTask: {
    id: string;
    reason: string;
    status: string;
    createdAt: string;
    resolvedAt: string | null;
  } | null;
}

export interface PlatformSubscriptionDetail {
  id: string;
  status: string;
  billingCycle: string;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  pendingPlanEffectiveAt: string | null;
  createdAt: string;
  updatedAt: string;
  business: {
    id: string;
    name: string;
    slug: string;
    status: string;
    type: string;
    _count: { branches: number; memberships: number };
  };
  plan: PlatformPlan;
  pendingPlan: { id: string; code: string; name: string } | null;
  history: {
    id: string;
    eventType: string;
    effectiveAt: string;
    metadata: unknown;
    fromPlan: { code: string; name: string } | null;
    toPlan: { code: string; name: string } | null;
  }[];
  invoices: {
    id: string;
    number: string;
    status: string;
    currency: string;
    total: string;
    issuedAt: string;
    dueAt: string;
    paidAt: string | null;
  }[];
}

export interface PlatformEntitlementPlan {
  planId: string;
  code: string;
  name: string;
  planStatus: string;
  branchLimit: number | null;
  branchLimitUnlimited: boolean;
  subscriberCount: number;
  activeBranchesUsed: number;
  businesses: {
    subscriptionId: string;
    subscriptionStatus: string;
    businessId: string;
    businessName: string;
    businessStatus: string;
    activeBranches: number;
    exceedsLimit: boolean;
  }[];
}

export interface PlatformIntegrations {
  chapa: { configured: boolean; provider: string; baseUrl: string | null };
  openai: { configured: boolean; model: string | null };
}

export interface PlatformHealth {
  status: string;
  service: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: { database: { status: string } };
}

export interface PlatformUserRow {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  status: string;
  preferredLocale: string;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  platformRole: string | null;
  platformRoleGrantedAt: string | null;
  memberships: {
    businessId: string;
    businessName: string;
    businessStatus: string;
    role: string;
    membershipStatus: string;
    isOwner: boolean;
  }[];
}

export interface PlatformAuditEvent {
  id: string;
  action: string;
  actorType: string;
  actorUserId: string | null;
  targetType: string;
  targetId: string | null;
  businessId: string | null;
  businessName: string | null;
  outcome: string;
  before: unknown;
  after: unknown;
  metadata: unknown;
  occurredAt: string;
}

export interface PlatformSetting {
  id: string;
  key: string;
  value: unknown;
  description: string | null;
  updatedByUserId: string | null;
  updatedAt: string;
}

export interface Paged<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export function apiPlatformOverview(months?: 3 | 6 | 12): Promise<PlatformOverview> {
  if (getServiceMode() === 'demo') return demo.demoPlatformOverview();
  return get<PlatformOverview>(`${API_V1}/platform/overview${qs({ months })}`);
}

export function apiPlatformBusinesses(params: {
  q?: string;
  type?: string;
  status?: string;
  subscriptionStatus?: string;
  plan?: string;
  setup?: 'INCOMPLETE';
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformBusinessRow>> {
  if (getServiceMode() === 'demo') return demo.demoPlatformBusinesses(params);
  return getPaged<PlatformBusinessRow>(`${API_V1}/platform/businesses${qs(params)}`);
}

export function apiPlatformBusinessDetail(businessId: string): Promise<PlatformBusinessDetail> {
  if (getServiceMode() === 'demo') return demo.demoPlatformBusinessDetail(businessId);
  return get<PlatformBusinessDetail>(
    `${API_V1}/platform/businesses/${encodeURIComponent(businessId)}`,
  );
}

export function apiPlatformBusinessStatus(
  businessId: string,
  input: { action: 'ACTIVATE' | 'SUSPEND' | 'REACTIVATE'; reason?: string },
): Promise<unknown> {
  if (getServiceMode() === 'demo') return demo.demoPlatformBusinessStatus(businessId, input);
  return apiRequestOrThrow<unknown>(
    `${API_V1}/platform/businesses/${encodeURIComponent(businessId)}/status`,
    { method: 'POST', body: input },
  ).then(unwrap);
}

export function apiPlatformSubscriptions(params: {
  status?: string;
  billingCycle?: string;
  plan?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformSubscriptionRow>> {
  if (getServiceMode() === 'demo') return demo.demoPlatformSubscriptions(params);
  return getPaged<PlatformSubscriptionRow>(`${API_V1}/platform/subscriptions${qs(params)}`);
}

export function apiPlatformSubscriptionDetail(
  subscriptionId: string,
): Promise<PlatformSubscriptionDetail> {
  if (getServiceMode() === 'demo') return demo.demoPlatformSubscriptionDetail(subscriptionId);
  return get<PlatformSubscriptionDetail>(
    `${API_V1}/platform/subscriptions/${encodeURIComponent(subscriptionId)}`,
  );
}

export function apiPlatformSetSubscriptionCancel(
  subscriptionId: string,
  cancelAtPeriodEnd: boolean,
): Promise<unknown> {
  if (getServiceMode() === 'demo')
    return demo.demoPlatformSetSubscriptionCancel(subscriptionId, cancelAtPeriodEnd);
  return apiRequestOrThrow<unknown>(
    `${API_V1}/platform/subscriptions/${encodeURIComponent(subscriptionId)}/cancel-at-period-end`,
    { method: 'PATCH', body: { cancelAtPeriodEnd } },
  ).then(unwrap);
}

export function apiPlatformEntitlements(): Promise<PlatformEntitlementPlan[]> {
  if (getServiceMode() === 'demo') return demo.demoPlatformEntitlements();
  return get<PlatformEntitlementPlan[]>(`${API_V1}/platform/entitlements`);
}

export function apiPlatformPlans(): Promise<PlatformPlan[]> {
  if (getServiceMode() === 'demo') return demo.demoPlatformPlans();
  return get<PlatformPlan[]>(`${API_V1}/platform/plans`);
}

export function apiPlatformPayments(params: {
  status?: string;
  q?: string;
  plan?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformPaymentRow>> {
  if (getServiceMode() === 'demo') return demo.demoPlatformPayments(params);
  return getPaged<PlatformPaymentRow>(`${API_V1}/platform/payments${qs(params)}`);
}

export function apiPlatformPaymentDetail(paymentId: string): Promise<PlatformPaymentDetail> {
  if (getServiceMode() === 'demo') return demo.demoPlatformPaymentDetail(paymentId);
  return get<PlatformPaymentDetail>(
    `${API_V1}/platform/payments/${encodeURIComponent(paymentId)}`,
  );
}

export function apiPlatformVerifyPayment(
  paymentId: string,
): Promise<{ status: string; txRef: string }> {
  if (getServiceMode() === 'demo') return demo.demoPlatformVerifyPayment(paymentId);
  return apiRequestOrThrow<unknown>(
    `${API_V1}/platform/payments/${encodeURIComponent(paymentId)}/verify`,
    { method: 'POST' },
  ).then((body) => unwrap<{ status: string; txRef: string }>(body));
}

export function apiPlatformUsers(params: {
  q?: string;
  status?: string;
  platformOnly?: 'true' | 'false';
  role?: string;
  businessId?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformUserRow>> {
  if (getServiceMode() === 'demo') return demo.demoPlatformUsers(params);
  return getPaged<PlatformUserRow>(`${API_V1}/platform/users${qs(params)}`);
}

export function apiPlatformSetUserStatus(
  userId: string,
  action: 'ACTIVATE' | 'SUSPEND' | 'DEACTIVATE',
): Promise<unknown> {
  if (getServiceMode() === 'demo') return demo.demoPlatformSetUserStatus(userId, action);
  return apiRequestOrThrow<unknown>(
    `${API_V1}/platform/users/${encodeURIComponent(userId)}/status`,
    { method: 'PATCH', body: { action } },
  ).then(unwrap);
}

export function apiPlatformSetUserRole(
  userId: string,
  roleCode: 'PLATFORM_OWNER' | null,
): Promise<unknown> {
  if (getServiceMode() === 'demo') return demo.demoPlatformSetUserRole(userId, roleCode);
  return apiRequestOrThrow<unknown>(
    `${API_V1}/platform/users/${encodeURIComponent(userId)}/platform-role`,
    { method: 'PATCH', body: { roleCode } },
  ).then(unwrap);
}

export type PlatformEventQuery = {
  businessId?: string;
  action?: string;
  actor?: string;
  actorUserId?: string;
  targetType?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
};

export function apiPlatformAuditLogs(params: PlatformEventQuery): Promise<Paged<PlatformAuditEvent>> {
  if (getServiceMode() === 'demo') return demo.demoPlatformAuditLogs(params);
  return getPaged<PlatformAuditEvent>(`${API_V1}/platform/audit-logs${qs(params)}`);
}

export function apiPlatformEvents(params: PlatformEventQuery): Promise<Paged<PlatformAuditEvent>> {
  if (getServiceMode() === 'demo') return demo.demoPlatformEvents(params);
  return getPaged<PlatformAuditEvent>(`${API_V1}/platform/events${qs(params)}`);
}

export function apiPlatformIntegrations(): Promise<PlatformIntegrations> {
  if (getServiceMode() === 'demo') return demo.demoPlatformIntegrations();
  return get<PlatformIntegrations>(`${API_V1}/platform/integrations`);
}

export function apiPlatformHealth(): Promise<PlatformHealth> {
  if (getServiceMode() === 'demo') return demo.demoPlatformHealth();
  return get<PlatformHealth>(`${API_V1}/platform/health`);
}

export function apiPlatformSettings(): Promise<PlatformSetting[]> {
  if (getServiceMode() === 'demo') return demo.demoPlatformSettings();
  return get<PlatformSetting[]>(`${API_V1}/platform/settings`);
}

export function apiPlatformUpdateSetting(key: string, value: unknown): Promise<unknown> {
  if (getServiceMode() === 'demo') return demo.demoPlatformUpdateSetting(key, value);
  return apiRequestOrThrow<unknown>(`${API_V1}/platform/settings/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: { value },
  }).then(unwrap);
}

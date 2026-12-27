import type {
  Paged,
  PlatformAuditEvent,
  PlatformBusinessDetail,
  PlatformBusinessRow,
  PlatformOverview,
  PlatformPaymentRow,
  PlatformPlan,
  PlatformSetting,
  PlatformSubscriptionRow,
  PlatformUserRow,
} from './platform-admin.service';

/**
 * DEMO platform administration data — fully simulated, session-local only.
 *
 * This module never touches the API or any real records. It exists so the
 * Platform Owner console can be explored in Demo Mode with the same screens
 * and interactions as API mode. All values are fixtures; the demo session
 * banner and /demo entry page make the simulated nature explicit.
 */

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (offsetDays: number) => new Date(now - offsetDays * DAY).toISOString();

// Business status overrides let suspend/reactivate visibly work in-session.
const statusOverrides = new Map<string, string>();

const DEMO_BUSINESSES: PlatformBusinessRow[] = [
  {
    id: 'demo-biz-grocery',
    name: 'Addis Corner Grocery',
    slug: 'addis-corner-grocery',
    type: 'GROCERY',
    status: 'ACTIVE',
    currency: 'ETB',
    createdAt: iso(210),
    owner: { id: 'demo-u1', email: 'hiwot@example.et', fullName: 'Hiwot Bekele' },
    branchCount: 3,
    memberCount: 8,
    subscription: {
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: iso(-12),
      plan: { code: 'growth', name: 'Growth' },
    },
  },
  {
    id: 'demo-biz-fashion',
    name: 'Lomi Fashion House',
    slug: 'lomi-fashion-house',
    type: 'FASHION',
    status: 'ACTIVE',
    currency: 'ETB',
    createdAt: iso(180),
    owner: { id: 'demo-u2', email: 'sara@example.et', fullName: 'Sara Tesfaye' },
    branchCount: 2,
    memberCount: 5,
    subscription: {
      status: 'ACTIVE',
      billingCycle: 'YEARLY',
      currentPeriodEnd: iso(-140),
      plan: { code: 'scale', name: 'Scale' },
    },
  },
  {
    id: 'demo-biz-pharmacy',
    name: 'Selam Pharmacy',
    slug: 'selam-pharmacy',
    type: 'PHARMACY',
    status: 'ACTIVE',
    currency: 'ETB',
    createdAt: iso(150),
    owner: { id: 'demo-u3', email: 'daniel@example.et', fullName: 'Daniel Girma' },
    branchCount: 1,
    memberCount: 4,
    subscription: {
      status: 'TRIALING',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: iso(-7),
      plan: { code: 'starter', name: 'Starter' },
    },
  },
  {
    id: 'demo-biz-cosmetics',
    name: 'Yene Cosmetics',
    slug: 'yene-cosmetics',
    type: 'COSMETICS',
    status: 'SUSPENDED',
    currency: 'ETB',
    createdAt: iso(120),
    owner: { id: 'demo-u4', email: 'marta@example.et', fullName: 'Marta Alemu' },
    branchCount: 2,
    memberCount: 3,
    subscription: {
      status: 'PAST_DUE',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: iso(5),
      plan: { code: 'growth', name: 'Growth' },
    },
  },
  {
    id: 'demo-biz-bakery',
    name: 'Yehabesha Bakery & Café',
    slug: 'yehabesha-bakery',
    type: 'GROCERY',
    status: 'ACTIVE',
    currency: 'ETB',
    createdAt: iso(95),
    owner: { id: 'demo-u5', email: 'yared@example.et', fullName: 'Yared Tadesse' },
    branchCount: 1,
    memberCount: 2,
    subscription: null,
  },
  {
    id: 'demo-biz-electronics',
    name: 'Merit Electronics',
    slug: 'merit-electronics',
    type: 'GROCERY',
    status: 'ARCHIVED',
    currency: 'ETB',
    createdAt: iso(400),
    owner: { id: 'demo-u6', email: 'abel@example.et', fullName: 'Abel Kebede' },
    branchCount: 1,
    memberCount: 1,
    subscription: {
      status: 'EXPIRED',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: iso(60),
      plan: { code: 'starter', name: 'Starter' },
    },
  },
  {
    id: 'demo-biz-sports',
    name: 'Fit & Go Sports',
    slug: 'fit-go-sports',
    type: 'FASHION',
    status: 'ACTIVE',
    currency: 'ETB',
    createdAt: iso(40),
    owner: { id: 'demo-u7', email: 'nati@example.et', fullName: 'Nati Assefa' },
    branchCount: 4,
    memberCount: 11,
    subscription: {
      status: 'ACTIVE',
      billingCycle: 'YEARLY',
      currentPeriodEnd: iso(-300),
      plan: { code: 'scale', name: 'Scale' },
    },
  },
  {
    id: 'demo-biz-boutique',
    name: 'Zema Boutique',
    slug: 'zema-boutique',
    type: 'FASHION',
    status: 'ACTIVE',
    currency: 'ETB',
    createdAt: iso(22),
    owner: { id: 'demo-u8', email: 'eli@example.et', fullName: 'Eli Haile' },
    branchCount: 1,
    memberCount: 2,
    subscription: {
      status: 'TRIALING',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: iso(-5),
      plan: { code: 'starter', name: 'Starter' },
    },
  },
];

function businessesWithOverrides(): PlatformBusinessRow[] {
  return DEMO_BUSINESSES.map((b) => ({
    ...b,
    status: statusOverrides.get(b.id) ?? b.status,
  }));
}

function paged<T>(rows: T[], page = 1, pageSize = 20): Paged<T> {
  const start = (page - 1) * pageSize;
  return { data: rows.slice(start, start + pageSize), page, pageSize, total: rows.length };
}

function detailFor(businessId: string): PlatformBusinessDetail {
  const row = DEMO_BUSINESSES.find((b) => b.id === businessId) ?? DEMO_BUSINESSES[0]!;
  const status = statusOverrides.get(row.id) ?? row.status;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    type: row.type,
    status,
    defaultCurrency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
    createdAt: row.createdAt,
    updatedAt: iso(3),
    archivedAt: status === 'ARCHIVED' ? iso(10) : null,
    ownerMembership: row.owner
      ? {
          id: `demo-m-${row.id}`,
          isOwner: true,
          status: 'ACTIVE',
          user: {
            id: row.owner.id,
            email: row.owner.email,
            fullName: row.owner.fullName,
            status: 'ACTIVE',
          },
        }
      : null,
    _count: { branches: row.branchCount, memberships: row.memberCount },
    branches: Array.from({ length: row.branchCount }, (_, i) => ({
      id: `demo-br-${row.id}-${i}`,
      name: i === 0 ? 'Main Branch' : `Branch ${i + 1}`,
      code: `BR-${i + 1}`,
      isActive: status === 'ACTIVE',
      createdAt: row.createdAt,
    })),
    subscription: row.subscription
      ? {
          id: `demo-sub-${row.id}`,
          status: row.subscription.status,
          billingCycle: row.subscription.billingCycle,
          trialStartedAt: null,
          trialEndsAt:
            row.subscription.status === 'TRIALING' ? row.subscription.currentPeriodEnd : null,
          currentPeriodStart: iso(30),
          currentPeriodEnd: row.subscription.currentPeriodEnd,
          graceEndsAt: null,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          createdAt: iso(60),
          plan: {
            id: `demo-plan-${row.subscription.plan.code}`,
            code: row.subscription.plan.code,
            name: row.subscription.plan.name,
            status: 'ACTIVE',
            prices: [
              { billingCycle: 'MONTHLY', currency: 'ETB', amount: '1499.00' },
              { billingCycle: 'YEARLY', currency: 'ETB', amount: '14990.00' },
            ],
          },
        }
      : null,
    invoices: [],
    paymentAttempts: [],
    auditEvents: [
      {
        id: `demo-ae-${row.id}-1`,
        action: 'business.status.changed',
        actorType: 'USER',
        actorUserId: 'demo-owner',
        outcome: 'SUCCESS',
        before: null,
        after: { status },
        occurredAt: iso(5),
      },
    ],
  };
}

const DEMO_SUBSCRIPTIONS: PlatformSubscriptionRow[] = DEMO_BUSINESSES.filter(
  (b) => b.subscription,
).map((b) => ({
  id: `demo-sub-${b.id}`,
  status: b.subscription!.status,
  billingCycle: b.subscription!.billingCycle,
  trialEndsAt: b.subscription!.status === 'TRIALING' ? b.subscription!.currentPeriodEnd : null,
  currentPeriodStart: iso(30),
  currentPeriodEnd: b.subscription!.currentPeriodEnd,
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  cancelledAt: null,
  createdAt: iso(60),
  business: { id: b.id, name: b.name, slug: b.slug, status: b.status },
  plan: {
    id: `demo-plan-${b.subscription!.plan.code}`,
    code: b.subscription!.plan.code,
    name: b.subscription!.plan.name,
  },
}));

const DEMO_PLANS: PlatformPlan[] = [
  {
    id: 'demo-plan-starter',
    code: 'starter',
    name: 'Starter',
    description: 'For single-branch retail businesses getting started.',
    status: 'ACTIVE',
    isPublic: true,
    features: [
      { featureKey: 'branches', limitValue: 1, isUnlimited: false, unit: null },
      { featureKey: 'users', limitValue: 3, isUnlimited: false, unit: null },
    ],
    prices: [
      { billingCycle: 'MONTHLY', currency: 'ETB', amount: '499.00', isActive: true },
      { billingCycle: 'YEARLY', currency: 'ETB', amount: '4990.00', isActive: true },
    ],
  },
  {
    id: 'demo-plan-growth',
    code: 'growth',
    name: 'Growth',
    description: 'For growing businesses with multiple branches.',
    status: 'ACTIVE',
    isPublic: true,
    features: [
      { featureKey: 'branches', limitValue: 5, isUnlimited: false, unit: null },
      { featureKey: 'users', limitValue: 15, isUnlimited: false, unit: null },
    ],
    prices: [
      { billingCycle: 'MONTHLY', currency: 'ETB', amount: '1499.00', isActive: true },
      { billingCycle: 'YEARLY', currency: 'ETB', amount: '14990.00', isActive: true },
    ],
  },
  {
    id: 'demo-plan-scale',
    code: 'scale',
    name: 'Scale',
    description: 'Unlimited branches and users for large retailers.',
    status: 'ACTIVE',
    isPublic: true,
    features: [
      { featureKey: 'branches', limitValue: null, isUnlimited: true, unit: null },
      { featureKey: 'users', limitValue: null, isUnlimited: true, unit: null },
    ],
    prices: [
      { billingCycle: 'MONTHLY', currency: 'ETB', amount: '3999.00', isActive: true },
      { billingCycle: 'YEARLY', currency: 'ETB', amount: '39990.00', isActive: true },
    ],
  },
];

const DEMO_PAYMENTS: PlatformPaymentRow[] = [
  {
    id: 'demo-pay-1',
    txRef: 'TXN-DEMO-0001',
    status: 'SUCCESS',
    provider: 'CHAPA',
    amount: '1499.00',
    currency: 'ETB',
    providerReference: 'chapa-demo-ref-1',
    failureReason: null,
    billingCycle: 'MONTHLY',
    createdAt: iso(12),
    expiresAt: iso(12),
    verifiedAt: iso(12),
    business: { id: 'demo-biz-grocery', name: 'Addis Corner Grocery' },
    plan: { code: 'growth', name: 'Growth' },
  },
  {
    id: 'demo-pay-2',
    txRef: 'TXN-DEMO-0002',
    status: 'SUCCESS',
    provider: 'CHAPA',
    amount: '39990.00',
    currency: 'ETB',
    providerReference: 'chapa-demo-ref-2',
    failureReason: null,
    billingCycle: 'YEARLY',
    createdAt: iso(140),
    expiresAt: iso(140),
    verifiedAt: iso(140),
    business: { id: 'demo-biz-fashion', name: 'Lomi Fashion House' },
    plan: { code: 'scale', name: 'Scale' },
  },
  {
    id: 'demo-pay-3',
    txRef: 'TXN-DEMO-0003',
    status: 'FAILED',
    provider: 'CHAPA',
    amount: '1499.00',
    currency: 'ETB',
    providerReference: null,
    failureReason: 'Insufficient funds (demo)',
    billingCycle: 'MONTHLY',
    createdAt: iso(6),
    expiresAt: iso(6),
    verifiedAt: null,
    business: { id: 'demo-biz-cosmetics', name: 'Yene Cosmetics' },
    plan: { code: 'growth', name: 'Growth' },
  },
];

const DEMO_USERS: PlatformUserRow[] = [
  {
    id: 'demo-owner',
    email: 'demo@adaptive-retail.example',
    phone: null,
    fullName: 'Demo User',
    status: 'ACTIVE',
    preferredLocale: 'en',
    emailVerifiedAt: iso(400),
    lastLoginAt: iso(0),
    createdAt: iso(400),
    platformRole: 'PLATFORM_OWNER',
    platformRoleGrantedAt: iso(400),
    memberships: DEMO_BUSINESSES.slice(0, 2).map((b) => ({
      businessId: b.id,
      businessName: b.name,
      businessStatus: b.status,
      role: 'OWNER',
      membershipStatus: 'ACTIVE',
      isOwner: true,
    })),
  },
  ...DEMO_BUSINESSES.filter((b) => b.owner).map((b, i) => ({
    id: b.owner!.id,
    email: b.owner!.email,
    phone: null,
    fullName: b.owner!.fullName,
    status: 'ACTIVE',
    preferredLocale: 'en',
    emailVerifiedAt: iso(300 - i * 20),
    lastLoginAt: iso(i + 1),
    createdAt: b.createdAt,
    platformRole: null,
    platformRoleGrantedAt: null,
    memberships: [
      {
        businessId: b.id,
        businessName: b.name,
        businessStatus: b.status,
        role: 'OWNER',
        membershipStatus: 'ACTIVE',
        isOwner: true,
      },
    ],
  })),
];

const DEMO_AUDIT: PlatformAuditEvent[] = [
  {
    id: 'demo-audit-1',
    action: 'platform.business.suspended',
    actorType: 'USER',
    actorUserId: 'demo-owner',
    targetType: 'Business',
    targetId: 'demo-biz-cosmetics',
    businessId: 'demo-biz-cosmetics',
    businessName: 'Yene Cosmetics',
    outcome: 'SUCCESS',
    before: { status: 'ACTIVE' },
    after: { status: 'SUSPENDED' },
    metadata: { reason: 'Payment overdue beyond grace period (demo)' },
    occurredAt: iso(9),
  },
  {
    id: 'demo-audit-2',
    action: 'platform.user.platform_role_granted',
    actorType: 'SYSTEM',
    actorUserId: 'demo-owner',
    targetType: 'User',
    targetId: 'demo-owner',
    businessId: null,
    businessName: null,
    outcome: 'SUCCESS',
    before: null,
    after: { platformRole: 'PLATFORM_OWNER' },
    metadata: { via: 'provisioning-script' },
    occurredAt: iso(400),
  },
  {
    id: 'demo-audit-3',
    action: 'platform.business.reactivated',
    actorType: 'USER',
    actorUserId: 'demo-owner',
    targetType: 'Business',
    targetId: 'demo-biz-pharmacy',
    businessId: 'demo-biz-pharmacy',
    businessName: 'Selam Pharmacy',
    outcome: 'SUCCESS',
    before: { status: 'SUSPENDED' },
    after: { status: 'ACTIVE' },
    metadata: { reason: 'Invoice settled (demo)' },
    occurredAt: iso(30),
  },
];

const DEMO_SETTINGS: PlatformSetting[] = [
  {
    id: 'demo-set-1',
    key: 'platform.business_creation_enabled',
    value: true,
    description: 'Allow new business registration on the platform',
    updatedByUserId: 'demo-owner',
    updatedAt: iso(60),
  },
  {
    id: 'demo-set-2',
    key: 'platform.default_trial_days',
    value: 14,
    description: 'Default subscription trial length for new businesses',
    updatedByUserId: 'demo-owner',
    updatedAt: iso(60),
  },
  {
    id: 'demo-set-3',
    key: 'billing.provider',
    value: 'manual',
    description: 'Active payment provider for subscription billing',
    updatedByUserId: null,
    updatedAt: iso(200),
  },
];

function buildOverview(): PlatformOverview {
  const businesses = businessesWithOverrides();
  const byStatus = businesses.reduce<Record<string, number>>((acc, b) => {
    acc[b.status] = (acc[b.status] ?? 0) + 1;
    return acc;
  }, {});
  const subs = DEMO_SUBSCRIPTIONS;
  const subByStatus = subs.reduce<Record<string, number>>((acc, s) => {
    acc[s.status] = (acc[s.status] ?? 0) + 1;
    return acc;
  }, {});
  return {
    businesses: {
      total: businesses.length,
      active: byStatus.ACTIVE ?? 0,
      suspended: byStatus.SUSPENDED ?? 0,
      archived: byStatus.ARCHIVED ?? 0,
    },
    users: { total: DEMO_USERS.length, active: DEMO_USERS.length - 1, platformOwners: 1 },
    subscriptions: {
      total: subs.length,
      byStatus: subByStatus,
      pendingRenewals: subs.filter((s) => s.currentPeriodEnd && s.status === 'ACTIVE').length,
    },
    revenue: { currency: 'ETB', month: 18400, year: 96200 },
    industries: [
      { type: 'GROCERY', count: 3 },
      { type: 'FASHION', count: 3 },
      { type: 'PHARMACY', count: 1 },
      { type: 'COSMETICS', count: 1 },
    ],
    registrationsByMonth: [
      { month: '2026-09', count: 2 },
      { month: '2026-10', count: 2 },
      { month: '2026-11', count: 2 },
      { month: '2026-12', count: 2 },
    ],
    recentEvents: DEMO_AUDIT.map((e) => ({
      id: e.id,
      action: e.action,
      targetType: e.targetType,
      targetId: e.targetId,
      actorUserId: e.actorUserId,
      businessId: e.businessId,
      businessName: e.businessName,
      occurredAt: e.occurredAt,
    })),
  };
}

// ---------------------------------------------------------------------------
// Demo implementations — same signatures as the API client.
// ---------------------------------------------------------------------------

export function demoPlatformOverview(): Promise<PlatformOverview> {
  return Promise.resolve(buildOverview());
}

export function demoPlatformBusinesses(params: {
  q?: string;
  type?: string;
  status?: string;
  subscriptionStatus?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformBusinessRow>> {
  let rows = businessesWithOverrides();
  if (params.q) {
    const q = params.q.toLowerCase();
    rows = rows.filter((b) => b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q));
  }
  if (params.type) rows = rows.filter((b) => b.type === params.type);
  if (params.status) rows = rows.filter((b) => b.status === params.status);
  if (params.subscriptionStatus) {
    rows = rows.filter((b) => b.subscription?.status === params.subscriptionStatus);
  }
  return Promise.resolve(paged(rows, params.page, params.pageSize));
}

export function demoPlatformBusinessDetail(businessId: string): Promise<PlatformBusinessDetail> {
  return Promise.resolve(detailFor(businessId));
}

export function demoPlatformBusinessStatus(
  businessId: string,
  input: { action: 'ACTIVATE' | 'SUSPEND' | 'REACTIVATE'; reason?: string },
): Promise<unknown> {
  const row = DEMO_BUSINESSES.find((b) => b.id === businessId);
  if (!row) return Promise.reject(new Error('Business not found'));
  const next =
    input.action === 'SUSPEND' ? 'SUSPENDED' : input.action === 'REACTIVATE' ? 'ACTIVE' : 'ACTIVE';
  statusOverrides.set(businessId, next);
  DEMO_AUDIT.unshift({
    id: `demo-audit-${Date.now()}`,
    action: `platform.business.${input.action.toLowerCase()}`,
    actorType: 'USER',
    actorUserId: 'demo-owner',
    targetType: 'Business',
    targetId: businessId,
    businessId,
    businessName: row.name,
    outcome: 'SUCCESS',
    before: { status: row.status },
    after: { status: next },
    metadata: input.reason ? { reason: input.reason } : {},
    occurredAt: new Date().toISOString(),
  });
  return Promise.resolve({ id: businessId, status: next });
}

export function demoPlatformSubscriptions(params: {
  status?: string;
  billingCycle?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformSubscriptionRow>> {
  let rows = DEMO_SUBSCRIPTIONS;
  if (params.status) rows = rows.filter((s) => s.status === params.status);
  if (params.billingCycle) rows = rows.filter((s) => s.billingCycle === params.billingCycle);
  return Promise.resolve(paged(rows, params.page, params.pageSize));
}

export function demoPlatformPlans(): Promise<PlatformPlan[]> {
  return Promise.resolve(DEMO_PLANS);
}

export function demoPlatformPayments(params: {
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformPaymentRow>> {
  let rows = DEMO_PAYMENTS;
  if (params.status) rows = rows.filter((p) => p.status === params.status);
  return Promise.resolve(paged(rows, params.page, params.pageSize));
}

export function demoPlatformUsers(params: {
  q?: string;
  status?: string;
  platformOnly?: 'true' | 'false';
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformUserRow>> {
  let rows = DEMO_USERS;
  if (params.q) {
    const q = params.q.toLowerCase();
    rows = rows.filter(
      (u) => u.email.toLowerCase().includes(q) || u.fullName.toLowerCase().includes(q),
    );
  }
  if (params.status) rows = rows.filter((u) => u.status === params.status);
  if (params.platformOnly === 'true') rows = rows.filter((u) => u.platformRole);
  if (params.platformOnly === 'false') rows = rows.filter((u) => !u.platformRole);
  return Promise.resolve(paged(rows, params.page, params.pageSize));
}

export function demoPlatformSetUserRole(
  _userId: string,
  _roleCode: 'PLATFORM_OWNER' | null,
): Promise<unknown> {
  // Simulated — demo platform roles are not persisted.
  return Promise.resolve({});
}

export function demoPlatformAuditLogs(params: {
  businessId?: string;
  action?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paged<PlatformAuditEvent>> {
  let rows = DEMO_AUDIT;
  if (params.businessId) rows = rows.filter((e) => e.businessId === params.businessId);
  if (params.action) rows = rows.filter((e) => e.action.includes(params.action!));
  return Promise.resolve(paged(rows, params.page, params.pageSize));
}

export function demoPlatformSettings(): Promise<PlatformSetting[]> {
  return Promise.resolve(DEMO_SETTINGS);
}

export function demoPlatformUpdateSetting(_key: string, _value: unknown): Promise<unknown> {
  return Promise.resolve({});
}

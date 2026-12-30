import { useSyncExternalStore } from 'react';
import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getServiceMode } from '../../../lib/service-mode';
import { apiPlanAllows } from './plan-entitlements';
import { findPlan, SUBSCRIPTION_PLANS, type PlanDefinition } from './subscription-plans';
import type { TranslationKey } from '../../../lib/i18n/en';

/**
 * Demo-mode plan state for the experience preview.
 *
 * The authoritative demo subscription lives in the billing store used by
 * DemoSubscriptionService (`arp.demo.billing.v1`, keyed by businessId). This
 * module reads/writes `subscription.planId` there so the plan selector, the
 * subscription page and feature gating all observe the same value. API mode
 * never touches this — real entitlements come from the backend.
 */

const BILLING_KEY = 'arp.demo.billing.v1';
const DEFAULT_PLAN_ID = 'growth';

interface BillingSubscription {
  businessId?: string;
  planId?: string;
  status?: string;
  billingCycle?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  trialEndsAt?: string;
  createdAt?: string;
}

interface BillingEntry {
  subscription?: BillingSubscription;
  attempts?: unknown[];
  events?: unknown[];
}

type BillingStore = Record<string, BillingEntry>;

function readStore(): BillingStore {
  try {
    const raw = window.localStorage.getItem(BILLING_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as BillingStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: BillingStore): void {
  try {
    window.localStorage.setItem(BILLING_KEY, JSON.stringify(store));
  } catch {
    // Storage blocked — plan stays in-memory for this tab.
  }
}

/** Active demo plan for a business; defaults to the seeded trial plan. */
export function getDemoPlanId(businessId: string | null): string {
  if (!businessId || typeof window === 'undefined') return DEFAULT_PLAN_ID;
  const sub = readStore()[businessId]?.subscription;
  return sub?.planId ?? DEFAULT_PLAN_ID;
}

/**
 * Switch the demo plan for a business. Preserves subscription status,
 * billing cycle and period dates — only the plan changes, mirroring a plan
 * change on the subscription page.
 */
export function setDemoPlanId(businessId: string, planId: string): void {
  if (!findPlan(planId)) return;
  const store = readStore();
  const entry = (store[businessId] ??= {});
  const now = new Date();
  // Mirror DemoSubscriptionService.seedSubscription: a fresh demo
  // subscription is a 14-day trial on the monthly cycle.
  const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const existing = entry.subscription;
  entry.subscription = {
    businessId,
    planId,
    status: existing?.status ?? 'trialing',
    billingCycle: existing?.billingCycle ?? 'monthly',
    currentPeriodStart: existing?.currentPeriodStart ?? now.toISOString(),
    currentPeriodEnd: existing?.currentPeriodEnd ?? trialEnd,
    cancelAtPeriodEnd: existing?.cancelAtPeriodEnd ?? false,
    trialEndsAt: existing?.trialEndsAt ?? trialEnd,
    createdAt: existing?.createdAt ?? now.toISOString(),
  };
  writeStore(store);
  notify();
}

// -- Tiny subscription store so components re-render on plan changes ---------

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reactive demo plan id for the given business (demo mode only). */
export function useDemoPlanId(businessId: string | null): string {
  return useSyncExternalStore(
    subscribe,
    () => getDemoPlanId(businessId),
    () => DEFAULT_PLAN_ID,
  );
}

/**
 * Plan entitlement check. `requiredFeatures` lists acceptable plan feature
 * keys (e.g. reports accepts either full or basic reports). Returns true
 * when the business's demo plan includes at least one of them.
 */
export function demoPlanAllows(
  businessId: string | null,
  requiredFeatures: readonly string[],
): boolean {
  const plan = findPlan(getDemoPlanId(businessId));
  if (!plan) return false;
  return requiredFeatures.some((f) => plan.featureKeys.includes(f));
}

/** Feature check against an explicit plan id (no store read). */
export function planFeaturesInclude(planId: string, requiredFeatures: readonly string[]): boolean {
  const plan = findPlan(planId);
  if (!plan) return false;
  return requiredFeatures.some((f) => plan.featureKeys.includes(f));
}

/**
 * Reactive plan-entitlement check for the active business — demo mode reads
 * the demo plan store, API mode reads the subscription summary attached to
 * the membership (same resolution as RequireModuleAccess). UX gating only;
 * the backend re-checks every request.
 */
export function usePlanAllows(requiredFeatures: readonly string[]): boolean {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const isDemo = getServiceMode() === 'demo';
  const planId = useDemoPlanId(workspace.activeBusinessId);
  if (isDemo) return planFeaturesInclude(planId, requiredFeatures);
  const membershipPlan = session.memberships.find(
    (m) => m.businessId === workspace.activeBusinessId,
  )?.plan;
  return apiPlanAllows(membershipPlan, requiredFeatures);
}

/**
 * Plan gates for routes that have no dedicated NAV_ITEMS entry (sub-pages
 * inside a section). Checked in addition to nav-item `planFeatures` —
 * effective demo access = role permission AND every applicable plan gate.
 */
export interface DemoPlanGate {
  /** Path prefix this gate applies to. */
  prefix: string;
  features: readonly string[];
  /** i18n key naming the gated feature for the locked page. */
  labelKey: TranslationKey;
}

export const DEMO_PLAN_GATES: readonly DemoPlanGate[] = [
  {
    prefix: '/app/reports/purchasing',
    features: ['subscription.feature.purchasing'],
    labelKey: 'reports.tabs.purchasing',
  },
];

/** Longest-prefix match, mirroring RequireModuleAccess's nav resolution. */
export function demoPlanGateFor(pathname: string): DemoPlanGate | null {
  return (
    DEMO_PLAN_GATES.filter(
      (g) => pathname === g.prefix || pathname.startsWith(`${g.prefix}/`),
    ).sort((a, b) => b.prefix.length - a.prefix.length)[0] ?? null
  );
}

/**
 * Branch activation rule (demo preview): a branch may be activated when
 * its position is within the plan's maxBranches, OR it is the currently
 * active branch — downgrading a plan never deactivates the branch the
 * user is already working in; its data is preserved.
 */
export function demoBranchActivatable(
  index: number,
  maxBranches: number,
  isActive: boolean,
): boolean {
  return index < maxBranches || isActive;
}

/**
 * Cheapest catalog plan that includes at least one of `features` — used to
 * tell the user which plan unlocks a locked feature. Plans are nested
 * (Business ⊃ Growth ⊃ Starter), so the first match is the entry tier.
 */
export function requiredPlanFor(features: readonly string[]): PlanDefinition | undefined {
  return SUBSCRIPTION_PLANS.find((p) => features.some((f) => p.featureKeys.includes(f)));
}

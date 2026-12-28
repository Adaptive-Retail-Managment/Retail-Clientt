import type { SessionPlanInfo } from '../../../app/contexts/session';

/**
 * API-mode plan entitlement checks — UX gating only.
 *
 * Mirrors the backend EntitlementsService semantics exactly:
 *  - TRIALING grants until trialEndsAt; ACTIVE and PAST_DUE grant;
 *    SUSPENDED / CANCELLED / EXPIRED deny.
 *  - No subscription (null) denies gated features.
 *  - `undefined` (demo memberships, legacy sessions) does not gate —
 *    demo mode uses demo-plan-store instead.
 *
 * The backend re-checks every request; this only shapes what the UI shows.
 */

/** Frontend plan feature key → backend PlanFeature key. */
const FRONTEND_TO_BACKEND: Record<string, string> = {
  'subscription.feature.pos': 'pos',
  'subscription.feature.catalog': 'catalog',
  'subscription.feature.inventory': 'inventory',
  'subscription.feature.purchasing': 'purchasing',
  'subscription.feature.reports': 'reports',
  'subscription.feature.reportsBasic': 'reports_basic',
  'subscription.feature.multiBranch': 'multi_branch',
  'subscription.feature.employees': 'employees',
  'subscription.feature.expenses': 'expenses',
  'subscription.feature.aiInsights': 'ai_insights',
  'subscription.feature.prioritySupport': 'priority_support',
};

/** True when the subscription status currently grants plan entitlements. */
export function apiSubscriptionGrants(plan: SessionPlanInfo): boolean {
  if (plan.status === 'TRIALING') {
    return !plan.trialEndsAt || new Date(plan.trialEndsAt).getTime() > Date.now();
  }
  return plan.status === 'ACTIVE' || plan.status === 'PAST_DUE';
}

/**
 * Whether the business's API subscription includes at least one of the
 * required frontend feature keys. `plan === undefined` → not gated
 * (demo/unknown); `null` → no subscription → denied.
 */
export function apiPlanAllows(
  plan: SessionPlanInfo | null | undefined,
  requiredFeatures: readonly string[],
): boolean {
  if (plan === undefined) return true;
  if (plan === null || !apiSubscriptionGrants(plan)) return false;
  return requiredFeatures.some((f) => {
    const backendKey = FRONTEND_TO_BACKEND[f];
    return backendKey !== undefined && plan.featureKeys.includes(backendKey);
  });
}

/**
 * Subscription plan catalog — CONFIGURABLE.
 *
 * Prices are ETB-only and intentionally centralized here: the commercial
 * team has not finalized pricing yet, so every amount lives in this one
 * file (or can later be served from the backend Plan/PlanPrice tables).
 * Do NOT scatter price literals through pages or services.
 *
 * `branches` is the enforced plan limit surfaced to the backend contract;
 * the demo service checks it before allowing branch growth.
 */

export type BillingCycle = 'monthly' | 'yearly';

export interface PlanDefinition {
  id: string;
  nameKey: string;
  taglineKey: string;
  /** ETB per month when billed monthly. */
  monthlyEtb: number;
  /** ETB per year when billed yearly (typically ~10× monthly). */
  yearlyEtb: number;
  /** Maximum branches allowed on this plan. */
  maxBranches: number;
  featureKeys: string[];
}

export const SUBSCRIPTION_PLANS: readonly PlanDefinition[] = [
  {
    id: 'starter',
    nameKey: 'subscription.plan.starter.name',
    taglineKey: 'subscription.plan.starter.tagline',
    monthlyEtb: 499,
    yearlyEtb: 4990,
    maxBranches: 1,
    featureKeys: [
      'subscription.feature.pos',
      'subscription.feature.catalog',
      'subscription.feature.inventory',
      'subscription.feature.reportsBasic',
      'subscription.feature.reports',
    ],
  },
  {
    id: 'growth',
    nameKey: 'subscription.plan.growth.name',
    taglineKey: 'subscription.plan.growth.tagline',
    monthlyEtb: 1499,
    yearlyEtb: 14990,
    maxBranches: 3,
    featureKeys: [
      'subscription.feature.pos',
      'subscription.feature.catalog',
      'subscription.feature.inventory',
      'subscription.feature.purchasing',
      'subscription.feature.reports',
      'subscription.feature.multiBranch',
      'subscription.feature.employees',
      'subscription.feature.expenses',
      'subscription.feature.aiInsights',
    ],
  },
  {
    id: 'business',
    nameKey: 'subscription.plan.business.name',
    taglineKey: 'subscription.plan.business.tagline',
    monthlyEtb: 2999,
    yearlyEtb: 29990,
    maxBranches: 10,
    featureKeys: [
      'subscription.feature.pos',
      'subscription.feature.catalog',
      'subscription.feature.inventory',
      'subscription.feature.purchasing',
      'subscription.feature.reports',
      'subscription.feature.multiBranch',
      'subscription.feature.employees',
      'subscription.feature.expenses',
      'subscription.feature.aiInsights',
      'subscription.feature.prioritySupport',
    ],
  },
];

export function findPlan(planId: string): PlanDefinition | undefined {
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId);
}

export function priceFor(plan: PlanDefinition, cycle: BillingCycle): number {
  return cycle === 'yearly' ? plan.yearlyEtb : plan.monthlyEtb;
}

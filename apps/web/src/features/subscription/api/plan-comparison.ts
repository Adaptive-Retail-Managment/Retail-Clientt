import { SUBSCRIPTION_PLANS, type PlanDefinition } from './subscription-plans';
import type { TranslationKey } from '../../../lib/i18n/en';

/**
 * Plan comparison matrix — derived ONLY from the authoritative
 * SUBSCRIPTION_PLANS catalog. No invented entitlements: every row maps to
 * a real featureKey or maxBranches value.
 *
 * Note on reports: the catalog distinguishes `reportsBasic` from `reports`
 * at module level only — the UI labels them "Basic reports" / "Full
 * reports" to mirror the entitlement keys without inventing per-report
 * differences.
 */

export type ComparisonRowKind = 'feature' | 'limit';

export interface PlanComparisonRow {
  key: string;
  labelKey: TranslationKey;
  kind: ComparisonRowKind;
  /** Frontend feature key checked with plan.featureKeys.includes(). */
  featureKey?: string;
}

export const PLAN_COMPARISON_ROWS: readonly PlanComparisonRow[] = [
  {
    key: 'pos',
    labelKey: 'subscription.compare.row.pos',
    kind: 'feature',
    featureKey: 'subscription.feature.pos',
  },
  {
    key: 'catalog',
    labelKey: 'subscription.compare.row.catalog',
    kind: 'feature',
    featureKey: 'subscription.feature.catalog',
  },
  {
    key: 'inventory',
    labelKey: 'subscription.compare.row.inventory',
    kind: 'feature',
    featureKey: 'subscription.feature.inventory',
  },
  {
    key: 'reportsBasic',
    labelKey: 'subscription.compare.row.reportsBasic',
    kind: 'feature',
    featureKey: 'subscription.feature.reportsBasic',
  },
  {
    key: 'reports',
    labelKey: 'subscription.compare.row.reports',
    kind: 'feature',
    featureKey: 'subscription.feature.reports',
  },
  {
    key: 'purchasing',
    labelKey: 'subscription.compare.row.purchasing',
    kind: 'feature',
    featureKey: 'subscription.feature.purchasing',
  },
  {
    key: 'employees',
    labelKey: 'subscription.compare.row.employees',
    kind: 'feature',
    featureKey: 'subscription.feature.employees',
  },
  {
    key: 'expenses',
    labelKey: 'subscription.compare.row.expenses',
    kind: 'feature',
    featureKey: 'subscription.feature.expenses',
  },
  {
    key: 'aiInsights',
    labelKey: 'subscription.compare.row.aiInsights',
    kind: 'feature',
    featureKey: 'subscription.feature.aiInsights',
  },
  { key: 'branches', labelKey: 'subscription.compare.row.branches', kind: 'limit' },
  {
    key: 'prioritySupport',
    labelKey: 'subscription.compare.row.prioritySupport',
    kind: 'feature',
    featureKey: 'subscription.feature.prioritySupport',
  },
];

/** Cell display value: true/false for features, branch count for limits. */
export function planComparisonCell(plan: PlanDefinition, row: PlanComparisonRow): boolean | number {
  if (row.kind === 'limit') return plan.maxBranches;
  return row.featureKey ? plan.featureKeys.includes(row.featureKey) : false;
}

/** Catalog order rank — higher index = higher tier (nested plans). */
export function planRank(planId: string): number {
  return SUBSCRIPTION_PLANS.findIndex((p) => p.id === planId);
}

/** Feature keys present in `target` but not in `current` (upgrade gains). */
export function gainedFeatureKeys(current: PlanDefinition, target: PlanDefinition): string[] {
  return target.featureKeys.filter((f) => !current.featureKeys.includes(f));
}

/** Feature keys present in `current` but not in `target` (downgrade losses). */
export function lostFeatureKeys(current: PlanDefinition, target: PlanDefinition): string[] {
  return current.featureKeys.filter((f) => !target.featureKeys.includes(f));
}

import { useEffect, useState } from 'react';
import type { BusinessContextService, BusinessProfile } from '../api/business-context.service';
import type { DashboardService, DashboardSummary } from '../api/dashboard.service';

export type DashboardStatus = 'loading' | 'ready' | 'error';

export interface DashboardData {
  status: DashboardStatus;
  profile: BusinessProfile | null;
  summary: DashboardSummary | null;
}

interface UseDashboardOptions {
  businessContext: BusinessContextService;
  dashboard: DashboardService;
  /** Active workspace business — null means no valid workspace (fail closed). */
  businessId: string | null;
  /** Active workspace branch — overrides the profile's default branch. */
  branchId?: string | null;
  /** Increment to force a reload (retry button). */
  reloadToken?: number;
}

/**
 * Loads the overview snapshot for the ACTIVE WORKSPACE business/branch —
 * the same selection the topbar switcher and every other module use. There
 * is no fallback to an arbitrary business: a null businessId yields an
 * empty, ready state so the page can show an honest "no workspace" prompt.
 *
 * Only the profile + summary are fetched — the Overview page renders
 * nothing else, so sales-series/activity/module payloads are not
 * requested. Previous data is cleared the moment the scope changes so a
 * business/branch switch can never display another scope's numbers.
 */
export function useDashboard({
  businessContext,
  dashboard,
  businessId,
  branchId = null,
  reloadToken = 0,
}: UseDashboardOptions): DashboardData {
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [status, setStatus] = useState<DashboardStatus>('loading');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!businessId) {
        setProfile(null);
        setSummary(null);
        setStatus('ready');
        return;
      }
      // Clear stale scope data immediately — the page renders skeletons
      // while 'loading', never the previous business/branch's figures.
      setProfile(null);
      setSummary(null);
      setStatus('loading');
      try {
        const base = await businessContext.getContext(businessId);
        if (cancelled) return;

        // Apply the workspace branch selection: the profile's branchId is
        // only the DEFAULT — the active branch comes from the workspace.
        const active =
          (branchId ? base.branches.find((b) => b.branchId === branchId) : undefined) ??
          base.branches.find((b) => b.branchId === base.branchId) ??
          base.branches[0];
        const ctx: BusinessProfile = active
          ? { ...base, branchId: active.branchId, branchName: active.branchName }
          : base;
        setProfile(ctx);

        const sum = await dashboard.getSummary(ctx);
        if (cancelled) return;
        setSummary(sum);
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [businessContext, dashboard, businessId, branchId, reloadToken]);

  return { status, profile, summary };
}

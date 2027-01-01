import { useEffect, useRef, useState } from 'react';
import type { BusinessContextService, BusinessProfile } from '../api/business-context.service';
import type {
  DashboardService,
  DashboardSummary,
  RecentSale,
} from '../api/dashboard.service';

export type DashboardStatus = 'loading' | 'ready' | 'error';

export interface DashboardData {
  status: DashboardStatus;
  profile: BusinessProfile | null;
  summary: DashboardSummary | null;
  /** null = the request failed (distinct from a genuinely empty list). */
  recentSales: RecentSale[] | null;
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
 * Loads the Overview for the ACTIVE WORKSPACE business/branch — the same
 * selection the topbar switcher and every other module use. There is no
 * fallback to an arbitrary business: a null businessId yields an empty,
 * ready state so the page can show an honest "no workspace" prompt.
 *
 * Stability rules:
 * - Exactly two service calls per load (summary + recent sales) — no
 *   chart/activity/module fetches the Overview no longer renders.
 * - Previous data stays on screen while a reload (branch switch, retry)
 *   is in flight; states are only replaced when fresh data arrives, so
 *   the UI never flashes back to a skeleton.
 * - 'loading' is only reported before the FIRST successful resolution —
 *   later failures keep the last good data instead of error-flashing.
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
  const [recentSales, setRecentSales] = useState<RecentSale[] | null>(null);
  const [status, setStatus] = useState<DashboardStatus>('loading');
  // True once any load has resolved — gates the full-page loading/error
  // states so refetches never blank the dashboard.
  const resolvedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!businessId) {
        resolvedRef.current = false;
        setProfile(null);
        setSummary(null);
        setRecentSales(null);
        setStatus('ready');
        return;
      }
      if (!resolvedRef.current) setStatus('loading');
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

        const [sum, sales] = await Promise.allSettled([
          dashboard.getSummary(ctx),
          dashboard.getRecentSales(ctx),
        ]);
        if (cancelled) return;

        // Commit profile + metrics together so the header and cards can
        // never disagree about which business/branch the numbers belong to.
        setProfile(ctx);
        setSummary(sum.status === 'fulfilled' ? sum.value : null);
        setRecentSales(sales.status === 'fulfilled' ? sales.value : null);

        const firstLoad = !resolvedRef.current;
        resolvedRef.current = true;
        if (firstLoad && sum.status === 'rejected' && sales.status === 'rejected') {
          setStatus('error');
        } else {
          setStatus('ready');
        }
      } catch {
        if (cancelled) return;
        if (!resolvedRef.current) {
          resolvedRef.current = true;
          setStatus('error');
        }
        // After a successful load a failed refetch keeps the last good
        // data on screen — no error flash on transient failures.
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [businessContext, dashboard, businessId, branchId, reloadToken]);

  return { status, profile, summary, recentSales };
}

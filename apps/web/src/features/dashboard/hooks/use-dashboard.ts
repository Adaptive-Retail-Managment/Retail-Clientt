import { useEffect, useState } from 'react';
import type { BusinessContextService, BusinessProfile } from '../api/business-context.service';
import type {
  ActivityItem,
  DashboardService,
  DashboardSummary,
  ModuleDescriptor,
  SalesPoint,
} from '../api/dashboard.service';

export type DashboardStatus = 'loading' | 'ready' | 'error';

export interface DashboardData {
  status: DashboardStatus;
  profile: BusinessProfile | null;
  summary: DashboardSummary | null;
  salesSeries: SalesPoint[];
  activity: ActivityItem[];
  modules: ModuleDescriptor[];
  /** True when any section returned no data (distinct from hard failure). */
  hasEmptySections: boolean;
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
 * Loads the dashboard for the ACTIVE WORKSPACE business/branch — the same
 * selection the topbar switcher and every other module use. There is no
 * fallback to an arbitrary business: a null businessId yields an empty,
 * ready state so the page can show an honest "no workspace" prompt.
 *
 * Sections load independently so one failure doesn't blank the page; a
 * total failure surfaces as status 'error'.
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
  const [salesSeries, setSalesSeries] = useState<SalesPoint[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [modules, setModules] = useState<ModuleDescriptor[]>([]);
  const [status, setStatus] = useState<DashboardStatus>('loading');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!businessId) {
        setProfile(null);
        setSummary(null);
        setSalesSeries([]);
        setActivity([]);
        setModules([]);
        setStatus('ready');
        return;
      }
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

        const [sum, series, acts, mods] = await Promise.allSettled([
          dashboard.getSummary(ctx),
          dashboard.getSalesSeries(ctx, 14),
          dashboard.getRecentActivity(ctx),
          dashboard.getModules(),
        ]);
        if (cancelled) return;

        setSummary(sum.status === 'fulfilled' ? sum.value : null);
        setSalesSeries(series.status === 'fulfilled' ? series.value : []);
        setActivity(acts.status === 'fulfilled' ? acts.value : []);
        setModules(mods.status === 'fulfilled' ? mods.value : []);

        const allFailed = [sum, series, acts].every((r) => r.status === 'rejected');
        setStatus(allFailed ? 'error' : 'ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [businessContext, dashboard, businessId, branchId, reloadToken]);

  const hasEmptySections =
    status === 'ready' &&
    businessId !== null &&
    (summary === null || salesSeries.length === 0 || activity.length === 0 || modules.length === 0);

  return { status, profile, summary, salesSeries, activity, modules, hasEmptySections };
}

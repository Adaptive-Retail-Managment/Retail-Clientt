import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { isDemoEnvironment } from '../../../lib/demo/mode';
import { createReportsService } from '../../../lib/service-factories';
import type { ReportsActor } from '../api/demo-reports.service';
import type { ReportsService, ReportQuery } from '../api/reports.types';

const DEMO_OWNER_ACTOR: ReportsActor = {
  userId: 'demo-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface ReportsContext {
  service: ReportsService;
  actor: ReportsActor;
  businessId: string | null;
  branchId: string | null;
  /** Business-wide report rights (owner/admin). */
  canViewBusiness: boolean;
  /** Branch-scoped report rights (manager). */
  canViewBranch: boolean;
  /** Purchasing analytics visibility. */
  canViewPurchasing: boolean;
  /** Cost/margin-level figures (valuation). */
  canViewCost: boolean;
}

export function useReportsService(): ReportsContext {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();

  const businessId = workspace.activeBusinessId;

  const actor = useMemo<ReportsActor>(() => {
    const membership = businessId
      ? session.memberships.find((m) => m.businessId === businessId)
      : session.memberships[0];
    if (!membership) return isDemoEnvironment() ? DEMO_OWNER_ACTOR : DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);

  const service = useMemo(() => createReportsService(actor), [actor]);

  return {
    service,
    actor,
    businessId,
    branchId: workspace.activeBranchId,
    canViewBusiness: can('reports.view'),
    canViewBranch: can('reports.branch'),
    canViewPurchasing: can('reports.view') || can('purchasing.manage') || can('purchasing.records'),
    canViewCost: can('reports.view'),
  };
}

// -- Report data loading ------------------------------------------------------

export type ReportStatus = 'idle' | 'loading' | 'ready' | 'error';
export interface ReportState<T> {
  status: ReportStatus;
  data: T | null;
  refresh: () => void;
}

function useReport<T>(
  service: ReportsService | null,
  businessId: string | null,
  load: ((s: ReportsService, b: string) => Promise<T>) | null,
  deps: readonly unknown[],
): ReportState<T> {
  const [status, setStatus] = useState<ReportStatus>('idle');
  const [data, setData] = useState<T | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);
  const loadKey = JSON.stringify(deps);

  useEffect(() => {
    if (!service || !businessId || !load) {
      setStatus('idle');
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    load(service, businessId)
      .then((result) => {
        if (seq.current !== current) return;
        setData(result);
        setStatus('ready');
      })
      .catch(() => {
        if (seq.current !== current) return;
        setStatus('error');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, businessId, reloadToken, loadKey]);

  return { status, data, refresh };
}

function useReportQuery(query: ReportQuery) {
  return useMemo(() => query, [JSON.stringify(query)]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useSalesReport(
  service: ReportsService | null,
  businessId: string | null,
  query: ReportQuery,
) {
  const q = useReportQuery(query);
  const load = useCallback((s: ReportsService, b: string) => s.getSalesReport(b, q), [q]);
  return useReport(service, businessId, load, [q]);
}

export function useInventoryReport(
  service: ReportsService | null,
  businessId: string | null,
  query: ReportQuery,
) {
  const q = useReportQuery(query);
  const load = useCallback((s: ReportsService, b: string) => s.getInventoryReport(b, q), [q]);
  return useReport(service, businessId, load, [q]);
}

export function useProductReport(
  service: ReportsService | null,
  businessId: string | null,
  query: ReportQuery,
) {
  const q = useReportQuery(query);
  const load = useCallback((s: ReportsService, b: string) => s.getProductReport(b, q), [q]);
  return useReport(service, businessId, load, [q]);
}

export function usePurchasingReport(
  service: ReportsService | null,
  businessId: string | null,
  query: ReportQuery,
) {
  const q = useReportQuery(query);
  const load = useCallback((s: ReportsService, b: string) => s.getPurchasingReport(b, q), [q]);
  return useReport(service, businessId, load, [q]);
}

export function useBranchComparison(
  service: ReportsService | null,
  businessId: string | null,
  query: ReportQuery,
) {
  const q = useReportQuery(query);
  const load = useCallback((s: ReportsService, b: string) => s.getBranchComparison(b, q), [q]);
  return useReport(service, businessId, load, [q]);
}

export function useActivityReport(
  service: ReportsService | null,
  businessId: string | null,
  query: ReportQuery,
) {
  const q = useReportQuery(query);
  const load = useCallback((s: ReportsService, b: string) => s.getActivityReport(b, q), [q]);
  return useReport(service, businessId, load, [q]);
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { isDemoEnvironment } from '../../../lib/demo/mode';
import { createSalesService } from '../../../lib/service-factories';
import type { OfflineTransaction } from '../../../lib/offline';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import type { SalesActor } from '../api/demo-sales.service';
import type { SalesService } from '../api/sales.service';
import type {
  ReconciliationException,
  RegisterSession,
  Sale,
  SalePage,
  SaleQuery,
  SalesReturn,
  SellableItem,
} from '../api/sales.types';

/**
 * Until the auth contract lands, an unauthenticated demo session resolves to
 * the demo cashier actor so the till stays explorable — POS access is the
 * cashier role per ROLE_PERMISSIONS (owner deliberately lacks pos.access).
 */
const DEMO_CASHIER_ACTOR: SalesActor = {
  userId: 'demo-cashier',
  displayName: 'Demo Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [],
};

/** Fail-closed actor for non-demo environments without a session membership. */
const DENIED_ACTOR: SalesActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface SalesContext {
  service: SalesService;
  businessId: string | null;
  branchId: string | null;
  /** True when the actor may operate the till (pos.access). */
  canSell: boolean;
  /** True when the actor may view sales/register/exception records. */
  canViewSales: boolean;
  /** True when the actor may inspect returns / resolve exceptions. */
  canPhysical: boolean;
  actorName: string;
}

/** Builds a SalesService bound to the current session actor + offline queue. */
export function useSalesService(): SalesContext {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();

  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

  const actor = useMemo<SalesActor>(() => {
    const membership = businessId
      ? session.memberships.find((m) => m.businessId === businessId)
      : session.memberships[0];
    // Demo cashier fallback exists only inside the explicit demo environment;
    // outside demo mode a missing membership fails closed with no permissions.
    if (!membership) return isDemoEnvironment() ? DEMO_CASHIER_ACTOR : DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);

  const service = useMemo(() => createSalesService(actor), [actor]);

  return {
    service,
    businessId,
    branchId,
    canSell: can('pos.access'),
    canViewSales: can('sales.view') || can('pos.access'),
    canPhysical: can('inventory.manage') || can('inventory.physical'),
    actorName: actor.displayName,
  };
}

type LoadState<T> = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: T | null;
  refresh: () => void;
};

function useResource<T>(
  service: SalesService | null,
  businessId: string | null,
  load: ((service: SalesService, businessId: string) => Promise<T>) | null,
  deps: readonly unknown[],
): LoadState<T> {
  const [status, setStatus] = useState<LoadState<T>['status']>('idle');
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
    let cancelled = false;
    const id = ++seq.current;
    setStatus('loading');
    load(service, businessId)
      .then((result) => {
        if (cancelled || id !== seq.current) return;
        setData(result);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled && id === seq.current) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, businessId, loadKey, reloadToken]);

  return { status, data, refresh };
}

export function useSellableItems(
  service: SalesService | null,
  businessId: string | null,
  branchId: string | null,
): LoadState<SellableItem[]> {
  const load = useCallback(
    (svc: SalesService, biz: string) =>
      branchId ? svc.listSellable(biz, branchId) : Promise.resolve([]),
    [branchId],
  );
  return useResource(service, businessId && branchId ? businessId : null, load, [branchId]);
}

export function useOpenSession(
  service: SalesService | null,
  businessId: string | null,
  branchId: string | null,
): LoadState<RegisterSession | null> {
  const load = useCallback(
    (svc: SalesService, biz: string) =>
      branchId ? svc.getOpenSession(biz, branchId) : Promise.resolve(null),
    [branchId],
  );
  return useResource(service, businessId && branchId ? businessId : null, load, [branchId]);
}

export function useSales(
  service: SalesService | null,
  businessId: string | null,
  query: SaleQuery,
): LoadState<SalePage> {
  const load = useCallback(
    (svc: SalesService, biz: string) => svc.listSales(biz, query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(query)],
  );
  return useResource(service, businessId, load, [query]);
}

export function useSale(
  service: SalesService | null,
  businessId: string | null,
  saleId: string | undefined,
): LoadState<Sale> {
  const load = useCallback(
    (svc: SalesService, biz: string) =>
      svc.getSale(biz, saleId!).then((s) => {
        if (!s) throw new Error('not found');
        return s;
      }),
    [saleId],
  );
  return useResource(service, businessId, saleId ? load : null, [saleId]);
}

export function useSessions(
  service: SalesService | null,
  businessId: string | null,
): LoadState<RegisterSession[]> {
  const load = useCallback((svc: SalesService, biz: string) => svc.listSessions(biz), []);
  return useResource(service, businessId, load, []);
}

export function useReturns(
  service: SalesService | null,
  businessId: string | null,
): LoadState<SalesReturn[]> {
  const load = useCallback((svc: SalesService, biz: string) => svc.listReturns(biz), []);
  return useResource(service, businessId, load, []);
}

export function useExceptions(
  service: SalesService | null,
  businessId: string | null,
): LoadState<ReconciliationException[]> {
  const load = useCallback((svc: SalesService, biz: string) => svc.listExceptions(biz), []);
  return useResource(service, businessId, load, []);
}

export function usePendingTransactions(
  service: SalesService | null,
  businessId: string | null,
): LoadState<OfflineTransaction[]> {
  const load = useCallback(
    async (svc: SalesService, biz: string) =>
      (await svc.listPendingTransactions()).filter((t) => t.businessId === biz),
    [],
  );
  return useResource(service, businessId, load, []);
}

/** Business profile (name/branch/contact) for receipts and headers. */
export function useSalesBusinessProfile(businessId: string | null): LoadState<BusinessProfile> {
  const load = useCallback(
    (_svc: SalesService, biz: string) => defaultBusinessContextService.getContext(biz),
    [],
  );
  return useResource({} as SalesService, businessId, load, []);
}

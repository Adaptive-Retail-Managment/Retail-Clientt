import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { isDemoEnvironment } from '../../../lib/demo/mode';
import { createInventoryService, getCatalogService } from '../../../lib/service-factories';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import type { Product } from '../../catalog/api/catalog.types';
import type { InventoryActor } from '../api/demo-inventory.service';
import type { InventoryService } from '../api/inventory.service';
import type {
  BalancePage,
  BalanceQuery,
  ExpiryReport,
  InventorySummary,
  MovementPage,
  MovementQuery,
  ReceivingRecord,
  Stocktake,
  StockTransfer,
} from '../api/inventory.types';

/**
 * Until the auth contract lands, an unauthenticated session resolves to the
 * demo owner actor SOLELY inside the explicit demo environment — outside demo
 * mode the fallback carries no permissions and every service call fails
 * closed. Once a real membership exists, its role permissions and branch
 * assignments drive every service-level check.
 */
const DEMO_OWNER_ACTOR: InventoryActor = {
  userId: 'demo-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};

/** Fail-closed actor for non-demo environments without a session membership. */
const DENIED_ACTOR: InventoryActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface InventoryContext {
  service: InventoryService;
  businessId: string | null;
  branchId: string | null;
  /** True when the actor may perform physical stock operations. */
  canPhysical: boolean;
  /** True when the actor holds approval/oversight authority (owner). */
  canApprove: boolean;
  /** Display name recorded on movements as performedBy. */
  actorName: string;
}

/**
 * Builds an InventoryService bound to the current session actor. A new
 * instance is created only when the actor identity changes — the underlying
 * DemoDatabase (and its seed cache) is shared.
 */
export function useInventoryService(): InventoryContext {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();

  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

  const actor = useMemo<InventoryActor>(() => {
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

  const service = useMemo(() => createInventoryService(actor), [actor]);

  return {
    service,
    businessId,
    branchId,
    canPhysical: can('inventory.physical') || can('inventory.manage'),
    canApprove: can('inventory.manage'),
    actorName: actor.displayName,
  };
}

type LoadState<T> = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: T | null;
  refresh: () => void;
};

function useResource<T>(
  service: InventoryService | null,
  businessId: string | null,
  load: ((service: InventoryService, businessId: string) => Promise<T>) | null,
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

export function useBalances(
  service: InventoryService | null,
  businessId: string | null,
  query: BalanceQuery,
): LoadState<BalancePage> {
  const load = useCallback(
    (svc: InventoryService, biz: string) => svc.listBalances(biz, query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(query)],
  );
  return useResource(service, businessId, load, [query]);
}

export function useMovements(
  service: InventoryService | null,
  businessId: string | null,
  query: MovementQuery,
): LoadState<MovementPage> {
  const load = useCallback(
    (svc: InventoryService, biz: string) => svc.listMovements(biz, query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(query)],
  );
  return useResource(service, businessId, load, [query]);
}

export function useStocktakes(
  service: InventoryService | null,
  businessId: string | null,
): LoadState<Stocktake[]> {
  const load = useCallback((svc: InventoryService, biz: string) => svc.listStocktakes(biz), []);
  return useResource(service, businessId, load, []);
}

export function useStocktake(
  service: InventoryService | null,
  businessId: string | null,
  stocktakeId: string | undefined,
): LoadState<Stocktake> {
  const load = useCallback(
    (svc: InventoryService, biz: string) =>
      svc.getStocktake(biz, stocktakeId!).then((s) => {
        if (!s) throw new Error('not found');
        return s;
      }),
    [stocktakeId],
  );
  return useResource(service, businessId, stocktakeId ? load : null, [stocktakeId]);
}

export function useTransfers(
  service: InventoryService | null,
  businessId: string | null,
): LoadState<StockTransfer[]> {
  const load = useCallback((svc: InventoryService, biz: string) => svc.listTransfers(biz), []);
  return useResource(service, businessId, load, []);
}

export function useTransfer(
  service: InventoryService | null,
  businessId: string | null,
  transferId: string | undefined,
): LoadState<StockTransfer> {
  const load = useCallback(
    (svc: InventoryService, biz: string) =>
      svc.getTransfer(biz, transferId!).then((t) => {
        if (!t) throw new Error('not found');
        return t;
      }),
    [transferId],
  );
  return useResource(service, businessId, transferId ? load : null, [transferId]);
}

export function useReceivingRecords(
  service: InventoryService | null,
  businessId: string | null,
): LoadState<ReceivingRecord[]> {
  const load = useCallback((svc: InventoryService, biz: string) => svc.listReceiving(biz), []);
  return useResource(service, businessId, load, []);
}

export function useExpiryReports(
  service: InventoryService | null,
  businessId: string | null,
): LoadState<ExpiryReport[]> {
  const load = useCallback((svc: InventoryService, biz: string) => svc.listExpiryReports(biz), []);
  return useResource(service, businessId, load, []);
}

/** Business profile (industry + branch names) for the active business. */
export function useBusinessProfile(businessId: string | null): LoadState<BusinessProfile> {
  const load = useCallback(
    (_svc: InventoryService, biz: string) => defaultBusinessContextService.getContext(biz),
    [],
  );
  // Reuse the generic resource loader with a dummy service guard.
  return useResource({} as InventoryService, businessId, load, []);
}

/** Active catalog products — pickers for adjustments/transfers/receiving. */
export function useActiveProducts(businessId: string | null): LoadState<Product[]> {
  const load = useCallback(async () => {
    const page = await getCatalogService().listProducts(businessId!, {
      status: 'active',
      pageSize: 50,
    });
    return page.items;
  }, [businessId]);
  const [status, setStatus] = useState<LoadState<Product[]>['status']>('idle');
  const [data, setData] = useState<Product[] | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId) {
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    load()
      .then((items) => {
        if (cancelled) return;
        setData(items);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, load, reloadToken]);

  return { status, data, refresh };
}

export function useInventorySummary(
  service: InventoryService | null,
  businessId: string | null,
  branchId: string | null,
): LoadState<InventorySummary> {
  const load = useCallback(
    (svc: InventoryService, biz: string) => svc.getSummary(biz, branchId),
    [branchId],
  );
  return useResource(service, businessId, load, [branchId]);
}

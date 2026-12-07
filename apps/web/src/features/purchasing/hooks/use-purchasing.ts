import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { isDemoEnvironment } from '../../../lib/demo/mode';
import { createPurchasingService } from '../../../lib/service-factories';
import type { PurchasingActor } from '../api/demo-purchasing.service';
import type { PurchasingService } from '../api/purchasing.service';
import type {
  OrderPage,
  OrderQuery,
  PurchaseOrder,
  PurchaseOrderEvent,
  PurchasingSummary,
  Supplier,
  SupplierPage,
  SupplierQuery,
} from '../api/purchasing.types';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';

/**
 * Until the auth contract lands, an unauthenticated session resolves to the
 * demo owner actor SOLELY inside the explicit demo environment — outside demo
 * mode the fallback carries no permissions and every service call fails
 * closed (same pattern as use-inventory / use-sales).
 */
const DEMO_OWNER_ACTOR: PurchasingActor = {
  userId: 'demo-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};

const DENIED_ACTOR: PurchasingActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface PurchasingContext {
  service: PurchasingService;
  businessId: string | null;
  branchId: string | null;
  canManageSuppliers: boolean;
  canWriteOrders: boolean;
  canApprove: boolean;
  canPlace: boolean;
  /** Physical receiving is gated by the inventory service's own checks. */
  canReceive: boolean;
  actorName: string;
}

export function usePurchasingService(): PurchasingContext {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();

  const businessId = workspace.activeBusinessId;

  const actor = useMemo<PurchasingActor>(() => {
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

  const service = useMemo(() => createPurchasingService(actor), [actor]);

  return {
    service,
    businessId,
    branchId: workspace.activeBranchId,
    canManageSuppliers: can('suppliers.manage'),
    canWriteOrders:
      can('purchasing.manage') || can('purchasing.records') || can('purchasing.prepare'),
    canApprove: can('purchasing.manage'),
    canPlace: can('purchasing.manage') || can('purchasing.records'),
    canReceive: can('inventory.physical') || can('inventory.manage'),
    actorName: actor.displayName,
  };
}

type LoadState<T> = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: T | null;
  refresh: () => void;
};

function useResource<T>(
  service: PurchasingService | null,
  businessId: string | null,
  load: ((service: PurchasingService, businessId: string) => Promise<T>) | null,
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

export function useSuppliers(
  service: PurchasingService | null,
  businessId: string | null,
  query?: SupplierQuery,
): LoadState<SupplierPage> {
  const load = useCallback(
    (s: PurchasingService, b: string) => s.listSuppliers(b, query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(query)],
  );
  return useResource(service, businessId, load, [query]);
}

export function useSupplier(
  service: PurchasingService | null,
  businessId: string | null,
  supplierId: string | null,
): LoadState<Supplier> {
  const load = useCallback(
    async (s: PurchasingService, b: string) => {
      const supplier = await s.getSupplier(b, supplierId!);
      if (!supplier) throw new Error('not found');
      return supplier;
    },
    [supplierId],
  );
  return useResource(service, businessId, supplierId ? load : null, [supplierId]);
}

export function useOrders(
  service: PurchasingService | null,
  businessId: string | null,
  query?: OrderQuery,
): LoadState<OrderPage> {
  const load = useCallback(
    (s: PurchasingService, b: string) => s.listOrders(b, query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(query)],
  );
  return useResource(service, businessId, load, [query]);
}

export function useOrder(
  service: PurchasingService | null,
  businessId: string | null,
  orderId: string | null,
): LoadState<PurchaseOrder> {
  const load = useCallback(
    async (s: PurchasingService, b: string) => {
      const order = await s.getOrder(b, orderId!);
      if (!order) throw new Error('not found');
      return order;
    },
    [orderId],
  );
  return useResource(service, businessId, orderId ? load : null, [orderId]);
}

export function useOrderDeliveries(
  service: PurchasingService | null,
  businessId: string | null,
  orderId: string | null,
): LoadState<ReceivingRecord[]> {
  const load = useCallback(
    (s: PurchasingService, b: string) => s.listOrderDeliveries(b, orderId!),
    [orderId],
  );
  return useResource(service, businessId, orderId ? load : null, [orderId]);
}

export function useSupplierOrders(
  service: PurchasingService | null,
  businessId: string | null,
  supplierId: string | null,
): LoadState<PurchaseOrder[]> {
  const load = useCallback(
    (s: PurchasingService, b: string) => s.listSupplierOrders(b, supplierId!),
    [supplierId],
  );
  return useResource(service, businessId, supplierId ? load : null, [supplierId]);
}

export function useOrderEvents(
  service: PurchasingService | null,
  businessId: string | null,
  orderId?: string | null,
): LoadState<PurchaseOrderEvent[]> {
  const load = useCallback(
    (s: PurchasingService, b: string) => s.listEvents(b, orderId ?? undefined),
    [orderId],
  );
  return useResource(service, businessId, load, [orderId]);
}

export function usePurchasingSummary(
  service: PurchasingService | null,
  businessId: string | null,
): LoadState<PurchasingSummary> {
  const load = useCallback((s: PurchasingService, b: string) => s.getSummary(b), []);
  return useResource(service, businessId, load, []);
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { isDemoEnvironment } from '../../../lib/demo/mode';
import {
  getCatalogService,
  createInventoryService,
  createPurchasingService,
  createSalesService,
} from '../../../lib/service-factories';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';
import type { TranslationKey } from '../../../lib/i18n/en';

/**
 * First-time setup checklist — every item is computed from the real demo
 * services (catalog, inventory, purchasing, sales), never hardcoded. Items
 * link to the working screen that completes them. Dismissal is stored per
 * business in localStorage and only hides the card — completion state is
 * always re-derived from service data.
 */

export interface ChecklistItem {
  id: 'business' | 'branch' | 'products' | 'inventory' | 'supplier' | 'order' | 'sale';
  done: boolean;
  href: string;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
}

interface ChecklistState {
  status: 'loading' | 'ready' | 'error';
  items: ChecklistItem[];
  doneCount: number;
  dismissed: boolean;
  dismiss: () => void;
}

const DEMO_OWNER_ACTOR: InventoryActor = {
  userId: 'demo-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};

const DENIED_ACTOR: InventoryActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

function dismissedKey(businessId: string): string {
  return `arp.checklist.dismissed.${businessId}`;
}

export function useSetupChecklist(
  businessId: string | null,
  opts: { hasBusiness: boolean; hasBranch: boolean },
): ChecklistState {
  const { session } = useSession();
  const [status, setStatus] = useState<ChecklistState['status']>('loading');
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const seq = useRef(0);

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

  useEffect(() => {
    if (!businessId) {
      setStatus('ready');
      setItems([]);
      return;
    }
    setDismissed(window.localStorage.getItem(dismissedKey(businessId)) === '1');

    const current = ++seq.current;
    setStatus('loading');

    void (async () => {
      const catalog = getCatalogService();
      const inventory = createInventoryService(actor);
      const purchasing = createPurchasingService(actor);
      const sales = createSalesService(actor);

      const [cat, inv, pur, sal] = await Promise.allSettled([
        catalog.getSummary(businessId),
        inventory.getSummary(businessId),
        purchasing.getSummary(businessId),
        sales.listSales(businessId, { pageSize: 1 }),
      ]);
      if (seq.current !== current) return;

      const orderCount =
        pur.status === 'fulfilled'
          ? pur.value.draftOrders +
            pur.value.pendingApproval +
            pur.value.awaitingDelivery +
            pur.value.partiallyReceived +
            pur.value.completedOrders +
            pur.value.cancelledOrders
          : 0;

      const next: ChecklistItem[] = [
        {
          id: 'business',
          done: opts.hasBusiness,
          href: '/app',
          labelKey: 'checklist.item.business',
          hintKey: 'checklist.item.businessHint',
        },
        {
          id: 'branch',
          done: opts.hasBranch,
          href: '/app',
          labelKey: 'checklist.item.branch',
          hintKey: 'checklist.item.branchHint',
        },
        {
          id: 'products',
          done: cat.status === 'fulfilled' && cat.value.totalProducts > 0,
          href: '/app/products/new',
          labelKey: 'checklist.item.products',
          hintKey: 'checklist.item.productsHint',
        },
        {
          id: 'inventory',
          done: inv.status === 'fulfilled' && inv.value.totalItems > 0,
          href: '/app/inventory/stock',
          labelKey: 'checklist.item.inventory',
          hintKey: 'checklist.item.inventoryHint',
        },
        {
          id: 'supplier',
          done: pur.status === 'fulfilled' && pur.value.activeSuppliers > 0,
          href: '/app/purchasing/suppliers',
          labelKey: 'checklist.item.supplier',
          hintKey: 'checklist.item.supplierHint',
        },
        {
          id: 'order',
          done: orderCount > 0,
          href: '/app/purchasing/orders/new',
          labelKey: 'checklist.item.order',
          hintKey: 'checklist.item.orderHint',
        },
        {
          id: 'sale',
          done: sal.status === 'fulfilled' && sal.value.total > 0,
          href: '/pos',
          labelKey: 'checklist.item.sale',
          hintKey: 'checklist.item.saleHint',
        },
      ];

      setItems(next);
      setStatus('ready');
    })().catch(() => {
      if (seq.current === current) setStatus('error');
    });
  }, [businessId, actor, opts.hasBusiness, opts.hasBranch]);

  const dismiss = useCallback(() => {
    if (!businessId) return;
    try {
      window.localStorage.setItem(dismissedKey(businessId), '1');
    } catch {
      // ignore
    }
    setDismissed(true);
  }, [businessId]);

  const doneCount = items.filter((i) => i.done).length;

  return { status, items, doneCount, dismissed, dismiss };
}

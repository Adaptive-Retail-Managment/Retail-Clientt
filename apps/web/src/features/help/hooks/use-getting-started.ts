import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { getServiceMode } from '../../../lib/service-mode';
import {
  getCatalogService,
  createInventoryService,
  createPurchasingService,
  createSalesService,
  createEmployeesService,
} from '../../../lib/service-factories';
import { demoPlanAllows } from '../../subscription/api/demo-plan-store';
import { apiPlanAllows } from '../../subscription/api/plan-entitlements';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';
import type { ChecklistItemId, GettingStartedItem } from '../types';

/**
 * Getting-started checklist state.
 *
 * Completion is ALWAYS derived from the real services (catalog, inventory,
 * purchasing, sales, employees) for the active business — watching a tour
 * never marks anything done. The only persisted state is UX preference:
 * dismissed flag, optional-item skips and the reports-visit marker, stored
 * per user + business + mode. API mode uses the same real API adapters, so
 * there is no fake completion data in either mode.
 */

export interface ChecklistPrefs {
  dismissed: boolean;
  skipped: ChecklistItemId[];
  visitedReports: boolean;
}

const EMPTY_PREFS: ChecklistPrefs = { dismissed: false, skipped: [], visitedReports: false };

function prefsKey(userId: string | null, businessId: string): string {
  return `arp.help.checklist.v1.${getServiceMode()}.${userId ?? 'anonymous'}.${businessId}`;
}

function loadPrefs(userId: string | null, businessId: string): ChecklistPrefs {
  try {
    const raw = window.localStorage.getItem(prefsKey(userId, businessId));
    if (!raw) return EMPTY_PREFS;
    const parsed = JSON.parse(raw) as Partial<ChecklistPrefs>;
    return {
      dismissed: parsed.dismissed === true,
      skipped: Array.isArray(parsed.skipped) ? parsed.skipped : [],
      visitedReports: parsed.visitedReports === true,
    };
  } catch {
    return EMPTY_PREFS;
  }
}

function savePrefs(userId: string | null, businessId: string, prefs: ChecklistPrefs): void {
  try {
    window.localStorage.setItem(prefsKey(userId, businessId), JSON.stringify(prefs));
  } catch {
    // Storage blocked — preferences degrade to this session only.
  }
}

const DENIED_ACTOR: InventoryActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

interface ItemSpec {
  id: ChecklistItemId;
  href: string;
  tourId: GettingStartedItem['tourId'];
  labelKey: string;
  hintKey: string;
  optional?: boolean;
  /** Any-of permissions required to see the item at all. */
  anyOf?: readonly string[];
  /** Plan features (demo store / API membership plan) required. */
  planFeatures?: readonly string[];
}

const ITEM_SPECS: readonly ItemSpec[] = [
  {
    id: 'business',
    href: '/app/settings',
    tourId: 'switch-business-branch',
    labelKey: 'help.checklist.item.business',
    hintKey: 'help.checklist.item.businessHint',
    anyOf: ['business.settings', 'business.settings.digital'],
  },
  {
    id: 'branch',
    href: '/app/branches',
    tourId: 'add-branch',
    labelKey: 'help.checklist.item.branch',
    hintKey: 'help.checklist.item.branchHint',
    anyOf: ['business.settings', 'business.settings.digital'],
  },
  {
    id: 'product',
    href: '/app/products-inventory/catalogue/new',
    tourId: 'add-product',
    labelKey: 'help.checklist.item.product',
    hintKey: 'help.checklist.item.productHint',
    anyOf: ['catalog.manage', 'catalog.view'],
  },
  {
    id: 'import',
    href: '/app/products-inventory/catalogue/import',
    tourId: 'import-products',
    labelKey: 'help.checklist.item.import',
    hintKey: 'help.checklist.item.importHint',
    optional: true,
    anyOf: ['catalog.manage'],
  },
  {
    id: 'inventory',
    href: '/app/products-inventory/stock',
    tourId: 'receive-stock',
    labelKey: 'help.checklist.item.inventory',
    hintKey: 'help.checklist.item.inventoryHint',
    anyOf: ['inventory.manage', 'inventory.records', 'inventory.physical'],
  },
  {
    id: 'supplier',
    href: '/app/purchasing/suppliers',
    tourId: 'receive-stock',
    labelKey: 'help.checklist.item.supplier',
    hintKey: 'help.checklist.item.supplierHint',
    anyOf: ['purchasing.manage', 'purchasing.records', 'purchasing.prepare'],
    planFeatures: ['subscription.feature.purchasing'],
  },
  {
    id: 'purchase',
    href: '/app/purchasing/orders/new',
    tourId: 'receive-stock',
    labelKey: 'help.checklist.item.purchase',
    hintKey: 'help.checklist.item.purchaseHint',
    anyOf: ['purchasing.manage', 'purchasing.records', 'purchasing.prepare'],
    planFeatures: ['subscription.feature.purchasing'],
  },
  {
    id: 'sale',
    href: '/pos',
    tourId: 'pos-checkout',
    labelKey: 'help.checklist.item.sale',
    hintKey: 'help.checklist.item.saleHint',
    anyOf: ['pos.access'],
  },
  {
    id: 'reports',
    href: '/app/reports',
    tourId: 'reports-overview',
    labelKey: 'help.checklist.item.reports',
    hintKey: 'help.checklist.item.reportsHint',
    anyOf: ['reports.view', 'reports.branch'],
    planFeatures: ['subscription.feature.reports', 'subscription.feature.reportsBasic'],
  },
  {
    id: 'employees',
    href: '/app/branches',
    tourId: 'add-employee',
    labelKey: 'help.checklist.item.employees',
    hintKey: 'help.checklist.item.employeesHint',
    optional: true,
    anyOf: ['employees.manage'],
    planFeatures: ['subscription.feature.employees'],
  },
];

export interface GettingStartedState {
  status: 'loading' | 'ready';
  items: GettingStartedItem[];
  doneCount: number;
  totalCount: number;
  allDone: boolean;
  dismissed: boolean;
  dismiss: () => void;
  reopen: () => void;
  /** Clear dismissal + skips + visit markers (completion still re-derived). */
  restart: () => void;
  skipItem: (id: ChecklistItemId) => void;
}

export function useGettingStarted(
  businessId: string | null,
  opts: { hasBusiness: boolean; hasBranch: boolean },
): GettingStartedState {
  const { session } = useSession();
  const { can } = useActivePermissions();
  const location = useLocation();
  const userId = session.status === 'authenticated' ? session.user?.id : null;

  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [items, setItems] = useState<GettingStartedItem[]>([]);
  const [prefs, setPrefs] = useState<ChecklistPrefs>(EMPTY_PREFS);
  const seq = useRef(0);

  const membership = businessId
    ? session.memberships.find((m) => m.businessId === businessId)
    : session.memberships[0];

  const actor = useMemo<InventoryActor>(() => {
    if (!membership) return DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, membership]);

  const planAllows = useCallback(
    (features?: readonly string[]) => {
      if (!features || features.length === 0) return true;
      if (getServiceMode() === 'demo') return demoPlanAllows(businessId, features);
      return apiPlanAllows(membership?.plan, features);
    },
    [businessId, membership?.plan],
  );

  // Mark the reports item visited when the user actually opens reports —
  // a real navigation event, never a tutorial watch.
  useEffect(() => {
    if (!businessId || !location.pathname.startsWith('/app/reports')) return;
    setPrefs((prev) => {
      if (prev.visitedReports) return prev;
      const next = { ...prev, visitedReports: true };
      savePrefs(userId ?? null, businessId, next);
      return next;
    });
  }, [location.pathname, businessId, userId]);

  useEffect(() => {
    if (!businessId) {
      setStatus('ready');
      setItems([]);
      return;
    }
    const current = ++seq.current;
    setPrefs(loadPrefs(userId ?? null, businessId));
    setStatus('loading');

    void (async () => {
      const catalog = getCatalogService();
      const inventory = createInventoryService(actor);
      const purchasing = createPurchasingService(actor);
      const sales = createSalesService(actor);
      const employees = createEmployeesService(actor);

      const [cat, inv, pur, sal, emp] = await Promise.allSettled([
        catalog.getSummary(businessId),
        inventory.getSummary(businessId),
        purchasing.getSummary(businessId),
        sales.listSales(businessId, { pageSize: 1 }),
        employees.list(businessId),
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

      const doneById: Partial<Record<ChecklistItemId, boolean>> = {
        business: opts.hasBusiness,
        branch: opts.hasBranch,
        product: cat.status === 'fulfilled' && cat.value.totalProducts > 0,
        import: false, // resolved below from prefs (explicit skip only)
        inventory: inv.status === 'fulfilled' && inv.value.totalItems > 0,
        supplier: pur.status === 'fulfilled' && pur.value.activeSuppliers > 0,
        purchase: orderCount > 0,
        sale: sal.status === 'fulfilled' && sal.value.total > 0,
        reports: false, // resolved below from prefs (visit marker)
        employees: emp.status === 'fulfilled' && emp.value.length > 0,
      };

      const next: GettingStartedItem[] = [];
      for (const spec of ITEM_SPECS) {
        if (spec.anyOf && !spec.anyOf.some((p) => can(p))) continue;
        if (!planAllows(spec.planFeatures)) {
          next.push({
            id: spec.id,
            status: 'unavailable',
            href: spec.href,
            tourId: spec.tourId,
            labelKey: spec.labelKey,
            hintKey: spec.hintKey,
            optional: spec.optional,
            noteKey: 'help.checklist.planLocked',
          });
          continue;
        }
        if (spec.id === 'import') {
          const skipped = prefs.skipped.includes('import');
          next.push({
            id: spec.id,
            status: skipped ? 'done' : 'pending',
            href: spec.href,
            tourId: spec.tourId,
            labelKey: spec.labelKey,
            hintKey: spec.hintKey,
            optional: true,
          });
          continue;
        }
        if (spec.id === 'reports') {
          next.push({
            id: spec.id,
            status: prefs.visitedReports ? 'done' : 'pending',
            href: spec.href,
            tourId: spec.tourId,
            labelKey: spec.labelKey,
            hintKey: spec.hintKey,
          });
          continue;
        }
        next.push({
          id: spec.id,
          status:
            doneById[spec.id] || (spec.optional === true && prefs.skipped.includes(spec.id))
              ? 'done'
              : 'pending',
          href: spec.href,
          tourId: spec.tourId,
          labelKey: spec.labelKey,
          hintKey: spec.hintKey,
          optional: spec.optional,
        });
      }

      setItems(next);
      setStatus('ready');
    })().catch(() => {
      if (seq.current === current) {
        setItems([]);
        setStatus('ready');
      }
    });
    // prefs is intentionally NOT a dependency: completion re-derives on
    // navigation/business change; skip/dismiss update prefs separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, actor, can, planAllows, opts.hasBusiness, opts.hasBranch, location.pathname]);

  const updatePrefs = useCallback(
    (fn: (prev: ChecklistPrefs) => ChecklistPrefs) => {
      setPrefs((prev) => {
        const next = fn(prev);
        if (businessId) savePrefs(userId ?? null, businessId, next);
        return next;
      });
    },
    [businessId, userId],
  );

  const dismiss = useCallback(() => {
    updatePrefs((p) => ({ ...p, dismissed: true }));
  }, [updatePrefs]);

  const reopen = useCallback(() => {
    updatePrefs((p) => ({ ...p, dismissed: false }));
  }, [updatePrefs]);

  const restart = useCallback(() => {
    updatePrefs(() => ({ ...EMPTY_PREFS }));
  }, [updatePrefs]);

  const skipItem = useCallback(
    (id: ChecklistItemId) => {
      updatePrefs((p) => (p.skipped.includes(id) ? p : { ...p, skipped: [...p.skipped, id] }));
    },
    [updatePrefs],
  );

  const doneCount = items.filter((i) => i.status === 'done').length;

  return {
    status,
    items,
    doneCount,
    totalCount: items.length,
    allDone: items.length > 0 && doneCount === items.length,
    dismissed: prefs.dismissed,
    dismiss,
    reopen,
    restart,
    skipItem,
  };
}

import type { InventoryService } from '../../inventory/api/inventory.service';
import { availableOf, stockStatusOf } from '../../inventory/api/inventory.types';
import type { SalesService } from '../../pos/api/sales.service';
import type { PurchasingService } from '../../purchasing/api/purchasing.service';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';
import type { NotificationsService } from './notifications.types';
import type { AppNotification, NotificationKind } from './notifications.types';

export class DemoNotificationsError extends Error {
  constructor(
    message: string,
    readonly code: 'FORBIDDEN',
  ) {
    super(message);
    this.name = 'DemoNotificationsError';
  }
}

export type NotificationsActor = InventoryActor;

/** Any operational read permission unlocks the feed; each kind is gated below. */
const ANY_PERMS = [
  'inventory.manage',
  'inventory.records',
  'inventory.physical',
  'sales.view',
  'purchasing.manage',
  'purchasing.records',
  'purchasing.prepare',
  'reports.view',
  'reports.branch',
];

const INVENTORY_PERMS = ['inventory.manage', 'inventory.records', 'inventory.physical'];
const SALES_PERMS = ['sales.view'];
const PURCHASING_PERMS = ['purchasing.manage', 'purchasing.records', 'purchasing.prepare'];

interface Deps {
  inventory: InventoryService;
  sales: SalesService;
  purchasing: PurchasingService;
}

const MAX_PAGES = 20;

async function fetchAll<T>(
  fetchPage: (page: number) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetchPage(page);
    out.push(...res.items);
    if (out.length >= res.total || res.items.length === 0) break;
  }
  return out;
}

/**
 * Read-only notification feed. Aggregates REAL conditions from the existing
 * services — no fabricated alerts. Each kind is emitted only when the actor
 * holds the permission that owns the underlying module.
 */
export class DemoNotificationsService implements NotificationsService {
  constructor(
    private readonly deps: Deps,
    private readonly actor: NotificationsActor | null,
  ) {}

  private hasAny(perms: readonly string[]): boolean {
    return !!this.actor && perms.some((p) => this.actor!.permissions.includes(p));
  }

  async list(businessId: string): Promise<AppNotification[]> {
    if (!this.hasAny(ANY_PERMS)) {
      throw new DemoNotificationsError('Authentication required', 'FORBIDDEN');
    }

    const out: AppNotification[] = [];
    const canInventory = this.hasAny(INVENTORY_PERMS);
    const canSales = this.hasAny(SALES_PERMS);
    const canPurchasing = this.hasAny(PURCHASING_PERMS);

    const jobs: Promise<void>[] = [];

    if (canInventory) {
      jobs.push(
        (async () => {
          const balances = await fetchAll((page) =>
            this.deps.inventory.listBalances(businessId, { page, pageSize: 50 }),
          );
          for (const b of balances) {
            const status = stockStatusOf(b);
            if (status === 'low_stock') {
              out.push({
                id: `low-${b.id}`,
                kind: 'low_stock' satisfies NotificationKind,
                severity: 'warning',
                titleKey: 'notifications.kind.low_stock.title',
                params: { name: b.productName, qty: availableOf(b) },
                detailKey: 'notifications.kind.low_stock.detail',
                href: '/app/inventory/adjustments',
                at: b.updatedAt,
              });
            } else if (status === 'out_of_stock' || status === 'quarantined') {
              out.push({
                id: `oos-${b.id}`,
                kind: 'out_of_stock',
                severity: 'danger',
                titleKey: 'notifications.kind.out_of_stock.title',
                params: { name: b.productName },
                href: '/app/inventory/adjustments',
                at: b.updatedAt,
              });
            }
          }

          const [stocktakes, transfers, receiving] = await Promise.all([
            this.deps.inventory.listStocktakes(businessId),
            this.deps.inventory.listTransfers(businessId),
            this.deps.inventory.listReceiving(businessId),
          ]);
          for (const s of stocktakes.filter(
            (x) => !['completed', 'cancelled'].includes(x.status),
          )) {
            out.push({
              id: `st-${s.id}`,
              kind: 'stocktake_pending',
              severity: 'info',
              titleKey: 'notifications.kind.stocktake_pending.title',
              params: { id: s.id.slice(0, 8) },
              detailKey: 'notifications.kind.stocktake_pending.detail',
              detailParams: { status: s.status },
              href: '/app/inventory/adjustments?tab=count',
              at: s.createdAt,
            });
          }
          for (const t of transfers.filter((x) => !['received', 'cancelled'].includes(x.status))) {
            out.push({
              id: `tr-${t.id}`,
              kind: 'transfer_pending',
              severity: 'info',
              titleKey: 'notifications.kind.transfer_pending.title',
              params: { id: t.id.slice(0, 8) },
              detailKey: 'notifications.kind.transfer_pending.detail',
              detailParams: { status: t.status },
              href: '/app/inventory/stock-flow?tab=transfer',
              at: t.createdAt,
            });
          }
          for (const r of receiving.filter((x) => x.status === 'pending')) {
            out.push({
              id: `rcv-${r.id}`,
              kind: 'receiving_pending',
              severity: 'warning',
              titleKey: 'notifications.kind.receiving_pending.title',
              params: { ref: r.reference ?? r.id.slice(0, 8) },
              href: '/app/inventory/stock-flow?tab=receive',
              at: r.createdAt,
            });
          }
        })(),
      );
    }

    if (canSales) {
      jobs.push(
        (async () => {
          const exceptions = await this.deps.sales.listExceptions(businessId);
          for (const e of exceptions.filter((x) => x.status === 'open')) {
            out.push({
              id: `exc-${e.id}`,
              kind: 'reconciliation_exception',
              severity: 'danger',
              titleKey: 'notifications.kind.reconciliation_exception.title',
              params: { summary: e.summary },
              detailKey: 'notifications.kind.reconciliation_exception.detail',
              href: '/app/sales',
              at: e.createdAt,
            });
          }
        })(),
      );
    }

    if (canPurchasing) {
      jobs.push(
        (async () => {
          const orders = await fetchAll((page) =>
            this.deps.purchasing.listOrders(businessId, { page, pageSize: 50 }),
          );
          const now = Date.now();
          for (const o of orders) {
            if (o.status === 'pending_approval') {
              out.push({
                id: `po-pend-${o.id}`,
                kind: 'po_pending_approval',
                severity: 'warning',
                titleKey: 'notifications.kind.po_pending_approval.title',
                params: { po: o.poNumber },
                detailKey: 'notifications.kind.po_pending_approval.detail',
                href: `/app/purchasing/orders/${o.id}`,
                at: o.updatedAt,
              });
            }
            if (
              o.expectedDeliveryDate &&
              new Date(o.expectedDeliveryDate).getTime() < now &&
              !['received', 'cancelled'].includes(o.status)
            ) {
              out.push({
                id: `po-over-${o.id}`,
                kind: 'po_overdue',
                severity: 'warning',
                titleKey: 'notifications.kind.po_overdue.title',
                params: { po: o.poNumber, date: o.expectedDeliveryDate.slice(0, 10) },
                href: `/app/purchasing/orders/${o.id}`,
                at: o.expectedDeliveryDate,
              });
            }
          }
        })(),
      );
    }

    await Promise.all(jobs);
    out.sort((a, b) => b.at.localeCompare(a.at));
    return out.slice(0, 100);
  }
}

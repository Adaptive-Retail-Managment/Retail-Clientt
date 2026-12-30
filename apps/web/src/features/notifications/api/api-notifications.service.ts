import type { InventoryService } from '../../inventory/api/inventory.service';
import type { SalesService } from '../../pos/api/sales.service';
import type { PurchasingService } from '../../purchasing/api/purchasing.service';
import type { NotificationsService } from './notifications.types';
import type { AppNotification } from './notifications.types';

/**
 * Real Platform notifications service — maps the NotificationsService port onto
 * the backend. Since notifications are aggregated from other services, this
 * implementation makes direct calls to the backend notification feed endpoint
 * rather than aggregating locally.
 */
export class ApiNotificationsService implements NotificationsService {
  constructor(
    private readonly deps: {
      inventory: InventoryService;
      sales: SalesService;
      purchasing: PurchasingService;
    },
  ) {}

  async list(businessId: string): Promise<AppNotification[]> {
    // TODO: Implement backend endpoint for notifications feed
    // For now, aggregate from the other services (same pattern as demo)
    // until a dedicated backend endpoint exists
    const out: AppNotification[] = [];

    try {
      // Aggregate from inventory (low stock, out of stock, pending operations)
      const balances = await this.deps.inventory.listBalances(businessId, {
        page: 1,
        pageSize: 100,
      });
      for (const b of balances.items) {
        const available = b.onHand - b.reserved;
        const reorderLevel = b.reorderLevel ?? 0;
        if (available <= 0) {
          out.push({
            id: `oos-${b.id}`,
            kind: 'out_of_stock',
            severity: 'danger',
            titleKey: 'notifications.kind.out_of_stock.title',
            params: { name: b.productName },
            href: '/app/inventory/adjustments',
            at: b.updatedAt,
          });
        } else if (available <= reorderLevel) {
          out.push({
            id: `low-${b.id}`,
            kind: 'low_stock',
            severity: 'warning',
            titleKey: 'notifications.kind.low_stock.title',
            params: { name: b.productName, qty: available },
            detailKey: 'notifications.kind.low_stock.detail',
            href: '/app/inventory/adjustments',
            at: b.updatedAt,
          });
        }
      }

      // Aggregate from sales (reconciliation exceptions)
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

      // Aggregate from purchasing (pending approvals, overdue)
      const orders = await this.deps.purchasing.listOrders(businessId, { page: 1, pageSize: 100 });
      const now = Date.now();
      for (const o of orders.items) {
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

      // Sort by timestamp descending
      out.sort((a, b) => b.at.localeCompare(a.at));
      return out.slice(0, 100);
    } catch (error) {
      // If any service call fails, return empty array rather than crashing
      console.error('Failed to aggregate notifications:', error);
      return [];
    }
  }
}

import { describe, expect, it } from 'vitest';
import {
  DemoNotificationsService,
  DemoNotificationsError,
  type NotificationsActor,
} from './demo-notifications.service';
import type {
  StockBalance,
  Stocktake,
  StockTransfer,
  ReceivingRecord,
} from '../../inventory/api/inventory.types';
import type { ReconciliationException } from '../../pos/api/sales.types';
import type { PurchaseOrder } from '../../purchasing/api/purchasing.types';
import { ROLE_PERMISSIONS } from '../../../app/contexts/session';

const BIZ = 'biz-1';

const owner: NotificationsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const cashier: NotificationsActor = {
  userId: 'u2',
  displayName: 'Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [],
};
const salesOnly: NotificationsActor = {
  userId: 'u3',
  displayName: 'Sales viewer',
  permissions: ['sales.view'],
  branchIds: [],
};

const bal = (partial: Partial<StockBalance>): StockBalance =>
  ({
    id: 'b1',
    businessId: BIZ,
    branchId: 'br-1',
    productId: 'p1',
    productName: 'Rice 5kg',
    productSku: 'RICE5',
    onHand: 2,
    reserved: 0,
    quarantined: 0,
    reorderLevel: 5,
    updatedAt: '2025-01-10T10:00:00.000Z',
    ...partial,
  }) as StockBalance;

const BALANCES: StockBalance[] = [
  bal({ id: 'b-low' }),
  bal({ id: 'b-oos', productName: 'Sugar', onHand: 0 }),
  bal({ id: 'b-ok', productName: 'Oil', onHand: 50, reorderLevel: 5 }),
];

const STOCKTAKES: Stocktake[] = [
  { id: 'st-1', status: 'in_progress', createdAt: '2025-01-11T00:00:00.000Z' } as Stocktake,
  { id: 'st-2', status: 'completed', createdAt: '2025-01-11T00:00:00.000Z' } as Stocktake,
];

const TRANSFERS: StockTransfer[] = [
  { id: 'tr-1', status: 'in_transit', createdAt: '2025-01-12T00:00:00.000Z' } as StockTransfer,
  { id: 'tr-2', status: 'received', createdAt: '2025-01-12T00:00:00.000Z' } as StockTransfer,
];

const RECEIVING: ReceivingRecord[] = [
  {
    id: 'rc-1',
    reference: 'DLV-9',
    status: 'pending',
    createdAt: '2025-01-13T00:00:00.000Z',
  } as ReceivingRecord,
  { id: 'rc-2', status: 'inspected', createdAt: '2025-01-13T00:00:00.000Z' } as ReceivingRecord,
];

const EXCEPTIONS: ReconciliationException[] = [
  {
    id: 'e1',
    status: 'open',
    summary: '2× Rice 5kg',
    createdAt: '2025-01-14T00:00:00.000Z',
  } as ReconciliationException,
  {
    id: 'e2',
    status: 'resolved',
    summary: 'resolved one',
    createdAt: '2025-01-14T00:00:00.000Z',
  } as ReconciliationException,
];

const ORDERS: PurchaseOrder[] = [
  {
    id: 'po-1',
    poNumber: 'PO-0001',
    status: 'pending_approval',
    expectedDeliveryDate: '2020-01-01T00:00:00.000Z',
    updatedAt: '2025-01-15T00:00:00.000Z',
  } as PurchaseOrder,
  {
    id: 'po-2',
    poNumber: 'PO-0002',
    status: 'received',
    expectedDeliveryDate: '2020-01-01T00:00:00.000Z',
    updatedAt: '2025-01-15T00:00:00.000Z',
  } as PurchaseOrder,
];

function makeDeps() {
  return {
    inventory: {
      listBalances: async () => ({ items: BALANCES, total: BALANCES.length }),
      listStocktakes: async () => STOCKTAKES,
      listTransfers: async () => TRANSFERS,
      listReceiving: async () => RECEIVING,
    },
    sales: { listExceptions: async () => EXCEPTIONS },
    purchasing: {
      listOrders: async () => ({ items: ORDERS, total: ORDERS.length }),
    },
  };
}

function svc(actor: NotificationsActor | null) {
  return new DemoNotificationsService(makeDeps() as never, actor);
}

describe('DemoNotificationsService', () => {
  it('denies actors with no operational permission', async () => {
    await expect(svc(cashier).list(BIZ)).rejects.toBeInstanceOf(DemoNotificationsError);
    await expect(svc(null).list(BIZ)).rejects.toBeInstanceOf(DemoNotificationsError);
  });

  it('emits low/out-of-stock and pending ops for inventory-permission actors', async () => {
    const list = await svc(owner).list(BIZ);
    const kinds = list.map((n) => n.kind);
    expect(kinds).toContain('low_stock');
    expect(kinds).toContain('out_of_stock');
    expect(kinds).toContain('stocktake_pending');
    expect(kinds).toContain('transfer_pending');
    expect(kinds).toContain('receiving_pending');
    // Completed/cancelled/received states produce nothing.
    expect(list.filter((n) => n.id.startsWith('st-st-2'))).toHaveLength(0);
    expect(list.filter((n) => n.id.startsWith('tr-tr-2'))).toHaveLength(0);
    expect(list.filter((n) => n.id.startsWith('rcv-rc-2'))).toHaveLength(0);
    // Healthy balance produces no alert.
    expect(list.some((n) => n.params?.name === 'Oil')).toBe(false);
  });

  it('gates sales exceptions behind sales.view', async () => {
    const ownerList = await svc(owner).list(BIZ);
    expect(ownerList.some((n) => n.kind === 'reconciliation_exception')).toBe(true);
    const salesList = await svc(salesOnly).list(BIZ);
    expect(salesList.every((n) => n.kind === 'reconciliation_exception')).toBe(true);
    expect(salesList).toHaveLength(1); // only the open exception
  });

  it('gates purchase-order alerts behind purchasing permissions', async () => {
    const list = await svc(owner).list(BIZ);
    const poKinds = list.filter((n) => n.kind.startsWith('po_')).map((n) => n.kind);
    expect(poKinds).toContain('po_pending_approval');
    expect(poKinds).toContain('po_overdue');
    // Received order with past due date is not overdue.
    expect(list.filter((n) => n.id.includes('po-2'))).toHaveLength(0);
    // Sales-only actor sees no purchasing kinds.
    const salesList = await svc(salesOnly).list(BIZ);
    expect(salesList.some((n) => n.kind.startsWith('po_'))).toBe(false);
  });

  it('sorts newest first and caps the feed', async () => {
    const list = await svc(owner).list(BIZ);
    const ats = list.map((n) => n.at);
    expect([...ats].sort().reverse()).toEqual(ats);
    expect(list.length).toBeLessThanOrEqual(100);
  });

  it('uses stable ids so read state survives refreshes', async () => {
    const a = await svc(owner).list(BIZ);
    const b = await svc(owner).list(BIZ);
    expect(a.map((n) => n.id)).toEqual(b.map((n) => n.id));
  });
});

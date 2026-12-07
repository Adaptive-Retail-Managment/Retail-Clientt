import { describe, expect, it } from 'vitest';
import { DemoReportsService, DemoReportsError, type ReportsActor } from './demo-reports.service';
import type { Sale, SalesReturn, ReconciliationException } from '../../pos/api/sales.types';
import type {
  StockBalance,
  StockMovement,
  Stocktake,
  StockTransfer,
  ReceivingRecord,
} from '../../inventory/api/inventory.types';
import type { Product, ProductCategory } from '../../catalog/api/catalog.types';
import type { PurchaseOrder } from '../../purchasing/api/purchasing.types';
import type { ReportsService } from './reports.types';
import { ROLE_PERMISSIONS } from '../../../app/contexts/session';

// -- Fixtures -----------------------------------------------------------------

const BIZ = 'biz-1';
const BR_A = 'br-a';
const BR_B = 'br-b';

const owner: ReportsActor = {
  userId: 'u-owner',
  displayName: 'Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const admin: ReportsActor = {
  userId: 'u-admin',
  displayName: 'Admin',
  permissions: ROLE_PERMISSIONS.business_admin,
  branchIds: [],
};
const manager: ReportsActor = {
  userId: 'u-mgr',
  displayName: 'Manager',
  permissions: ROLE_PERMISSIONS.manager,
  branchIds: [BR_A],
};
const cashier: ReportsActor = {
  userId: 'u-cash',
  displayName: 'Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [],
};

function sale(partial: Partial<Sale>): Sale {
  return {
    id: 's1',
    receiptNo: 'RCP-1',
    businessId: BIZ,
    branchId: BR_A,
    cashierId: 'c1',
    cashierName: 'Cashier One',
    items: [
      {
        productId: 'p1',
        productName: 'Rice 5kg',
        productSku: 'RICE5',
        qty: 2,
        unitPrice: 100,
        lineTotal: 200,
      },
    ],
    itemCount: 1,
    subtotal: 200,
    discount: 10,
    tax: 28.5,
    total: 218.5,
    payment: { method: 'cash', status: 'completed' },
    status: 'completed',
    syncStatus: 'synced',
    createdAt: '2025-01-10T10:00:00.000Z',
    ...partial,
  } as Sale;
}

const SALES: Sale[] = [
  sale({
    id: 's1',
    total: 218.5,
    subtotal: 200,
    discount: 10,
    tax: 28.5,
    createdAt: '2025-01-10T10:00:00.000Z',
  }),
  sale({
    id: 's2',
    receiptNo: 'RCP-2',
    branchId: BR_B,
    cashierId: 'c2',
    cashierName: 'Cashier Two',
    subtotal: 100,
    discount: 0,
    tax: 15,
    total: 115,
    items: [
      {
        productId: 'p2',
        productName: 'Oil 1L',
        productSku: 'OIL1',
        qty: 1,
        unitPrice: 100,
        lineTotal: 100,
      },
    ],
    createdAt: '2025-01-11T10:00:00.000Z',
  }),
  // Excluded from revenue:
  sale({ id: 's3', syncStatus: 'pending_sync', total: 50, createdAt: '2025-01-12T10:00:00.000Z' }),
  sale({ id: 's4', syncStatus: 'rejected', total: 60, createdAt: '2025-01-12T11:00:00.000Z' }),
  sale({ id: 's5', status: 'voided', total: 70, createdAt: '2025-01-12T12:00:00.000Z' }),
  // Out of range:
  sale({ id: 's6', total: 999, createdAt: '2024-12-01T10:00:00.000Z' }),
];

const RETURNS: SalesReturn[] = [
  {
    id: 'r1',
    businessId: BIZ,
    branchId: BR_A,
    saleId: 's1',
    receiptNo: 'RCP-1',
    status: 'approved',
    lines: [
      {
        productId: 'p1',
        productName: 'Rice 5kg',
        productSku: 'RICE5',
        qty: 1,
        reason: 'damaged',
        resellable: false,
      },
    ],
    refundMethod: 'cash',
    refundAmount: 100,
    createdBy: 'u1',
    createdByName: 'Mgr',
    createdAt: '2025-01-13T09:00:00.000Z',
  } as SalesReturn,
  {
    id: 'r2',
    businessId: BIZ,
    branchId: BR_A,
    saleId: 's1',
    receiptNo: 'RCP-1',
    status: 'rejected',
    lines: [],
    refundMethod: 'cash',
    refundAmount: 500,
    createdBy: 'u1',
    createdByName: 'Mgr',
    createdAt: '2025-01-13T09:00:00.000Z',
  } as SalesReturn,
];

const EXCEPTIONS: ReconciliationException[] = [
  {
    id: 'e1',
    businessId: BIZ,
    branchId: BR_A,
    clientTransactionId: 'x',
    cashierName: 'C',
    summary: 's',
    productName: 'p',
    requestedQty: 1,
    availableQty: 0,
    reason: 'r',
    attempts: 1,
    status: 'open',
    createdAt: '2025-01-14T00:00:00.000Z',
  } as ReconciliationException,
];

const BALANCES: StockBalance[] = [
  {
    id: 'b1',
    businessId: BIZ,
    branchId: BR_A,
    productId: 'p1',
    productName: 'Rice 5kg',
    productSku: 'RICE5',
    categoryId: 'cat1',
    industry: 'grocery',
    onHand: 10,
    reserved: 2,
    quarantined: 3,
    reorderLevel: 5,
    updatedAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'b2',
    businessId: BIZ,
    branchId: BR_B,
    productId: 'p2',
    productName: 'Oil 1L',
    productSku: 'OIL1',
    categoryId: 'cat1',
    industry: 'grocery',
    onHand: 0,
    reserved: 0,
    quarantined: 0,
    reorderLevel: 5,
    updatedAt: '2025-01-01T00:00:00Z',
  },
  {
    id: 'b3',
    businessId: BIZ,
    branchId: BR_A,
    productId: 'p3',
    productName: 'Sugar',
    productSku: 'SUG1',
    industry: 'grocery',
    onHand: 4,
    reserved: 0,
    quarantined: 0,
    reorderLevel: 5,
    updatedAt: '2025-01-01T00:00:00Z',
  },
];

const MOVEMENTS: StockMovement[] = [
  {
    id: 'm1',
    businessId: BIZ,
    branchId: BR_A,
    productId: 'p1',
    type: 'sale',
    qtyDelta: -2,
    onHandBefore: 12,
    onHandAfter: 10,
    performedBy: 'u',
    productName: 'Rice',
    productSku: 'RICE5',
    createdAt: '2025-01-10T10:00:00Z',
  } as StockMovement,
  {
    id: 'm2',
    businessId: BIZ,
    branchId: BR_B,
    productId: 'p2',
    type: 'receiving',
    qtyDelta: 20,
    onHandBefore: 0,
    onHandAfter: 20,
    performedBy: 'u',
    productName: 'Oil',
    productSku: 'OIL1',
    createdAt: '2025-01-11T10:00:00Z',
  } as StockMovement,
];

const PRODUCTS: Product[] = [
  {
    id: 'p1',
    businessId: BIZ,
    name: 'Rice 5kg',
    sku: 'RICE5',
    categoryId: 'cat1',
    industry: 'grocery',
    productType: 'standard',
    status: 'active',
    costPrice: 80,
    sellingPrice: 100,
    currency: 'ETB',
    unit: 'bag',
    images: [],
    variants: [],
    stockByBranch: [],
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'p2',
    businessId: BIZ,
    name: 'Oil 1L',
    sku: 'OIL1',
    categoryId: 'cat1',
    industry: 'grocery',
    productType: 'standard',
    status: 'active',
    costPrice: 90,
    sellingPrice: 100,
    currency: 'ETB',
    unit: 'bottle',
    images: [],
    variants: [],
    stockByBranch: [],
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'p3',
    businessId: BIZ,
    name: 'Sugar',
    sku: 'SUG1',
    categoryId: 'cat2',
    industry: 'grocery',
    productType: 'standard',
    status: 'active',
    costPrice: 50,
    sellingPrice: 60,
    currency: 'ETB',
    unit: 'kg',
    images: [],
    variants: [],
    stockByBranch: [],
    createdAt: '',
    updatedAt: '',
  },
] as Product[];

const CATEGORIES: ProductCategory[] = [
  { id: 'cat1', businessId: BIZ, name: 'Staples', slug: 'staples', sortOrder: 1, status: 'active' },
  {
    id: 'cat2',
    businessId: BIZ,
    name: 'Sweeteners',
    slug: 'sweet',
    sortOrder: 2,
    status: 'active',
  },
];

function order(partial: Partial<PurchaseOrder>): PurchaseOrder {
  return {
    id: 'o1',
    poNumber: 'PO-1',
    businessId: BIZ,
    branchId: BR_A,
    supplierId: 'sup1',
    supplierName: 'Supplier One',
    status: 'ordered',
    subtotal: 1000,
    discount: 0,
    tax: 0,
    total: 1000,
    lines: [
      {
        id: 'l1',
        productId: 'p1',
        productName: 'Rice',
        productSku: 'RICE5',
        unitCost: 80,
        orderedQty: 10,
        acceptedQty: 4,
        rejectedQty: 0,
        outstandingQty: 6,
      },
    ],
    createdBy: 'u',
    createdByName: 'Owner',
    createdAt: '2025-01-05T00:00:00Z',
    updatedAt: '2025-01-06T00:00:00Z',
    ...partial,
  } as PurchaseOrder;
}

const ORDERS: PurchaseOrder[] = [
  order({}),
  order({
    id: 'o2',
    poNumber: 'PO-2',
    status: 'received',
    total: 500,
    branchId: BR_B,
    supplierId: 'sup2',
    supplierName: 'Supplier Two',
    createdAt: '2025-01-07T00:00:00Z',
  }),
  order({
    id: 'o3',
    poNumber: 'PO-3',
    status: 'cancelled',
    total: 9999,
    createdAt: '2025-01-08T00:00:00Z',
  }),
  order({
    id: 'o4',
    poNumber: 'PO-4',
    status: 'draft',
    total: 100,
    createdAt: '2025-01-09T00:00:00Z',
  }),
];

// -- Stub services ---------------------------------------------------------------

function page<T>(items: T[]) {
  return { items, total: items.length, page: 1, pageSize: 50 };
}

function makeDeps(overrides: Record<string, unknown> = {}) {
  const salesCalls: unknown[] = [];
  const deps = {
    catalog: {
      listProducts: async (_b: string, q?: { status?: string }) =>
        page(q?.status === 'active' ? PRODUCTS.filter((p) => p.status === 'active') : PRODUCTS),
      listCategories: async () => CATEGORIES,
      getSummary: async () => ({}),
    },
    inventory: {
      listBalances: async (_b: string, q?: { branchId?: string; status?: string }) =>
        page(
          BALANCES.filter(
            (b) =>
              (!q?.branchId || b.branchId === q.branchId) &&
              (q?.status !== 'low_stock' || b.onHand - b.reserved <= (b.reorderLevel ?? 5)),
          ),
        ),
      listMovements: async (
        _b: string,
        q?: { branchId?: string; type?: string; from?: string; to?: string },
      ) =>
        page(
          MOVEMENTS.filter(
            (m) =>
              (!q?.branchId || m.branchId === q.branchId) &&
              (!q?.type || q.type === 'all' || m.type === q.type) &&
              (!q?.from || m.createdAt >= q.from) &&
              (!q?.to || m.createdAt <= q.to),
          ),
        ),
      listStocktakes: async () => [] as Stocktake[],
      listTransfers: async () => [] as StockTransfer[],
      listReceiving: async () => [] as ReceivingRecord[],
      getSummary: async () => ({}),
    },
    sales: {
      listSales: async (_b: string, q?: Record<string, unknown>) => {
        salesCalls.push(q);
        let items = SALES;
        if (q?.branchId) items = items.filter((s) => s.branchId === q.branchId);
        if (q?.from) items = items.filter((s) => s.createdAt >= String(q.from));
        if (q?.to) items = items.filter((s) => s.createdAt <= String(q.to));
        return page(items);
      },
      listReturns: async () => RETURNS,
      listExceptions: async () => EXCEPTIONS,
    },
    purchasing: {
      listOrders: async (
        _b: string,
        q?: { branchId?: string; supplierId?: string; status?: string; from?: string; to?: string },
      ) => {
        let items = ORDERS;
        if (q?.branchId) items = items.filter((o) => o.branchId === q.branchId);
        if (q?.supplierId) items = items.filter((o) => o.supplierId === q.supplierId);
        if (q?.status && q.status !== 'all') items = items.filter((o) => o.status === q.status);
        if (q?.from) items = items.filter((o) => o.createdAt >= q.from!);
        if (q?.to) items = items.filter((o) => o.createdAt <= q.to!);
        return page(items);
      },
      listEvents: async () => [],
      getSummary: async () => ({}),
      listSuppliers: async () => page([]),
    },
    ...overrides,
  };
  return { deps: deps as never, salesCalls };
}

function svc(actor: ReportsActor, deps?: ReturnType<typeof makeDeps>['deps']): ReportsService {
  const d = deps ?? makeDeps().deps;
  return new DemoReportsService(d as never, actor) as unknown as ReportsService;
}

const RANGE = { from: '2025-01-01T00:00:00.000Z', to: '2025-01-31T23:59:59.999Z' };

// -- Tests ------------------------------------------------------------------------

describe('DemoReportsService — sales aggregation', () => {
  it('computes gross, discounts, tax, net, refunds, transactions, average', async () => {
    const r = await svc(owner).getSalesReport(BIZ, RANGE);
    // Revenue sales: s1 (218.5) + s2 (115) = 333.5 total; s6 out of range.
    expect(r.saleTotals).toBeCloseTo(333.5, 2);
    expect(r.grossSales).toBeCloseTo(300, 2);
    expect(r.discounts).toBeCloseTo(10, 2);
    expect(r.tax).toBeCloseTo(43.5, 2);
    expect(r.transactions).toBe(2);
    expect(r.avgTransaction).toBeCloseTo(166.75, 2);
    // Approved return r1 = 100; rejected r2 excluded.
    expect(r.refunds).toBe(100);
    expect(r.refundCount).toBe(1);
    expect(r.netSales).toBeCloseTo(233.5, 2);
  });

  it('excludes pending_sync, rejected and voided sales from revenue', async () => {
    const r = await svc(owner).getSalesReport(BIZ, RANGE);
    expect(r.pendingSyncCount).toBe(1);
    expect(r.rejectedSyncCount).toBe(1);
    expect(r.voidedCount).toBe(1);
    // None of s3/s4/s5 totals (50+60+70) appear in saleTotals.
    expect(r.saleTotals).toBeCloseTo(333.5, 2);
  });

  it('groups by day, payment method, branch and cashier', async () => {
    const r = await svc(owner).getSalesReport(BIZ, RANGE);
    expect(r.byDay.map((d) => d.date)).toEqual(['2025-01-10', '2025-01-11', '2025-01-13']);
    const day10 = r.byDay.find((d) => d.date === '2025-01-10')!;
    expect(day10.transactions).toBe(1);
    expect(day10.net).toBeCloseTo(218.5, 2);
    // Return attributed to 2025-01-13 reduces net there.
    const day13 = r.byDay.find((d) => d.date === '2025-01-13')!;
    expect(day13.refunds).toBe(100);
    expect(day13.net).toBeCloseTo(-100, 2);
    expect(r.byPaymentMethod.every((m) => m.method === 'cash')).toBe(true);
    expect(r.byBranch).toHaveLength(2);
    expect(r.byCashier).toHaveLength(2);
  });

  it('filters by branchId', async () => {
    const r = await svc(owner).getSalesReport(BIZ, { ...RANGE, branchId: BR_B });
    expect(r.transactions).toBe(1);
    expect(r.saleTotals).toBeCloseTo(115, 2);
  });
});

describe('DemoReportsService — inventory', () => {
  it('computes stock positions; quarantined and reserved excluded from available', async () => {
    const r = await svc(owner).getInventoryReport(BIZ, RANGE);
    // b1: onHand10 reserved2 quarantined3 → avail 8; b2: 0; b3: 4 → avail 4.
    expect(r.trackedItems).toBe(3);
    expect(r.onHandUnits).toBe(14);
    expect(r.reservedUnits).toBe(2);
    expect(r.availableUnits).toBe(12);
    expect(r.quarantinedUnits).toBe(3);
    expect(r.lowStockItems).toBe(1); // b3: available 4 <= reorder 5
    expect(r.outOfStockItems).toBe(1); // b2
  });

  it('shows valuation only with reports.view', async () => {
    const ownerReport = await svc(owner).getInventoryReport(BIZ, {});
    expect(ownerReport.valuationBasis).toBe('cost');
    // b1: 10*80=800, b2: 0*90=0, b3: 4*50=200 → 1000
    expect(ownerReport.valuation).toBe(1000);

    const adminReport = await svc(admin).getInventoryReport(BIZ, {});
    expect(adminReport.valuation).toBe(1000); // admin has reports.view

    const mgrReport = await svc(manager).getInventoryReport(BIZ, {});
    expect(mgrReport.valuation).toBeNull();
    expect(mgrReport.valuationBasis).toBe('unavailable');
  });

  it('filters movements by type and date', async () => {
    const r = await svc(owner).getInventoryReport(BIZ, { ...RANGE, movementType: 'receiving' });
    expect(r.movements).toHaveLength(1);
    expect(r.movements[0]!.type).toBe('receiving');
    expect(r.movements[0]!.qtyDelta).toBe(20);
  });
});

describe('DemoReportsService — product performance', () => {
  it('ranks products by revenue and units; detects no-sales products', async () => {
    const r = await svc(owner).getProductReport(BIZ, RANGE);
    // p1 revenue = 200 (s1 line), p2 = 100 (s2 line).
    expect(r.topSellers[0]!.productId).toBe('p1');
    expect(r.topSellers[0]!.revenue).toBe(200);
    expect(r.topSellers[0]!.returnedUnits).toBe(1); // approved return r1
    expect(r.topSellers[0]!.unitsSold).toBe(2);
    expect(r.topSellers[0]!.categoryName).toBe('Staples');
    // p3 has no sales → noSales list.
    expect(r.noSales.map((p) => p.productId)).toContain('p3');
    const staples = r.byCategory.find((c) => c.categoryId === 'cat1')!;
    expect(staples.revenue).toBe(300);
    expect(staples.unitsSold).toBe(3);
  });

  it('honours productId filter', async () => {
    const r = await svc(owner).getProductReport(BIZ, { ...RANGE, productId: 'p2' });
    expect(r.topSellers).toHaveLength(1);
    expect(r.topSellers[0]!.productId).toBe('p2');
  });
});

describe('DemoReportsService — purchasing', () => {
  it('counts statuses, separates ordered vs accepted value, rolls up suppliers', async () => {
    const r = await svc(owner).getPurchasingReport(BIZ, RANGE);
    expect(r.orderCount).toBe(4);
    expect(r.draftCount).toBe(1);
    expect(r.cancelledCount).toBe(1);
    expect(r.receivedCount).toBe(1);
    // orderedValue excludes cancelled: 1000+500+100 = 1600
    expect(r.orderedValue).toBe(1600);
    // acceptedValue: o1+o2+o4 each 4×80=320 → 960 (cancelled o3 excluded)
    expect(r.acceptedValue).toBe(960);
    expect(r.receivedUnits).toBe(12);
    expect(r.outstandingUnits).toBe(18); // 6+6+6 over non-cancelled orders
    const sup1 = r.bySupplier.find((s) => s.supplierId === 'sup1')!;
    expect(sup1.orderCount).toBe(2); // o1 + o4 (o3 cancelled excluded)
    expect(sup1.value).toBe(1100); // o1 1000 + o4 100
  });

  it('filters by supplier and status', async () => {
    const r = await svc(owner).getPurchasingReport(BIZ, { ...RANGE, supplierId: 'sup2' });
    expect(r.orderCount).toBe(1);
    expect(r.bySupplier[0]!.name).toBe('Supplier Two');
    const s = await svc(owner).getPurchasingReport(BIZ, { ...RANGE, status: 'received' });
    expect(s.orderCount).toBe(1);
  });
});

describe('DemoReportsService — permissions & branch scope', () => {
  it('denies cashier on every report', async () => {
    const s = svc(cashier);
    await expect(s.getSalesReport(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
    await expect(s.getInventoryReport(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
    await expect(s.getProductReport(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
    await expect(s.getPurchasingReport(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
    await expect(s.getBranchComparison(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
    await expect(s.getActivityReport(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
  });

  it('denies unauthenticated (null actor)', async () => {
    const s = new DemoReportsService(makeDeps().deps as never, null);
    await expect(s.getSalesReport(BIZ, {})).rejects.toBeInstanceOf(DemoReportsError);
  });

  it('manager cannot query an unassigned branch', async () => {
    await expect(
      svc(manager).getSalesReport(BIZ, { ...RANGE, branchId: BR_B }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('manager sees only assigned branches in aggregates', async () => {
    const r = await svc(manager).getSalesReport(BIZ, RANGE);
    // Manager assigned BR_A only → s2 (BR_B) excluded.
    expect(r.transactions).toBe(1);
    expect(r.saleTotals).toBeCloseTo(218.5, 2);
  });

  it('manager is denied purchasing analytics but allowed branch comparison', async () => {
    await expect(svc(manager).getPurchasingReport(BIZ, RANGE)).rejects.toBeInstanceOf(
      DemoReportsError,
    );
    const cmp = await svc(manager).getBranchComparison(BIZ, RANGE);
    expect(cmp.scopedToAssignedBranches).toBe(true);
    expect(cmp.rows.every((r) => r.branchId === BR_A)).toBe(true);
    // Purchase value hidden without reports.view.
    expect(cmp.rows[0]!.purchaseValue).toBeNull();
  });

  it('owner sees all branches and purchase values', async () => {
    const cmp = await svc(owner).getBranchComparison(BIZ, RANGE);
    expect(cmp.scopedToAssignedBranches).toBe(false);
    expect(cmp.rows.map((r) => r.branchId).sort()).toEqual([BR_A, BR_B].sort());
    expect(cmp.rows.find((r) => r.branchId === BR_A)!.purchaseValue).not.toBeNull();
  });
});

describe('DemoReportsService — activity & integrity', () => {
  it('merges activity across modules and counts open exceptions', async () => {
    const r = await svc(owner).getActivityReport(BIZ, RANGE);
    expect(r.openExceptions).toBe(1);
    const kinds = new Set(r.entries.map((e) => e.kind));
    expect(kinds.has('sale')).toBe(true);
    expect(kinds.has('reconciliation')).toBe(true);
    // Sorted newest first.
    const times = r.entries.map((e) => e.at);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it('does not mutate source collections', async () => {
    const { deps } = makeDeps();
    const salesBefore = JSON.stringify(SALES);
    const ordersBefore = JSON.stringify(ORDERS);
    const balancesBefore = JSON.stringify(BALANCES);
    await svc(owner, deps).getSalesReport(BIZ, RANGE);
    await svc(owner, deps).getPurchasingReport(BIZ, RANGE);
    await svc(owner, deps).getInventoryReport(BIZ, RANGE);
    await svc(owner, deps).getActivityReport(BIZ, RANGE);
    expect(JSON.stringify(SALES)).toBe(salesBefore);
    expect(JSON.stringify(ORDERS)).toBe(ordersBefore);
    expect(JSON.stringify(BALANCES)).toBe(balancesBefore);
  });
});

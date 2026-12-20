import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from '../../app/contexts/session';
import { DEMO_STORES, DemoDatabase } from '../../lib/demo/idb';
import { IdbTransactionStore, OfflineQueue } from '../../lib/offline';
import { DemoCatalogService } from '../catalog/api/demo-catalog.service';
import type { ProductInput } from '../catalog/api/catalog.types';
import {
  DemoInventoryService,
  balanceId,
  type InventoryActor,
} from '../inventory/api/demo-inventory.service';
import type { StockBalance } from '../inventory/api/inventory.types';
import { DemoSalesService, type SalesActor } from '../pos/api/demo-sales.service';
import { DemoPurchasingService } from '../purchasing/api/demo-purchasing.service';
import type { PurchaseOrderInput } from '../purchasing/api/purchasing.types';
import { DemoReportsService } from '../reports/api/demo-reports.service';
import { DemoNotificationsService } from '../notifications/api/demo-notifications.service';

/**
 * Phase-3 workflow integrity: exercises the REAL demo services wired together
 * on one shared IndexedDB database — the same composition the app uses via
 * service-factories. Every assertion reads resulting data, not call counts.
 */

const GROCERY = 'biz-demo-grocery';
const FASHION = 'biz-demo-fashion';
const PHARMACY = 'biz-demo-pharmacy';
const MAIN = 'br-demo-grocery-main';
const BOLE = 'br-demo-grocery-bole';
const P_MAIN = 'br-demo-pharmacy-main';

const OWNER: InventoryActor = {
  userId: 'u-owner',
  displayName: 'Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const MANAGER: InventoryActor = {
  userId: 'u-mgr',
  displayName: 'Manager',
  permissions: ROLE_PERMISSIONS.manager,
  branchIds: [MAIN, BOLE, P_MAIN],
};
const CASHIER: InventoryActor = {
  userId: 'u-cash',
  displayName: 'Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [MAIN],
};
// Records-only actor: no inventory physical/manage grants — physical ops denied.
const VIEWER: InventoryActor = {
  userId: 'u-viewer',
  displayName: 'Records Viewer',
  permissions: ['sales.view'],
  branchIds: [],
};

const BRANCHES: Record<string, { branchId: string; branchName: string }[]> = {
  [GROCERY]: [
    { branchId: MAIN, branchName: 'Main Branch' },
    { branchId: BOLE, branchName: 'Bole Branch' },
  ],
  [FASHION]: [{ branchId: 'br-demo-fashion-main', branchName: 'Main' }],
  [PHARMACY]: [{ branchId: P_MAIN, branchName: 'Central' }],
};

let counter = 0;

interface Stack {
  db: DemoDatabase;
  catalog: DemoCatalogService;
  inventory: DemoInventoryService;
  sales: DemoSalesService;
  purchasing: DemoPurchasingService;
  reports: DemoReportsService;
  notifications: DemoNotificationsService;
  queueStore: IdbTransactionStore;
}

/** One isolated database with every domain service bound to `actor`. */
async function makeStack(actor: InventoryActor = OWNER): Promise<Stack> {
  const db = new DemoDatabase(undefined, `arp-wf-${++counter}`);
  const catalog = new DemoCatalogService(db, async (b) => BRANCHES[b] ?? []);
  await catalog.resetDemoData();
  const inventory = new DemoInventoryService(db, actor);
  const queueStore = new IdbTransactionStore(undefined, `arp-wf-q-${counter}`);
  const sales = new DemoSalesService(db, actor as SalesActor, new OfflineQueue(queueStore));
  const purchasing = new DemoPurchasingService(db, actor, { catalog, inventory });
  const reports = new DemoReportsService({ catalog, inventory, sales, purchasing }, actor);
  const notifications = new DemoNotificationsService({ inventory, sales, purchasing }, actor);
  // Seed triggers run through OWNER-scoped services — the test actor may
  // legitimately lack read perms (e.g. cashier) but seeding must succeed.
  const seedInv = new DemoInventoryService(db, OWNER);
  const seedSales = new DemoSalesService(db, OWNER as SalesActor, new OfflineQueue(queueStore));
  const seedPurch = new DemoPurchasingService(db, OWNER, { catalog, inventory: seedInv });
  await Promise.all([
    seedInv.listBalances(GROCERY),
    seedSales.listSales(GROCERY),
    seedPurch.listSuppliers(GROCERY),
  ]);
  return { db, catalog, inventory, sales, purchasing, reports, notifications, queueStore };
}

/** A second set of actor-bound services on the SAME database. */
function servicesFor(stack: Stack, actor: InventoryActor) {
  return {
    inventory: new DemoInventoryService(stack.db, actor),
    sales: new DemoSalesService(stack.db, actor as SalesActor, new OfflineQueue(stack.queueStore)),
    purchasing: new DemoPurchasingService(stack.db, actor, {
      catalog: stack.catalog,
      inventory: new DemoInventoryService(stack.db, actor),
    }),
  };
}

/** Reports require report permissions — build an owner-bound set on the same db. */
function ownerReports(stack: Stack) {
  const inv = new DemoInventoryService(stack.db, OWNER);
  const sales = new DemoSalesService(
    stack.db,
    OWNER as SalesActor,
    new OfflineQueue(stack.queueStore),
  );
  const purchasing = new DemoPurchasingService(stack.db, OWNER, {
    catalog: stack.catalog,
    inventory: inv,
  });
  return new DemoReportsService(
    { catalog: stack.catalog, inventory: inv, sales, purchasing },
    OWNER,
  );
}

async function balance(
  stack: Stack,
  branchId: string,
  productId: string,
  variantId?: string,
): Promise<StockBalance | null> {
  return (
    (await stack.db.get<StockBalance>(
      DEMO_STORES.stockBalances,
      balanceId(GROCERY, branchId, productId, variantId),
    )) ?? null
  );
}

async function movementsFor(stack: Stack, productId: string) {
  const all = await stack.db.getAll<{ id: string; productId: string; type: string }>(
    DEMO_STORES.stockMovements,
    GROCERY,
  );
  return all.filter((m) => m.productId === productId);
}

const productInput = (overrides: Partial<ProductInput> = {}): ProductInput => ({
  name: 'Workflow Product',
  sku: `WF-${Math.random().toString(36).slice(2, 8)}`,
  costPrice: 50,
  sellingPrice: 80,
  unit: 'piece',
  productType: 'standard',
  variants: [],
  ...overrides,
});

const orderInput = (overrides: Partial<PurchaseOrderInput> = {}): PurchaseOrderInput => ({
  branchId: MAIN,
  supplierId: 'sup-g-addy',
  lines: [{ productId: 'prod-g-rice-5', orderedQty: 10, unitCost: 300 }],
  ...overrides,
});

async function orderedPo(stack: Stack, qty = 10) {
  const po = await stack.purchasing.createOrder(
    GROCERY,
    orderInput({ lines: [{ productId: 'prod-g-rice-5', orderedQty: qty, unitCost: 300 }] }),
  );
  await stack.purchasing.submitOrder(GROCERY, po.id);
  await stack.purchasing.approveOrder(GROCERY, po.id);
  return stack.purchasing.placeOrder(GROCERY, po.id);
}

// ---------------------------------------------------------------------------

describe('Workflow B — catalog → inventory', () => {
  it('creates zero balances per branch, finds product in inventory, records no movement', async () => {
    const stack = await makeStack();
    const created = await stack.catalog.createProduct(GROCERY, productInput({ name: 'WF Item' }));

    // Visible in catalog.
    const page = await stack.catalog.listProducts(GROCERY, { q: 'WF Item' });
    expect(page.total).toBe(1);

    // Zero balances for BOTH grocery branches; findable via inventory query.
    const inv = await stack.inventory.listBalances(GROCERY, { q: 'WF Item', pageSize: 50 });
    const rows = inv.items.filter((b) => b.productId === created.id);
    expect(rows.map((r) => r.branchId).sort()).toEqual([BOLE, MAIN]);
    for (const r of rows) {
      expect(r.onHand).toBe(0);
      expect(r.reserved).toBe(0);
    }

    // Initialization is not a stock event.
    expect(await movementsFor(stack, created.id)).toHaveLength(0);
  });

  it('adds variant balances on update without overwriting existing stock', async () => {
    const stack = await makeStack();
    const created = await stack.catalog.createProduct(GROCERY, productInput());

    // Put real stock on the base balance, then edit the product.
    await stack.inventory.adjustStock(GROCERY, {
      branchId: MAIN,
      productId: created.id,
      qtyDelta: 7,
      reason: 'correction',
    });
    const before = await balance(stack, MAIN, created.id);
    expect(before?.onHand).toBe(7);

    const updated = await stack.catalog.updateProduct(GROCERY, created.id, {
      ...productInput({ name: 'Workflow Product v2' }),
      variants: [{ sku: `${created.sku}-S`, name: 'Small' }],
    });
    const variant = updated.variants[0]!;

    // Existing balance untouched; variant got its own zero balances.
    const after = await balance(stack, MAIN, created.id);
    expect(after?.onHand).toBe(7);
    const vb = await balance(stack, MAIN, created.id, variant.id);
    expect(vb?.onHand).toBe(0);
    const vbBole = await stack.db.get<StockBalance>(
      DEMO_STORES.stockBalances,
      balanceId(GROCERY, BOLE, created.id, variant.id),
    );
    expect(vbBole?.onHand).toBe(0);
  });

  it('a zero-stock product cannot be sold', async () => {
    const stack = await makeStack(CASHIER);
    const created = await stack.catalog.createProduct(GROCERY, productInput());
    await expect(
      stack.sales.checkout(GROCERY, {
        branchId: MAIN,
        lines: [{ productId: created.id, qty: 1 }],
        payment: { method: 'cash', amountTendered: 100 },
      }),
    ).rejects.toThrow();
    // No partial records.
    expect(await movementsFor(stack, created.id)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------

describe('Workflow C — purchasing → inventory', () => {
  it('full lifecycle: order → approve → place → deliver → inspect updates stock once', async () => {
    const stack = await makeStack();
    const before = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;

    const po = await orderedPo(stack, 10);
    expect(po.status).toBe('ordered');

    const delivery = await stack.purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 6 }],
    });
    expect(delivery.status).toBe('pending');
    expect(delivery.purchaseOrderId).toBe(po.id);
    // Pending delivery moves nothing.
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before);

    const done = await stack.purchasing.inspectDelivery(GROCERY, po.id, delivery.id, {
      lines: [{ productId: 'prod-g-rice-5', acceptedQty: 5, rejectedQty: 1 }],
    });
    expect(done.status).toBe('completed');

    // Only accepted qty reached stock.
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before + 5);

    const refreshed = await stack.purchasing.getOrder(GROCERY, po.id);
    expect(refreshed!.lines[0]!.acceptedQty).toBe(5);
    expect(refreshed!.lines[0]!.rejectedQty).toBe(1);
    // outstanding = ordered − accepted − rejected − in-transit = 10 − 5 − 1 − 0.
    expect(refreshed!.lines[0]!.outstandingQty).toBe(4);
    expect(refreshed!.status).toBe('partially_received');
  });

  it('enforces PO permissions: manager cannot approve or place', async () => {
    const stack = await makeStack();
    const mgr = servicesFor(stack, MANAGER).purchasing;
    const po = await mgr.createOrder(GROCERY, orderInput()); // prepare allowed
    await mgr.submitOrder(GROCERY, po.id);
    await expect(mgr.approveOrder(GROCERY, po.id)).rejects.toThrow();
    await expect(mgr.placeOrder(GROCERY, po.id)).rejects.toThrow();
  });

  it('records-only actor cannot inspect a delivery (physical op)', async () => {
    const stack = await makeStack();
    const po = await orderedPo(stack, 5);
    const delivery = await stack.purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 5 }],
    });
    const adminPurch = servicesFor(stack, VIEWER).purchasing;
    await expect(
      adminPurch.inspectDelivery(GROCERY, po.id, delivery.id, {
        lines: [{ productId: 'prod-g-rice-5', acceptedQty: 5, rejectedQty: 0 }],
      }),
    ).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------

describe('Workflow D — POS checkout → sales → inventory → reports', () => {
  const checkout = (stack: Stack, qty = 2, clientTransactionId?: string) =>
    stack.sales.checkout(GROCERY, {
      branchId: MAIN,
      lines: [{ productId: 'prod-g-rice-5', qty }],
      payment: { method: 'cash', amountTendered: 100000 },
      clientTransactionId,
    });

  it('sale reduces stock once, records movement, appears in history and reports', async () => {
    const stack = await makeStack(CASHIER);
    const reports = ownerReports(stack);
    const before = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;
    const reportBefore = await reports.getSalesReport(GROCERY, {});

    const { sale } = await checkout(stack, 2);
    expect(sale.status).toBe('completed');
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before - 2);

    const movs = (await movementsFor(stack, 'prod-g-rice-5')).filter((m) => m.type === 'sale');
    expect(movs.length).toBeGreaterThan(0);

    const listed = await stack.sales.listSales(GROCERY, { q: sale.receiptNo });
    expect(listed.total).toBe(1);

    const reportAfter = await reports.getSalesReport(GROCERY, {});
    expect(reportAfter.grossSales).toBeCloseTo(reportBefore.grossSales + sale.subtotal, 2);
    expect(reportAfter.transactions).toBe(reportBefore.transactions + 1);
  });

  it('replaying the same clientTransactionId does not duplicate sale or stock deduction', async () => {
    const stack = await makeStack(CASHIER);
    const before = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;

    const first = await checkout(stack, 1, 'wf-idem-1');
    const second = await checkout(stack, 1, 'wf-idem-1');
    expect(second.sale.id).toBe(first.sale.id);
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before - 1);
    const sales = await stack.db.getAll<{ id: string; clientTransactionId?: string }>(
      DEMO_STORES.sales,
      GROCERY,
    );
    expect(sales.filter((s) => s.clientTransactionId === 'wf-idem-1')).toHaveLength(1);
  });

  it('rejects checkout that would make stock negative — no partial records', async () => {
    const stack = await makeStack(CASHIER);
    const onHand = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;
    const movCount = (await movementsFor(stack, 'prod-g-rice-5')).length;
    await expect(checkout(stack, onHand + 100)).rejects.toThrow();
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(onHand);
    expect((await movementsFor(stack, 'prod-g-rice-5')).length).toBe(movCount);
  });
});

// ---------------------------------------------------------------------------

describe('Workflow E — returns and refunds', () => {
  async function completedSale(stack: Stack, businessId = GROCERY, branchId = MAIN) {
    const { sale } = await stack.sales.checkout(businessId, {
      branchId,
      lines: [{ productId: 'prod-g-rice-5', qty: 2 }],
      payment: { method: 'cash', amountTendered: 100000 },
    });
    return sale;
  }

  it('resellable return restores stock, links sale, records refund', async () => {
    const stack = await makeStack(CASHIER);
    const sale = await completedSale(stack);
    const mgrSales = servicesFor(stack, MANAGER).sales;
    const before = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;

    const ret = await mgrSales.createReturn(GROCERY, {
      saleId: sale.id,
      lines: [{ productId: 'prod-g-rice-5', qty: 1, reason: 'damaged box', resellable: true }],
      refundMethod: 'cash',
    });
    expect(ret.status).toBe('approved');
    expect(ret.saleId).toBe(sale.id);
    expect(ret.receiptNo).toBe(sale.receiptNo);
    expect(ret.refundAmount).toBeGreaterThan(0);
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before + 1);

    // Reports see the refund.
    const report = await ownerReports(stack).getSalesReport(GROCERY, {});
    expect(report.refunds).toBeGreaterThan(0);
  });

  it('non-resellable return does not restock', async () => {
    const stack = await makeStack(CASHIER);
    const sale = await completedSale(stack);
    const mgrSales = servicesFor(stack, MANAGER).sales;
    const before = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;

    await mgrSales.createReturn(GROCERY, {
      saleId: sale.id,
      lines: [{ productId: 'prod-g-rice-5', qty: 1, reason: 'opened', resellable: false }],
      refundMethod: 'cash',
    });
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before);
  });

  it('cashier cannot process returns (physical permission required)', async () => {
    const stack = await makeStack(CASHIER);
    const sale = await completedSale(stack);
    await expect(
      stack.sales.createReturn(GROCERY, {
        saleId: sale.id,
        lines: [{ productId: 'prod-g-rice-5', qty: 1, reason: 'x', resellable: true }],
        refundMethod: 'cash',
      }),
    ).rejects.toThrow();
  });

  it('pharmacy resellable returns are quarantined, never restocked to sellable', async () => {
    const stack = await makeStack();
    // Returns need no register session — use the seeded pharmacy sale.
    const mgrSales = servicesFor(stack, { ...MANAGER, branchIds: [P_MAIN] }).sales;
    const page = await mgrSales.listSales(PHARMACY);
    const sale = page.items.find((s) => s.id === 'sale-demo-p-001')!;
    const balBefore = await stack.db.get<StockBalance>(
      DEMO_STORES.stockBalances,
      balanceId(PHARMACY, P_MAIN, 'prod-p-bandage'),
    );

    const ret = await mgrSales.createReturn(PHARMACY, {
      saleId: sale.id,
      lines: [{ productId: 'prod-p-bandage', qty: 1, reason: 'near expiry', resellable: true }],
      refundMethod: 'cash',
    });
    expect(ret.lines[0]!.quarantineInstead).toBe(true);
    const balAfter = await stack.db.get<StockBalance>(
      DEMO_STORES.stockBalances,
      balanceId(PHARMACY, P_MAIN, 'prod-p-bandage'),
    );
    // Not returned to sellable stock.
    expect(balAfter?.onHand).toBe(balBefore!.onHand);
  });
});

// ---------------------------------------------------------------------------

describe('Workflow F — reports & notifications share the same data', () => {
  it('notifications surface real conditions created by other modules', async () => {
    const stack = await makeStack();
    // Create a PO awaiting approval → purchasing notification.
    const po = await stack.purchasing.createOrder(GROCERY, orderInput());
    await stack.purchasing.submitOrder(GROCERY, po.id);

    const feed = await stack.notifications.list(GROCERY);
    expect(feed.some((n) => n.kind === 'po_pending_approval')).toBe(true);

    // A completed sale shows up in the activity report feed.
    const cashierStack = servicesFor(stack, CASHIER);
    await cashierStack.sales.checkout(GROCERY, {
      branchId: MAIN,
      lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
      payment: { method: 'cash', amountTendered: 100000 },
    });
    const activity = await stack.reports.getActivityReport(GROCERY, {});
    expect(activity.entries.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------

describe('Workflow G — business isolation (service layer)', () => {
  it('products, stock, sales and orders never leak across businesses', async () => {
    const stack = await makeStack();
    const created = await stack.catalog.createProduct(GROCERY, productInput({ name: 'Iso Item' }));
    await stack.inventory.adjustStock(GROCERY, {
      branchId: MAIN,
      productId: created.id,
      qtyDelta: 3,
      reason: 'correction',
    });
    // The sale is rung up by a cashier actor (branch-scoped till operator).
    await servicesFor(stack, CASHIER).sales.checkout(GROCERY, {
      branchId: MAIN,
      lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
      payment: { method: 'cash', amountTendered: 100000 },
    });
    await stack.purchasing.createOrder(GROCERY, orderInput());

    // Business B reads see none of A's records.
    const fashionProducts = await stack.catalog.listProducts(FASHION, { q: 'Iso Item' });
    expect(fashionProducts.total).toBe(0);
    const fashionBalances = await stack.inventory.listBalances(FASHION, { q: 'Iso Item' });
    expect(fashionBalances.items).toHaveLength(0);
    const fashionSales = await stack.db.getAll<{ businessId: string; id: string }>(
      DEMO_STORES.sales,
      FASHION,
    );
    // Fashion has its own seeded sales — assert none are grocery records.
    expect(fashionSales.every((s) => s.businessId === FASHION)).toBe(true);
    expect(fashionSales.some((s) => s.id.startsWith('sale-demo-g'))).toBe(false);
    const fashionOrders = await stack.db.getAll(DEMO_STORES.purchaseOrders, FASHION);
    // Fashion has its own seed orders — assert none reference grocery products.
    expect(
      fashionOrders.every((o) =>
        (o as { lines?: { productId: string }[] }).lines?.every(
          (l) => !l.productId.startsWith('prod-g-'),
        ),
      ),
    ).toBe(true);

    // Reports for fashion exclude grocery activity.
    const reports = ownerReports(stack);
    const fashionReport = await reports.getSalesReport(FASHION, {});
    const groceryReport = await reports.getSalesReport(GROCERY, {});
    expect(fashionReport.transactions).not.toBe(groceryReport.transactions);
  });

  it('manager branch scope blocks out-of-branch writes at service level', async () => {
    const stack = await makeStack();
    const mgrInv = servicesFor(stack, MANAGER).inventory;
    const mgrSales = servicesFor(stack, MANAGER).sales;
    // MANAGER.branchIds = [MAIN, BOLE, P_MAIN] — FASHION branch is out of scope.
    await expect(
      mgrInv.adjustStock(FASHION, {
        branchId: 'br-demo-fashion-main',
        productId: 'prod-f-tote',
        qtyDelta: 1,
        reason: 'correction',
      }),
    ).rejects.toThrow();
    // Manager holds pos.access → can sell at an ASSIGNED branch.
    await expect(
      mgrSales.checkout(GROCERY, {
        branchId: MAIN,
        lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
        payment: { method: 'cash', amountTendered: 100000 },
      }),
    ).resolves.toBeTruthy();
    // …but not at a branch outside their assignments.
    await expect(
      mgrSales.checkout(FASHION, {
        branchId: 'br-demo-fashion-main',
        lines: [{ productId: 'prod-f-tote', qty: 1 }],
        payment: { method: 'cash', amountTendered: 100000 },
      }),
    ).rejects.toThrow(/not assigned|permission/i);
  });
});

// ---------------------------------------------------------------------------

describe('Workflow H — offline POS integrity', () => {
  it('offline checkout queues, survives remount, syncs once through the same commit path', async () => {
    const stack = await makeStack(CASHIER);
    const before = (await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand ?? 0;

    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    try {
      const { sale, queuedOffline } = await stack.sales.checkout(GROCERY, {
        branchId: MAIN,
        lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
        payment: { method: 'cash', amountTendered: 100000 },
        clientTransactionId: 'wf-offline-1',
      });
      expect(queuedOffline).toBe(true);
      expect(sale.syncStatus).toBe('pending_sync');
    } finally {
      Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    }

    // Pending transaction persisted; no sale/stock movement yet.
    const pending = await stack.queueStore.getAll();
    expect(pending).toHaveLength(1);
    expect(pending[0]!.clientTransactionId).toBe('wf-offline-1');
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before);

    // "Remount": a fresh service on the same queue store sees the pending tx.
    const remounted = new DemoSalesService(
      stack.db,
      CASHIER as SalesActor,
      new OfflineQueue(stack.queueStore),
    );
    expect(await remounted.listPendingTransactions()).toHaveLength(1);

    const result = await remounted.syncPending();
    expect(result.synced).toBe(1);
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before - 1);

    // Re-sync is idempotent — no second sale, no second deduction.
    await remounted.syncPending();
    const sales = await stack.db.getAll<{ id: string; clientTransactionId?: string }>(
      DEMO_STORES.sales,
      GROCERY,
    );
    expect(sales.filter((s) => s.clientTransactionId === 'wf-offline-1')).toHaveLength(1);
    expect((await balance(stack, MAIN, 'prod-g-rice-5'))?.onHand).toBe(before - 1);
  });
});

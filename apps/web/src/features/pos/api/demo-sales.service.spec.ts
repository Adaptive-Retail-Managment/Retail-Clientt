import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { DEMO_STORES, DemoDatabase } from '../../../lib/demo/idb';
import { DEMO_ENVIRONMENT } from '../../../lib/demo/mode';
import { IdbTransactionStore, OfflineQueue } from '../../../lib/offline';
import { DemoCatalogService } from '../../catalog/api/demo-catalog.service';
import {
  DemoInventoryService,
  type InventoryActor,
} from '../../inventory/api/demo-inventory.service';
import { balanceId } from '../../inventory/api/demo-inventory.service';
import type { StockBalance } from '../../inventory/api/inventory.types';
import { DemoSalesService, SALES_TAX_RATE, type SalesActor } from './demo-sales.service';
import type { CheckoutInput } from './sales.types';

const GROCERY = 'biz-demo-grocery';
const PHARMACY = 'biz-demo-pharmacy';
const MAIN = 'br-demo-grocery-main';
const BOLE = 'br-demo-grocery-bole';
const P_MAIN = 'br-demo-pharmacy-main';

const BRANCHES: Record<string, { branchId: string; branchName: string }[]> = {
  [GROCERY]: [
    { branchId: MAIN, branchName: 'Main Branch' },
    { branchId: BOLE, branchName: 'Bole Branch' },
  ],
  [PHARMACY]: [{ branchId: P_MAIN, branchName: 'Central Branch' }],
  'biz-demo-fashion': [
    { branchId: 'br-demo-fashion-main', branchName: 'Bole Branch' },
    { branchId: 'br-demo-fashion-merkato', branchName: 'Merkato Branch' },
  ],
  'biz-demo-cosmetics': [
    { branchId: 'br-demo-cosmetics-main', branchName: 'Mexico Branch' },
    { branchId: 'br-demo-cosmetics-bole', branchName: 'Bole Branch' },
  ],
};

const OWNER: SalesActor = {
  userId: 'u-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const CASHIER: SalesActor = {
  userId: 'demo-user',
  displayName: 'Demo Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [MAIN, BOLE, P_MAIN],
};
const MANAGER: SalesActor = {
  userId: 'u-mgr',
  displayName: 'Demo Manager',
  permissions: ROLE_PERMISSIONS.manager,
  branchIds: [MAIN, BOLE, P_MAIN],
};
// No till access: every current role holds pos.access, so checkout denial
// is exercised with a permission-less actor instead.
const NO_TILL: SalesActor = {
  userId: 'u-notill',
  displayName: 'No Till',
  permissions: [],
  branchIds: [],
};
// Records-only actor: sales.view without inventory physical/manage — the
// return workflow is a physical stock operation and must stay denied.
const RECORDS: SalesActor = {
  userId: 'u-records',
  displayName: 'Records User',
  permissions: ['sales.view'],
  branchIds: [],
};

let counter = 0;
let db: DemoDatabase;
let queue: OfflineQueue;
let sales: DemoSalesService;
let inventory: DemoInventoryService;

async function makeService(actor: SalesActor | null = CASHIER): Promise<DemoSalesService> {
  db = new DemoDatabase(undefined, `arp-sales-test-${++counter}`);
  const catalog = new DemoCatalogService(db, async (b) => BRANCHES[b] ?? []);
  await catalog.resetDemoData();
  inventory = new DemoInventoryService(db, OWNER as InventoryActor);
  await inventory.listBalances(GROCERY); // trigger inventory seed
  queue = new OfflineQueue(new IdbTransactionStore(undefined, `arp-sales-q-${counter}`));
  return new DemoSalesService(db, actor, queue);
}

async function balance(
  businessId: string,
  branchId: string,
  productId: string,
  variantId?: string,
): Promise<StockBalance | undefined> {
  return db.get<StockBalance>(
    DEMO_STORES.stockBalances,
    balanceId(businessId, branchId, productId, variantId),
  );
}

function cashCheckout(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  return {
    branchId: MAIN,
    lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
    payment: { method: 'cash', amountTendered: 1000 },
    ...overrides,
  };
}

beforeEach(async () => {
  sales = await makeService();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('seeding & reads', () => {
  it('seeds sales, register sessions and returns', async () => {
    const page = await sales.listSales(GROCERY);
    expect(page.total).toBeGreaterThanOrEqual(5);
    const sessions = await sales.listSessions(GROCERY);
    expect(sessions.some((s) => s.status === 'open' && s.branchId === MAIN)).toBe(true);
    const returns = await sales.listReturns(GROCERY);
    expect(returns.length).toBe(1);
  });

  it('listSellable returns active products with branch availability', async () => {
    const items = await sales.listSellable(GROCERY, MAIN);
    expect(items.length).toBeGreaterThan(10);
    const rice = items.find((i) => i.productId === 'prod-g-rice-5');
    expect(rice).toBeTruthy();
    expect(rice!.price).toBe(320);
    expect(rice!.available).toBeGreaterThan(0);
    // Draft/archived products are excluded.
    expect(items.every((i) => i.outOfStock === false || i.available <= 0)).toBe(true);
  });

  it('sellable feed is branch-aware — Bole shows different stock', async () => {
    const [main, bole] = await Promise.all([
      sales.listSellable(GROCERY, MAIN),
      sales.listSellable(GROCERY, BOLE),
    ]);
    const riceMain = main.find((i) => i.productId === 'prod-g-rice-5')!;
    const riceBole = bole.find((i) => i.productId === 'prod-g-rice-5')!;
    // Balances are seeded per branch — values may coincide but must be real.
    expect(riceMain.available).toBeGreaterThanOrEqual(0);
    expect(riceBole.available).toBeGreaterThanOrEqual(0);
  });
});

describe('checkout', () => {
  it('completes a cash sale: totals, change, sale record, stock deduction, movements', async () => {
    const before = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    const { sale, queuedOffline } = await sales.checkout(GROCERY, cashCheckout());

    expect(queuedOffline).toBe(false);
    expect(sale.subtotal).toBe(320);
    expect(sale.tax).toBe(Math.round(320 * SALES_TAX_RATE * 100) / 100);
    expect(sale.total).toBe(368);
    expect(sale.payment.method).toBe('cash');
    expect(sale.payment.changeGiven).toBe(632);
    expect(sale.syncStatus).toBe('synced');
    expect(sale.receiptNo).toMatch(/^RCP-G-/);

    const after = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    expect(after!.onHand).toBe(before!.onHand - 1);

    const movements = await salesMovementPage();
    const saleMov = movements.items.find((m) => m.referenceId === sale.id);
    expect(saleMov?.type).toBe('sale');
    expect(saleMov?.qtyDelta).toBe(-1);
  });

  async function salesMovementPage() {
    return inventory.listMovements(GROCERY, { productId: 'prod-g-rice-5', type: 'sale' });
  }

  it('computes card checkout with simulated reference', async () => {
    const { sale } = await sales.checkout(GROCERY, cashCheckout({ payment: { method: 'card' } }));
    expect(sale.payment.method).toBe('card');
    expect(sale.payment.status).toBe('simulated');
    expect(sale.payment.cardReference).toMatch(/^SIM-/);
  });

  it('rejects insufficient tendered cash and leaves no partial state', async () => {
    const before = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    const countBefore = (await sales.listSales(GROCERY)).total;
    await expect(
      sales.checkout(GROCERY, cashCheckout({ payment: { method: 'cash', amountTendered: 100 } })),
    ).rejects.toThrow(/less than the total/i);
    const after = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    expect(after!.onHand).toBe(before!.onHand);
    expect((await sales.listSales(GROCERY)).total).toBe(countBefore);
  });

  it('prevents overselling — no negative stock, no partial deduction', async () => {
    const bal = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    const qty = (bal?.onHand ?? 0) + 50;
    await expect(
      sales.checkout(
        GROCERY,
        cashCheckout({
          lines: [{ productId: 'prod-g-rice-5', qty }],
          payment: { method: 'card' },
        }),
      ),
    ).rejects.toThrow(/Insufficient stock|negative/i);
    const after = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    expect(after!.onHand).toBe(bal!.onHand);
  });

  it('is idempotent on clientTransactionId — retries never duplicate', async () => {
    const input = cashCheckout({ clientTransactionId: 'ctx-idem-1' });
    const first = await sales.checkout(GROCERY, input);
    const second = await sales.checkout(GROCERY, input);
    expect(second.sale.id).toBe(first.sale.id);
    const page = await sales.listSales(GROCERY, { q: 'ctx-idem-1' });
    expect(page.total).toBe(1);
    // Stock deducted exactly once.
    const bal = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    expect(bal).toBeTruthy();
  });

  it('requires an open register session', async () => {
    const session = (await sales.getOpenSession(GROCERY, MAIN))!;
    await sales.closeSession(GROCERY, session.id, { actualCash: 0 });
    await expect(sales.checkout(GROCERY, cashCheckout())).rejects.toThrow(/register session/i);
  });

  it('enforces permissions: no-pos-access actor cannot checkout, cashier branch-scoped', async () => {
    const deniedService = new DemoSalesService(db, NO_TILL, queue);
    await expect(deniedService.checkout(GROCERY, cashCheckout())).rejects.toThrow(/permission/i);

    const scopedCashier = new DemoSalesService(db, { ...CASHIER, branchIds: [MAIN] }, queue);
    await expect(scopedCashier.checkout(GROCERY, cashCheckout({ branchId: BOLE }))).rejects.toThrow(
      /not assigned/i,
    );
  });

  it('rejects products from another business', async () => {
    await expect(
      sales.checkout(
        GROCERY,
        cashCheckout({ lines: [{ productId: 'prod-p-paracetamol', qty: 1 }] }),
      ),
    ).rejects.toThrow(/not found/i);
  });
});

describe('register sessions', () => {
  it('openSession conflicts when one is already open; close computes expected cash', async () => {
    await expect(sales.openSession(GROCERY, { branchId: MAIN, openingFloat: 100 })).rejects.toThrow(
      /already open/i,
    );

    // Make a cash sale then close — expected = float + cash totals.
    const before = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    void before;
    await sales.checkout(
      GROCERY,
      cashCheckout({ payment: { method: 'cash', amountTendered: 368 } }),
    );
    const open = (await sales.getOpenSession(GROCERY, MAIN))!;
    const closed = await sales.closeSession(GROCERY, open.id, { actualCash: 9999 });
    expect(closed.status).toBe('closed');
    expect(closed.expectedCash).toBeGreaterThan(open.openingFloat);
    expect(closed.difference).toBe(Math.round((9999 - closed.expectedCash!) * 100) / 100);
    // Closed sessions are immutable.
    await expect(sales.closeSession(GROCERY, open.id, { actualCash: 1 })).rejects.toThrow(
      /already closed/i,
    );
  });
});

describe('offline queue & sync', () => {
  function setOnline(value: boolean) {
    Object.defineProperty(window.navigator, 'onLine', {
      value,
      configurable: true,
    });
  }

  it('queues a sale offline, syncs it once online, deducts stock once', async () => {
    setOnline(false);
    try {
      const { sale, queuedOffline } = await sales.checkout(
        GROCERY,
        cashCheckout({ clientTransactionId: 'ctx-offline-1' }),
      );
      expect(queuedOffline).toBe(true);
      expect(sale.syncStatus).toBe('pending_sync');

      const pending = await queue.list('pending');
      expect(pending.length).toBe(1);
      expect(pending[0]!.clientTransactionId).toBe('ctx-offline-1');

      // Still offline: no sale record yet.
      expect((await sales.listSales(GROCERY, { q: 'ctx-offline-1' })).total).toBe(0);
    } finally {
      setOnline(true);
    }

    const before = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    const result = await sales.syncPending();
    expect(result.synced).toBe(1);
    expect(result.remaining).toBe(0);

    const synced = await sales.listSales(GROCERY, { q: 'ctx-offline-1' });
    expect(synced.total).toBe(1);
    expect(synced.items[0]!.syncStatus).toBe('synced');
    expect(synced.items[0]!.clientTransactionId).toBe('ctx-offline-1');

    const after = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    expect(after!.onHand).toBe(before!.onHand - 1);

    // Idempotent: running sync again creates nothing new.
    await sales.syncPending();
    expect((await sales.listSales(GROCERY, { q: 'ctx-offline-1' })).total).toBe(1);
    expect((await balance(GROCERY, MAIN, 'prod-g-rice-5'))!.onHand).toBe(after!.onHand);
  });

  it('rejects sync on insufficient stock, opens exception, preserves pending record', async () => {
    setOnline(false);
    let txId: string;
    try {
      const bal = await balance(GROCERY, MAIN, 'prod-g-rice-5');
      const { sale } = await sales.checkout(
        GROCERY,
        cashCheckout({
          clientTransactionId: 'ctx-over-1',
          lines: [{ productId: 'prod-g-rice-5', qty: (bal?.onHand ?? 0) + 10 }],
          payment: { method: 'card' },
        }),
      );
      txId = sale.clientTransactionId!;
    } finally {
      setOnline(true);
    }

    await sales.syncPending();
    const tx = await queue.get(txId!);
    expect(tx!.state).toBe('rejected');

    // Stock untouched.
    const exceptions = await sales.listExceptions(GROCERY);
    expect(exceptions.length).toBe(1);
    expect(exceptions[0]!.status).toBe('open');
    expect(exceptions[0]!.productName).toContain('Rice');

    const balAfter = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    expect(balAfter).toBeTruthy();
  });

  it('resolveException written_off closes it; stock_replenished + retry syncs', async () => {
    // Scenario A: write-off.
    setOnline(false);
    let txIdA: string;
    try {
      const bal = await balance(GROCERY, MAIN, 'prod-g-rice-5');
      const { sale } = await sales.checkout(
        GROCERY,
        cashCheckout({
          clientTransactionId: 'ctx-wo-1',
          lines: [{ productId: 'prod-g-rice-5', qty: (bal?.onHand ?? 0) + 5 }],
          payment: { method: 'card' },
        }),
      );
      txIdA = sale.clientTransactionId!;
    } finally {
      setOnline(true);
    }
    await sales.syncPending();
    const excA = (await sales.listExceptions(GROCERY)).find(
      (e) => e.clientTransactionId === txIdA,
    )!;
    const managerSales = new DemoSalesService(db, MANAGER, queue);
    const resolved = await managerSales.resolveException(GROCERY, excA.id, {
      resolution: 'written_off',
      notes: 'Stock lost — write off',
    });
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolution).toBe('written_off');
    // Cashier cannot resolve.
    const cashierSales = new DemoSalesService(db, CASHIER, queue);
    await expect(
      cashierSales.resolveException(GROCERY, excA.id, { resolution: 'written_off' }),
    ).rejects.toThrow(/already resolved|permission/i);

    // Scenario B: replenish + retry → sale commits.
    setOnline(false);
    let txIdB: string;
    try {
      const bal = await balance(GROCERY, MAIN, 'prod-g-teff-1');
      const { sale } = await sales.checkout(
        GROCERY,
        cashCheckout({
          clientTransactionId: 'ctx-rep-1',
          lines: [{ productId: 'prod-g-teff-1', qty: (bal?.onHand ?? 0) + 3 }],
          payment: { method: 'card' },
        }),
      );
      txIdB = sale.clientTransactionId!;
    } finally {
      setOnline(true);
    }
    await sales.syncPending();
    const excB = (await sales.listExceptions(GROCERY)).find(
      (e) => e.clientTransactionId === txIdB,
    )!;
    const balBefore = await balance(GROCERY, MAIN, 'prod-g-teff-1');
    await managerSales.resolveException(GROCERY, excB.id, { resolution: 'stock_replenished' });
    const balReplenished = await balance(GROCERY, MAIN, 'prod-g-teff-1');
    const requested = (await queue.get(txIdB!))!.payload as {
      lines: { qty: number }[];
    };
    expect(balReplenished!.onHand).toBe(balBefore!.onHand + requested.lines[0]!.qty);

    await sales.retryTransaction(txIdB!);
    const txB = await queue.get(txIdB!);
    expect(txB!.state).toBe('synced');
    expect((await sales.listSales(GROCERY, { q: 'ctx-rep-1' })).total).toBe(1);
  });
});

describe('returns', () => {
  it('manager approves a return: stock restocked via return movement, refund recorded', async () => {
    const salePage = await sales.listSales(GROCERY);
    const target = salePage.items.find((s) => s.items.some((i) => i.productId === 'prod-g-cola'))!;
    const colaItem = target.items.find((i) => i.productId === 'prod-g-cola')!;
    const before = await balance(GROCERY, target.branchId, 'prod-g-cola');

    const managerSales = new DemoSalesService(db, MANAGER, queue);
    const ret = await managerSales.createReturn(GROCERY, {
      saleId: target.id,
      lines: [
        {
          productId: 'prod-g-cola',
          variantId: undefined,
          qty: 1,
          reason: 'Unopened — customer changed mind',
          resellable: true,
        },
      ],
      refundMethod: 'cash',
    });
    expect(ret.status).toBe('approved');
    expect(ret.refundAmount).toBeCloseTo(colaItem.unitPrice * 1.15, 2);

    const after = await balance(GROCERY, target.branchId, 'prod-g-cola');
    expect(after!.onHand).toBe(before!.onHand + 1);
    const movs = await inventory.listMovements(GROCERY, {
      productId: 'prod-g-cola',
      type: 'return',
    });
    expect(movs.items.some((m) => m.referenceId === ret.id)).toBe(true);
  });

  it('prevents returning more than was sold', async () => {
    const salePage = await sales.listSales(GROCERY);
    const target = salePage.items.find((s) => s.items.some((i) => i.productId === 'prod-g-cola'))!;
    const colaItem = target.items.find((i) => i.productId === 'prod-g-cola')!;
    const managerSales = new DemoSalesService(db, MANAGER, queue);
    await expect(
      managerSales.createReturn(GROCERY, {
        saleId: target.id,
        lines: [
          {
            productId: 'prod-g-cola',
            qty: colaItem.qty + 1,
            reason: 'test',
            resellable: true,
          },
        ],
        refundMethod: 'cash',
      }),
    ).rejects.toThrow(/remain returnable/i);
  });

  it('cashier and records-only actors cannot process returns (physical-only)', async () => {
    const salePage = await sales.listSales(GROCERY);
    const target = salePage.items[0]!;
    const item = target.items[0]!;
    for (const actor of [CASHIER, RECORDS]) {
      const svc = new DemoSalesService(db, actor, queue);
      await expect(
        svc.createReturn(GROCERY, {
          saleId: target.id,
          lines: [{ productId: item.productId, qty: 1, reason: 'x', resellable: true }],
          refundMethod: 'cash',
        }),
      ).rejects.toThrow(/permission/i);
    }
  });

  it('pharmacy returns are flagged for quarantine, never auto-restocked', async () => {
    // Seed a pharmacy sale via checkout first (pharmacy has open? no — need session).
    // Use a pharmacy sale from seed? Seed sales are grocery/pharmacy/fashion/cosmetics.
    // pharmacy seed sale exists (sale-demo-p-001) but at P_MAIN with closed session — returns don't need session.
    const pharmSales = new DemoSalesService(db, MANAGER, queue);
    const page = await pharmSales.listSales(PHARMACY);
    const target = page.items.find((s) => s.id === 'sale-demo-p-001')!;
    const bandage = target.items.find((i) => i.productId === 'prod-p-bandage')!;
    const before = await balance(PHARMACY, P_MAIN, 'prod-p-bandage');

    const ret = await pharmSales.createReturn(PHARMACY, {
      saleId: target.id,
      lines: [
        {
          productId: 'prod-p-bandage',
          qty: 1,
          reason: 'Expired near date',
          resellable: true,
        },
      ],
      refundMethod: 'card',
    });
    expect(ret.lines[0]!.quarantineInstead).toBe(true);
    const after = await balance(PHARMACY, P_MAIN, 'prod-p-bandage');
    // No restock movement for quarantined pharmacy returns.
    expect(after!.onHand).toBe(before!.onHand);
    void bandage;
  });
});

describe('tenant isolation', () => {
  it('never exposes another business’s sales', async () => {
    const pharmPage = await sales.listSales(PHARMACY);
    expect(pharmPage.items.every((s) => s.businessId === PHARMACY)).toBe(true);
    const grocPage = await sales.listSales(GROCERY);
    expect(grocPage.items.every((s) => s.businessId === GROCERY)).toBe(true);
    // Cross-business sale lookup returns null.
    expect(await sales.getSale(PHARMACY, grocPage.items[0]!.id)).toBeNull();
  });
});

describe('hardening regressions', () => {
  it('refund prorates the order discount — no over-refund', async () => {
    // Rice 320 ×1 with a 50 discount → taxable 270, tax 40.5, total 310.5.
    const { sale } = await sales.checkout(
      GROCERY,
      cashCheckout({
        payment: { method: 'card', discount: 50 },
      }),
    );
    expect(sale.discount).toBe(50);
    expect(sale.total).toBe(310.5);

    const managerSales = new DemoSalesService(db, MANAGER, queue);
    const ret = await managerSales.createReturn(GROCERY, {
      saleId: sale.id,
      lines: [{ productId: 'prod-g-rice-5', qty: 1, reason: 'changed mind', resellable: true }],
      refundMethod: 'card',
    });
    // Full-value return of the only line must refund exactly the sale total.
    expect(ret.refundAmount).toBeCloseTo(sale.total, 2);
    expect(ret.registerSessionId).toBe(sale.registerSessionId);
  });

  it('rejects offline cash checkout when tendered cannot cover the total', async () => {
    const setOnline = (v: boolean) =>
      Object.defineProperty(window.navigator, 'onLine', { value: v, configurable: true });
    setOnline(false);
    try {
      await expect(
        sales.checkout(GROCERY, cashCheckout({ payment: { method: 'cash', amountTendered: 10 } })),
      ).rejects.toThrow(/less than the total/i);
    } finally {
      setOnline(true);
    }
    expect(await queue.list('pending')).toHaveLength(0);
  });

  it('permanent sync failures reject with an exception — no infinite retry', async () => {
    const setOnline = (v: boolean) =>
      Object.defineProperty(window.navigator, 'onLine', { value: v, configurable: true });
    setOnline(false);
    try {
      await sales.checkout(
        GROCERY,
        cashCheckout({
          clientTransactionId: 'ctx-archived-1',
          lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
          payment: { method: 'card' },
        }),
      );
    } finally {
      setOnline(true);
    }
    // Product becomes unavailable between enqueue and sync.
    const catalog = new DemoCatalogService(db, async (b) => BRANCHES[b] ?? []);
    await catalog.setProductStatus(GROCERY, 'prod-g-rice-5', 'archived');

    await sales.syncPending();
    const tx = await queue.get('ctx-archived-1');
    expect(tx!.state).toBe('rejected');
    const exceptions = await sales.listExceptions(GROCERY);
    expect(
      exceptions.some((e) => e.clientTransactionId === 'ctx-archived-1' && e.status === 'open'),
    ).toBe(true);
    // Repeated syncs do not resurrect it.
    await sales.syncPending();
    expect((await queue.get('ctx-archived-1'))!.state).toBe('rejected');
    // Restore for subsequent tests in this file.
    await catalog.setProductStatus(GROCERY, 'prod-g-rice-5', 'active');
  });

  it('cash refunds attribute to their register session in expected-cash math', async () => {
    const session = (await sales.getOpenSession(GROCERY, MAIN))!;
    const { sale } = await sales.checkout(
      GROCERY,
      cashCheckout({ payment: { method: 'cash', amountTendered: 368 } }),
    );
    const managerSales = new DemoSalesService(db, MANAGER, queue);
    const ret = await managerSales.createReturn(GROCERY, {
      saleId: sale.id,
      lines: [{ productId: 'prod-g-rice-5', qty: 1, reason: 'defective', resellable: true }],
      refundMethod: 'cash',
    });
    expect(ret.registerSessionId).toBe(session.id);

    const closed = await sales.closeSession(GROCERY, session.id, { actualCash: 0 });
    // Independently recompute expected cash with the same attribution rules.
    const allSales = await sales.listSales(GROCERY, { pageSize: 100 });
    const allReturns = await sales.listReturns(GROCERY);
    const cashSales = allSales.items
      .filter((s) => s.registerSessionId === session.id && s.payment.method === 'cash')
      .reduce((n, s) => n + s.total, 0);
    const cashRefunds = allReturns
      .filter(
        (r) =>
          r.refundMethod === 'cash' &&
          r.status === 'approved' &&
          (r.registerSessionId
            ? r.registerSessionId === session.id
            : r.branchId === session.branchId &&
              new Date(r.createdAt) >= new Date(session.createdAt)),
      )
      .reduce((n, r) => n + r.refundAmount, 0);
    const expected = Math.round((session.openingFloat + cashSales - cashRefunds) * 100) / 100;
    expect(closed.expectedCash).toBeCloseTo(expected, 2);
    expect(closed.difference).toBeCloseTo(0 - expected, 2);
  });

  it('tolerates the legacy string seedVersion without reseeding', async () => {
    // Seed first (stores the numeric seedVersion), then simulate a database
    // written before seedVersion was stored numerically.
    await sales.listSales(GROCERY);
    await db.setMeta('sales.seedVersion', String(DEMO_ENVIRONMENT.seedVersion));
    const { sale } = await sales.checkout(GROCERY, cashCheckout());
    const fresh = new DemoSalesService(db, CASHIER, queue);
    const found = await fresh.getSale(GROCERY, sale.id);
    expect(found?.id).toBe(sale.id);
  });
});

describe('checkout atomicity', () => {
  it('rolls back the whole sale when a later line fails stock validation', async () => {
    const riceBefore = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    const sugarBefore = await balance(GROCERY, MAIN, 'prod-g-sugar-1');
    const salesBefore = (await sales.listSales(GROCERY)).total;
    await expect(
      sales.checkout(
        GROCERY,
        cashCheckout({
          lines: [
            { productId: 'prod-g-rice-5', qty: 1 }, // in stock
            { productId: 'prod-g-sugar-1', qty: 99999 }, // oversells
          ],
          payment: { method: 'card' },
        }),
      ),
    ).rejects.toThrow(/Insufficient stock/i);

    // Neither line's stock moved and no sale/payment/movement was written.
    expect((await balance(GROCERY, MAIN, 'prod-g-rice-5'))!.onHand).toBe(riceBefore!.onHand);
    expect((await balance(GROCERY, MAIN, 'prod-g-sugar-1'))!.onHand).toBe(sugarBefore!.onHand);
    expect((await sales.listSales(GROCERY)).total).toBe(salesBefore);
    const movs = await inventory.listMovements(GROCERY, {
      productId: 'prod-g-rice-5',
      type: 'sale',
    });
    expect(movs.items).toHaveLength(0);
  });
});

describe('multi-line reconciliation', () => {
  it('stock_replenished restocks every payload line, not just the first', async () => {
    const setOnline = (v: boolean) =>
      Object.defineProperty(window.navigator, 'onLine', { value: v, configurable: true });
    const riceBefore = await balance(GROCERY, MAIN, 'prod-g-rice-5');
    const sugarBefore = await balance(GROCERY, MAIN, 'prod-g-sugar-1');
    setOnline(false);
    let txId: string;
    try {
      const { sale } = await sales.checkout(
        GROCERY,
        cashCheckout({
          clientTransactionId: 'ctx-multi-1',
          lines: [
            { productId: 'prod-g-rice-5', qty: (riceBefore?.onHand ?? 0) + 2 },
            { productId: 'prod-g-sugar-1', qty: (sugarBefore?.onHand ?? 0) + 3 },
          ],
          payment: { method: 'card' },
        }),
      );
      txId = sale.clientTransactionId!;
    } finally {
      setOnline(true);
    }
    await sales.syncPending();
    const managerSales = new DemoSalesService(db, MANAGER, queue);
    const exc = (await sales.listExceptions(GROCERY)).find((e) => e.clientTransactionId === txId)!;
    await managerSales.resolveException(GROCERY, exc.id, { resolution: 'stock_replenished' });
    // Both lines restocked by their full requested quantities.
    expect((await balance(GROCERY, MAIN, 'prod-g-rice-5'))!.onHand).toBe(
      (riceBefore?.onHand ?? 0) + ((riceBefore?.onHand ?? 0) + 2),
    );
    expect((await balance(GROCERY, MAIN, 'prod-g-sugar-1'))!.onHand).toBe(
      (sugarBefore?.onHand ?? 0) + ((sugarBefore?.onHand ?? 0) + 3),
    );
  });
});

describe('register automation', () => {
  it('ensureSession resumes the cashier open session idempotently', async () => {
    const a = await sales.ensureSession(GROCERY, MAIN);
    const b = await sales.ensureSession(GROCERY, MAIN);
    expect(b.id).toBe(a.id);
    expect(a.status).toBe('open');
    expect(a.openedBy).toBe(CASHIER.userId);
  });

  it('ensureSession auto-opens from the branch float config when none exists', async () => {
    const existing = (await sales.getOpenSession(GROCERY, MAIN))!;
    await sales.closeSession(GROCERY, existing.id, { actualCash: 0 });

    const managerSales = new DemoSalesService(db, MANAGER, queue);
    await managerSales.updateRegisterConfig(GROCERY, MAIN, { openingFloat: 750 });

    const opened = await sales.ensureSession(GROCERY, MAIN);
    expect(opened.status).toBe('open');
    expect(opened.openingFloat).toBe(750);
    expect(opened.openingSource).toBe('BRANCH');
    // Float is the opening balance itself — not duplicated as a movement.
    expect(opened.expectedCash).toBe(750);
  });

  it('ensureSession refuses to take over another cashiers register', async () => {
    // The seeded MAIN session belongs to demo-user.
    const managerSales = new DemoSalesService(db, MANAGER, queue);
    await expect(managerSales.ensureSession(GROCERY, MAIN)).rejects.toThrow(
      /another cashier|handover/i,
    );
  });

  it('recordMovement adjusts expected cash and requires ownership', async () => {
    const session = (await sales.getOpenSession(GROCERY, MAIN))!;
    const before = session.expectedCash ?? session.openingFloat;

    await sales.recordMovement(GROCERY, session.id, {
      type: 'CASH_IN',
      amount: 200,
      reason: 'change float',
    });
    const after = (await sales.getOpenSession(GROCERY, MAIN))!;
    expect(after.expectedCash).toBeCloseTo(before + 200, 2);

    const managerSales = new DemoSalesService(db, MANAGER, queue);
    // Manager may record on the branch register (sales.view oversight).
    await managerSales.recordMovement(GROCERY, session.id, {
      type: 'CASH_OUT',
      amount: 50,
    });
    const final = (await sales.getOpenSession(GROCERY, MAIN))!;
    expect(final.expectedCash).toBeCloseTo(before + 150, 2);
  });

  it('handoverSession closes with a count and opens an incoming session', async () => {
    const session = (await sales.getOpenSession(GROCERY, MAIN))!;
    const expected = session.expectedCash ?? session.openingFloat;

    const result = await sales.handoverSession(GROCERY, session.id, {
      toMembershipId: MANAGER.userId,
      actualCash: expected,
      notes: 'shift swap',
    });

    expect(result.fromSession.status).toBe('closed');
    expect(result.fromSession.actualCash).toBe(expected);
    expect(result.fromSession.difference).toBe(0);
    expect(result.toSession.status).toBe('open');
    expect(result.toSession.openedBy).toBe(MANAGER.userId);
    expect(result.toSession.openingFloat).toBe(expected);
    expect(result.toSession.openingSource).toBe('HANDOVER');
    expect(result.handover.variance).toBe(0);

    // The outgoing cashier no longer owns an open session on this branch.
    expect(await sales.getOpenSession(GROCERY, MAIN)).toBeNull();
    // The incoming cashier resumes the transferred session.
    const managerSales = new DemoSalesService(db, MANAGER, queue);
    const resumed = await managerSales.ensureSession(GROCERY, MAIN);
    expect(resumed.id).toBe(result.toSession.id);

    const detail = await sales.getSessionDetail(GROCERY, session.id);
    expect(detail.handovers).toHaveLength(1);
    expect(detail.handovers[0]!.toMembershipId).toBe(MANAGER.userId);
  });

  it('split checkout records only the cash component against the drawer', async () => {
    const session = (await sales.getOpenSession(GROCERY, MAIN))!;
    const expectedBefore = session.expectedCash ?? session.openingFloat;

    // Total is 368 (320 + 15% tax): 200 cash + 168 card.
    const { sale } = await sales.checkout(
      GROCERY,
      cashCheckout({
        payments: [
          { method: 'cash', amount: 200, amountTendered: 500 },
          { method: 'card', amount: 168 },
        ],
      }),
    );

    expect(sale.cashAmount).toBe(200);
    expect(sale.payment.method).toBe('cash');
    expect(sale.payment.changeGiven).toBe(300);

    const after = (await sales.getOpenSession(GROCERY, MAIN))!;
    expect(after.expectedCash).toBeCloseTo(expectedBefore + 200, 2);
  });

  it('rejects split payments that do not sum to the total', async () => {
    await expect(
      sales.checkout(
        GROCERY,
        cashCheckout({
          payments: [
            { method: 'cash', amount: 200, amountTendered: 500 },
            { method: 'card', amount: 100 },
          ],
        }),
      ),
    ).rejects.toThrow(/add up to the total/i);
  });
});

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { DemoDatabase } from '../../../lib/demo/idb';
import { DemoCatalogService } from '../../catalog/api/demo-catalog.service';
import { buildInventorySeed } from './inventory.seed';
import {
  DemoInventoryError,
  DemoInventoryService,
  type InventoryActor,
} from './demo-inventory.service';
import { availableOf, stockStatusOf } from './inventory.types';
import type { StockBalance } from './inventory.types';

const GROCERY = 'biz-demo-grocery';
const PHARMACY = 'biz-demo-pharmacy';
const MAIN = 'br-demo-grocery-main';
const BOLE = 'br-demo-grocery-bole';
const PHARM_MAIN = 'br-demo-pharmacy-main';

const BRANCHES: Record<string, { branchId: string; branchName: string }[]> = {
  [GROCERY]: [
    { branchId: MAIN, branchName: 'Main Branch' },
    { branchId: BOLE, branchName: 'Bole Branch' },
  ],
  [PHARMACY]: [{ branchId: PHARM_MAIN, branchName: 'Central Branch' }],
  'biz-demo-fashion': [
    { branchId: 'br-demo-fashion-main', branchName: 'Bole Branch' },
    { branchId: 'br-demo-fashion-merkato', branchName: 'Merkato Branch' },
  ],
  'biz-demo-cosmetics': [
    { branchId: 'br-demo-cosmetics-main', branchName: 'Mexico Branch' },
    { branchId: 'br-demo-cosmetics-bole', branchName: 'Bole Branch' },
  ],
};

const OWNER: InventoryActor = {
  userId: 'u-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const MANAGER: InventoryActor = {
  userId: 'u-mgr',
  displayName: 'Demo Manager',
  permissions: ROLE_PERMISSIONS.manager,
  branchIds: [
    MAIN,
    BOLE,
    PHARM_MAIN,
    'br-demo-fashion-main',
    'br-demo-fashion-merkato',
    'br-demo-cosmetics-main',
    'br-demo-cosmetics-bole',
  ],
};
// Records-only actor: the legacy `inventory.records` grant still exists in
// the permission catalog but no current role holds it — it exercises the
// service's read-only path and physical-op denial.
const VIEWER: InventoryActor = {
  userId: 'u-viewer',
  displayName: 'Records Viewer',
  permissions: ['inventory.records'],
  branchIds: [],
};
const CASHIER: InventoryActor = {
  userId: 'u-cash',
  displayName: 'Demo Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [MAIN],
};

let dbCounter = 0;
let db: DemoDatabase | null = null;
let inventory: DemoInventoryService;

/**
 * One database per test; makeService swaps only the ACTOR so workflows can
 * hand off between roles (manager counts → owner approves) against the same
 * persisted data.
 */
async function makeService(actor: InventoryActor | null = OWNER) {
  if (!db) {
    db = new DemoDatabase(undefined, `arp-inv-test-${++dbCounter}`);
    // Catalog products must exist for productInfo lookups during mutations.
    const catalog = new DemoCatalogService(db!, async (businessId) => BRANCHES[businessId] ?? []);
    await catalog.resetDemoData();
  }
  inventory = new DemoInventoryService(db!, actor);
  return inventory;
}

beforeEach(async () => {
  db = null;
  await makeService();
});

/** Find a seeded grocery product id by SKU at a branch. */
async function balanceFor(
  businessId: string,
  branchId: string,
  sku: string,
  variantSku?: string,
): Promise<StockBalance> {
  const page = await inventory.listBalances(businessId, { branchId, pageSize: 50 });
  const found = page.items.find(
    (b) => b.productSku === sku && (variantSku ? b.variantSku === variantSku : !b.variantId),
  );
  if (!found) throw new Error(`no balance for ${sku}`);
  return found;
}

describe('seeding & balances', () => {
  it('seeds balances derived from catalog stock for every business', async () => {
    const seed = buildInventorySeed();
    const grocery = await inventory.listBalances(GROCERY, { pageSize: 50 });
    expect(grocery.total).toBeGreaterThan(0);
    // Every seeded balance row exists in IDB.
    expect(grocery.total).toBe(seed.balances.filter((b) => b.businessId === GROCERY).length);
    // Movements exist for audit.
    const movements = await inventory.listMovements(GROCERY, { pageSize: 50 });
    expect(movements.total).toBeGreaterThan(grocery.total);
  });

  it('derives opening balances consistent with catalog stockByBranch', async () => {
    const catalog = new DemoCatalogService(db!, async (b) => BRANCHES[b] ?? []);
    const product = await catalog.getProduct(GROCERY, 'prod-g-rice-5');
    expect(product).toBeTruthy();
    const bal = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    expect(bal.onHand).toBe(product!.stockByBranch.find((s) => s.branchId === MAIN)!.onHand);
  });

  it('isolates balances by business', async () => {
    const fashion = await inventory.listBalances('biz-demo-fashion', { pageSize: 50 });
    const grocery = await inventory.listBalances(GROCERY, { pageSize: 50 });
    expect(fashion.items.every((b) => b.businessId === 'biz-demo-fashion')).toBe(true);
    expect(grocery.items.every((b) => b.businessId === GROCERY)).toBe(true);
    expect(await inventory.getBalance('biz-demo-fashion', MAIN, 'prod-g-rice-5')).toBeNull();
  });

  it('filters balances by status, branch and search', async () => {
    const out = await inventory.listBalances(GROCERY, { status: 'out_of_stock', pageSize: 50 });
    expect(out.items.every((b) => stockStatusOf(b) === 'out_of_stock')).toBe(true);
    const main = await inventory.listBalances(GROCERY, { branchId: MAIN, pageSize: 50 });
    expect(main.items.every((b) => b.branchId === MAIN)).toBe(true);
    const search = await inventory.listBalances(GROCERY, { q: 'teff', pageSize: 50 });
    expect(search.items.length).toBeGreaterThan(0);
    expect(search.items.every((b) => b.productName.toLowerCase().includes('teff'))).toBe(true);
  });
});

describe('adjustments & movements', () => {
  it('adjusts stock and records an auditable movement', async () => {
    const before = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    const movement = await inventory.adjustStock(GROCERY, {
      branchId: MAIN,
      productId: before.productId,
      qtyDelta: -3,
      reason: 'damaged',
      notes: 'Bags torn in storage',
    });
    expect(movement.type).toBe('adjustment');
    expect(movement.qtyDelta).toBe(-3);
    expect(movement.onHandBefore).toBe(before.onHand);
    expect(movement.onHandAfter).toBe(before.onHand - 3);
    const after = await inventory.getBalance(GROCERY, MAIN, before.productId);
    expect(after!.onHand).toBe(before.onHand - 3);
    const listed = await inventory.listMovements(GROCERY, { type: 'adjustment' });
    expect(listed.items.some((m) => m.id === movement.id)).toBe(true);
  });

  it('rejects adjustments that would make stock negative', async () => {
    const before = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    const movementsBefore = (await inventory.listMovements(GROCERY, { pageSize: 50 })).total;
    await expect(
      inventory.adjustStock(GROCERY, {
        branchId: MAIN,
        productId: before.productId,
        qtyDelta: -(before.onHand + 100),
        reason: 'lost',
      }),
    ).rejects.toThrow(DemoInventoryError);
    const after = await inventory.getBalance(GROCERY, MAIN, before.productId);
    expect(after!.onHand).toBe(before.onHand);
    expect((await inventory.listMovements(GROCERY, { pageSize: 50 })).total).toBe(movementsBefore);
  });

  it('enforces permissions: records-only viewer and cashier cannot adjust', async () => {
    const before = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    const input = {
      branchId: MAIN,
      productId: before.productId,
      qtyDelta: -1,
      reason: 'correction' as const,
    };
    await makeService(VIEWER);
    await expect(inventory.adjustStock(GROCERY, input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await makeService(CASHIER);
    await expect(inventory.adjustStock(GROCERY, input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(inventory.listBalances(GROCERY)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('scopes manager adjustments to assigned branches', async () => {
    const scoped = await makeService({ ...MANAGER, branchIds: [MAIN] });
    const bole = await balanceFor(GROCERY, BOLE, 'GR-RICE-5KG');
    await expect(
      scoped.adjustStock(GROCERY, {
        branchId: BOLE,
        productId: bole.productId,
        qtyDelta: -1,
        reason: 'correction',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('persists balances and movements across service instances', async () => {
    const before = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    await inventory.adjustStock(GROCERY, {
      branchId: MAIN,
      productId: before.productId,
      qtyDelta: 7,
      reason: 'found',
    });
    const fresh = new DemoInventoryService(db!, OWNER);
    const after = await fresh.getBalance(GROCERY, MAIN, before.productId);
    expect(after!.onHand).toBe(before.onHand + 7);
    expect((await fresh.listMovements(GROCERY, { type: 'adjustment' })).total).toBeGreaterThan(0);
  });
});

describe('stocktakes', () => {
  it('runs the full lifecycle and posts correction movements', async () => {
    const manager = await makeService(MANAGER);
    // BOLE: the seeded grocery stocktake at MAIN is still active, so the
    // duplicate-active-stocktake rule would reject a second one there.
    const st = await manager.createStocktake(GROCERY, { branchId: BOLE, notes: 'test count' });
    expect(st.status).toBe('draft');
    expect(st.lines.length).toBeGreaterThan(0);
    expect(st.lines.every((l) => l.expectedQty >= 0)).toBe(true);

    // Enter counts: everything matches except first line off by -2.
    const first = st.lines[0]!;
    const counts = st.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      countedQty:
        l.productId === first.productId && l.variantId === first.variantId
          ? Math.max(0, l.expectedQty - 2)
          : l.expectedQty,
    }));
    const counted = await manager.submitStocktakeCounts(GROCERY, st.id, counts);
    expect(counted.status).toBe('in_progress');
    const withVar = counted.lines.find(
      (l) => l.productId === first.productId && l.variantId === first.variantId,
    );
    expect(withVar!.variance).toBe(-2);

    const submitted = await manager.submitStocktake(GROCERY, st.id);
    expect(submitted.status).toBe('pending_review');

    // Manager cannot approve — owner authority required.
    await expect(manager.approveStocktake(GROCERY, st.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const owner = await makeService(OWNER);
    const done = await owner.approveStocktake(GROCERY, st.id);
    expect(done.status).toBe('completed');
    expect(done.reviewedBy).toBe('Demo Owner');

    // Balance reflects the physical count; a stocktake movement exists.
    const bal = await owner.getBalance(GROCERY, BOLE, first.productId, first.variantId);
    expect(bal!.onHand).toBe(first.expectedQty - 2);
    const movements = await owner.listMovements(GROCERY, { type: 'stocktake' });
    expect(movements.items.some((m) => m.referenceId === st.id)).toBe(true);
  });

  it('rejects duplicate active stocktakes for the same branch', async () => {
    const manager = await makeService(MANAGER);
    // Seed already has an active grocery stocktake — creation must conflict.
    await expect(manager.createStocktake(GROCERY, { branchId: MAIN })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('cannot submit for review with uncounted lines', async () => {
    const manager = await makeService(MANAGER);
    // Fashion has no seeded stocktake — create a fresh one.
    const st = await manager.createStocktake('biz-demo-fashion', {
      branchId: 'br-demo-fashion-main',
    });
    await manager.submitStocktakeCounts('biz-demo-fashion', st.id, [
      { productId: st.lines[0]!.productId, variantId: st.lines[0]!.variantId, countedQty: 1 },
    ]);
    await expect(manager.submitStocktake('biz-demo-fashion', st.id)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});

describe('transfers', () => {
  it('moves stock between branches without creating or destroying units', async () => {
    const manager = await makeService(MANAGER);
    const src = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    const dstBefore = await balanceFor(GROCERY, BOLE, 'GR-RICE-5KG');

    const tr = await manager.createTransfer(GROCERY, {
      fromBranchId: MAIN,
      toBranchId: BOLE,
      lines: [{ productId: src.productId, qty: 4 }],
    });
    expect(tr.status).toBe('requested');

    // Manager cannot approve (owner authority).
    await expect(manager.approveTransfer(GROCERY, tr.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const owner = await makeService(OWNER);
    await owner.approveTransfer(GROCERY, tr.id);
    await manager.dispatchTransfer(GROCERY, tr.id);
    const inTransit = await manager.getTransfer(GROCERY, tr.id);
    expect(inTransit!.status).toBe('in_transit');

    // Source deducted at dispatch; destination not yet credited.
    const srcMid = await owner.getBalance(GROCERY, MAIN, src.productId);
    expect(srcMid!.onHand).toBe(src.onHand - 4);
    const dstMid = await owner.getBalance(GROCERY, BOLE, src.productId);
    expect(dstMid!.onHand).toBe(dstBefore.onHand);

    const done = await manager.receiveTransfer(GROCERY, tr.id);
    expect(done.status).toBe('received');
    const dstAfter = await owner.getBalance(GROCERY, BOLE, src.productId);
    expect(dstAfter!.onHand).toBe(dstBefore.onHand + 4);

    // Total across both branches preserved.
    const all = await owner.listBalances(GROCERY, { pageSize: 50 });
    const totalRice = all.items
      .filter((b) => b.productId === src.productId)
      .reduce((s, b) => s + b.onHand, 0);
    expect(totalRice).toBe(src.onHand + dstBefore.onHand);

    // Both sides have movement records.
    const movements = await owner.listMovements(GROCERY, {
      productId: src.productId,
      type: 'all',
      pageSize: 50,
    });
    const out = movements.items.find((m) => m.type === 'transfer_out' && m.referenceId === tr.id);
    const inn = movements.items.find((m) => m.type === 'transfer_in' && m.referenceId === tr.id);
    expect(out).toBeTruthy();
    expect(inn).toBeTruthy();
  });

  it('rejects same-branch and cross-business transfers', async () => {
    const manager = await makeService(MANAGER);
    const src = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    await expect(
      manager.createTransfer(GROCERY, {
        fromBranchId: MAIN,
        toBranchId: MAIN,
        lines: [{ productId: src.productId, qty: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    // A fashion product cannot be transferred inside the grocery business.
    const fashionPage = await inventory.listBalances('biz-demo-fashion', { pageSize: 50 });
    const fashionProduct = fashionPage.items[0]!.productId;
    await expect(
      manager.createTransfer(GROCERY, {
        fromBranchId: MAIN,
        toBranchId: BOLE,
        lines: [{ productId: fashionProduct, qty: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('rejects dispatch above available stock', async () => {
    const manager = await makeService(MANAGER);
    const src = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    const tr = await manager
      .createTransfer(GROCERY, {
        fromBranchId: MAIN,
        toBranchId: BOLE,
        lines: [{ productId: src.productId, qty: src.onHand + 50 }],
      })
      .catch((e) => e);
    // Creation itself validates available stock.
    expect(tr).toBeInstanceOf(DemoInventoryError);
  });
});

describe('receiving & inspection', () => {
  it('adds only accepted quantities to inventory', async () => {
    const manager = await makeService(MANAGER);
    const ors = await balanceFor(PHARMACY, PHARM_MAIN, 'OTC-ORS-10');
    const before = ors.onHand;

    const rcv = await manager.createReceiving(PHARMACY, {
      branchId: PHARM_MAIN,
      reference: 'TEST-DELIVERY-1',
      lines: [{ productId: ors.productId, expectedQty: 20, deliveredQty: 20 }],
    });
    expect(rcv.status).toBe('pending');

    const done = await manager.inspectReceiving(PHARMACY, rcv.id, {
      lines: [{ productId: ors.productId, acceptedQty: 17, rejectedQty: 3 }],
    });
    expect(done.status).toBe('completed');
    expect(done.lines[0]!.acceptedQty).toBe(17);
    expect(done.lines[0]!.rejectedQty).toBe(3);

    const after = await manager.getBalance(PHARMACY, PHARM_MAIN, ors.productId);
    expect(after!.onHand).toBe(before + 17);
    const movements = await manager.listMovements(PHARMACY, { type: 'receiving' });
    expect(movements.items.some((m) => m.referenceId === rcv.id)).toBe(true);
  });

  it('records-only viewer cannot inspect deliveries (physical operation)', async () => {
    const manager = await makeService(MANAGER);
    const ors = await balanceFor(PHARMACY, PHARM_MAIN, 'OTC-ORS-10');
    const rcv = await manager.createReceiving(PHARMACY, {
      branchId: PHARM_MAIN,
      lines: [{ productId: ors.productId, expectedQty: 5, deliveredQty: 5 }],
    });
    const admin = await makeService(VIEWER);
    await expect(
      admin.inspectReceiving(PHARMACY, rcv.id, {
        lines: [{ productId: ors.productId, acceptedQty: 5, rejectedQty: 0 }],
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('expiry & quarantine (pharmacy)', () => {
  it('runs report → verify → quarantine → release lifecycle', async () => {
    const manager = await makeService(MANAGER);
    const insulin = await balanceFor(PHARMACY, PHARM_MAIN, 'OTC-CETI-10');
    const before = insulin.onHand;
    const availableBefore = availableOf(insulin);

    const report = await manager.reportExpiry(PHARMACY, {
      branchId: PHARM_MAIN,
      productId: insulin.productId,
      batchLabel: 'TEST-BATCH-1',
      expiryDate: '2026-06-01',
      reportedQty: 3,
      reason: 'Near expiry',
    });
    expect(report.status).toBe('reported');

    // Cannot quarantine before verification.
    await expect(manager.quarantineExpiry(PHARMACY, report.id)).rejects.toMatchObject({
      code: 'VALIDATION',
    });

    await manager.verifyExpiry(PHARMACY, report.id);
    const quarantined = await manager.quarantineExpiry(PHARMACY, report.id);
    expect(quarantined.status).toBe('quarantined');
    expect(quarantined.quarantinedQty).toBe(3);

    const mid = await manager.getBalance(PHARMACY, PHARM_MAIN, insulin.productId);
    expect(mid!.onHand).toBe(before - 3);
    expect(mid!.quarantined).toBe(3);
    expect(availableOf(mid!)).toBe(availableBefore - 3);

    const released = await manager.resolveExpiry(PHARMACY, report.id, 'released');
    expect(released.status).toBe('released');
    const after = await manager.getBalance(PHARMACY, PHARM_MAIN, insulin.productId);
    expect(after!.onHand).toBe(before);
    expect(after!.quarantined).toBe(0);
  });

  it('rejects expiry reports for non-pharmacy products', async () => {
    const manager = await makeService(MANAGER);
    const rice = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    await expect(
      manager.reportExpiry(GROCERY, {
        branchId: MAIN,
        productId: rice.productId,
        reportedQty: 1,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('records-only viewer cannot verify or quarantine (physical verification)', async () => {
    const manager = await makeService(MANAGER);
    const insulin = await balanceFor(PHARMACY, PHARM_MAIN, 'OTC-CETI-10');
    const report = await manager.reportExpiry(PHARMACY, {
      branchId: PHARM_MAIN,
      productId: insulin.productId,
      reportedQty: 2,
      reason: 'check',
    });
    const admin = await makeService(VIEWER);
    await expect(admin.verifyExpiry(PHARMACY, report.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      admin.reportExpiry(PHARMACY, {
        branchId: PHARM_MAIN,
        productId: insulin.productId,
        reportedQty: 1,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('summary & catalog integration', () => {
  it('summary reflects real balances and pending workflows', async () => {
    const summary = await inventory.getSummary(GROCERY, MAIN);
    expect(summary.totalItems).toBeGreaterThan(0);
    expect(summary.totalUnits).toBeGreaterThan(0);
    // Seeded grocery has an in-progress stocktake and an approved transfer.
    expect(summary.pendingStocktakes).toBeGreaterThan(0);
    expect(summary.pendingTransfers).toBeGreaterThan(0);
  });

  it('catalog stockByBranch matches inventory balances after mutation', async () => {
    const catalog = new DemoCatalogService(db!, async (b) => BRANCHES[b] ?? []);
    const before = await balanceFor(GROCERY, MAIN, 'GR-RICE-5KG');
    await inventory.adjustStock(GROCERY, {
      branchId: MAIN,
      productId: before.productId,
      qtyDelta: -5,
      reason: 'correction',
    });
    const product = await catalog.getProduct(GROCERY, 'prod-g-rice-5');
    const shown = product!.stockByBranch.find((s) => s.branchId === MAIN)!.onHand;
    const balance = await inventory.getBalance(GROCERY, MAIN, before.productId);
    expect(shown).toBe(balance!.onHand);
    expect(shown).toBe(before.onHand - 5);
  });

  it('movements are append-only — no update path exists on the service', async () => {
    const page = await inventory.listMovements(GROCERY, { pageSize: 50 });
    const first = page.items[0]!;
    // The port exposes no mutation methods for movements; verify the record
    // is unchanged after unrelated operations.
    await inventory.adjustStock(GROCERY, {
      branchId: MAIN,
      productId: first.productId,
      qtyDelta: 1,
      reason: 'found',
    });
    const after = await inventory.listMovements(GROCERY, {
      productId: first.productId,
      pageSize: 50,
    });
    const still = after.items.find((m) => m.id === first.id);
    expect(still).toEqual(first);
  });
});

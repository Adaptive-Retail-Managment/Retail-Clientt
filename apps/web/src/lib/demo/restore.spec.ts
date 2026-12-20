import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from '../../app/contexts/session';
import type { InventoryActor } from '../../features/inventory/api/demo-inventory.service';
import { restoreAllDemoData, DemoRestoreError } from './restore';
import {
  createPurchasingService,
  createSalesService,
  getCatalogService,
} from '../service-factories';
import { DEMO_STORES, getDemoDatabase, type DemoStoreName } from './idb';
import { getOfflineStore, OfflineQueue } from '../offline';
import { DemoInventoryService } from '../../features/inventory/api/demo-inventory.service';
import type { SalesActor } from '../../features/pos/api/demo-sales.service';

const GROCERY = 'biz-demo-grocery';

const owner: InventoryActor = {
  userId: 'u-owner',
  displayName: 'Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const admin: InventoryActor = {
  userId: 'u-admin',
  displayName: 'Admin',
  permissions: ['inventory.records', 'purchasing.records'],
  branchIds: [],
};
const cashier: InventoryActor = {
  userId: 'u-cash',
  displayName: 'Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [],
};
const manager: InventoryActor = {
  userId: 'u-mgr',
  displayName: 'Manager',
  permissions: ROLE_PERMISSIONS.manager,
  branchIds: [],
};

const catalog = getCatalogService();

async function seedCount(): Promise<number> {
  const page = await catalog.listProducts(GROCERY, { pageSize: 1 });
  return page.total;
}

beforeEach(async () => {
  window.localStorage.clear();
  // Normalize to seed state before each test.
  await restoreAllDemoData(owner);
});

describe('restoreAllDemoData', () => {
  it('restores catalog data and clears user-created records', async () => {
    const before = await seedCount();
    await catalog.createProduct(GROCERY, {
      name: 'Restore Test Item',
      sku: 'RESTORE-1',
      costPrice: 10,
      sellingPrice: 20,
      unit: 'piece',
      productType: 'standard',
      variants: [],
    });
    expect(await seedCount()).toBe(before + 1);

    await restoreAllDemoData(owner);

    expect(await seedCount()).toBe(before);
    const found = await catalog.listProducts(GROCERY, { q: 'Restore Test Item' });
    expect(found.total).toBe(0);
  });

  it('clears the offline POS queue', async () => {
    const queue = new OfflineQueue(getOfflineStore());
    await queue.enqueue({
      kind: 'sale',
      businessId: GROCERY,
      branchId: 'br-demo-grocery-main',
      payload: { items: [] },
      clientTransactionId: 'restore-test-tx',
    });
    expect(await queue.list()).toHaveLength(1);

    await restoreAllDemoData(owner);

    expect(await queue.list()).toHaveLength(0);
  });

  it('restores inventory balances consistently with catalog', async () => {
    const db = getDemoDatabase();
    const inv = new DemoInventoryService(db, owner);
    const before = await inv.listBalances(GROCERY, { pageSize: 1 });

    // Create a product (which now also creates zero balances), then restore.
    const created = await catalog.createProduct(GROCERY, {
      name: 'Orphan Check',
      sku: 'ORPHAN-1',
      costPrice: 5,
      sellingPrice: 9,
      unit: 'piece',
      productType: 'standard',
      variants: [],
    });
    const withProduct = await inv.listBalances(GROCERY, { q: 'Orphan Check', pageSize: 50 });
    expect(withProduct.items.filter((b) => b.productId === created.id)).toHaveLength(2);

    await restoreAllDemoData(owner);

    const after = await inv.listBalances(GROCERY, { pageSize: 1 });
    expect(after.total).toBe(before.total);
    const orphans = await inv.listBalances(GROCERY, { q: 'Orphan Check', pageSize: 50 });
    expect(orphans.items).toHaveLength(0);
  });

  it('restores sales, purchasing, returns and queue to seeded state', async () => {
    const db = getDemoDatabase();
    const count = async (store: DemoStoreName) => (await db.getAll(store, GROCERY)).length;
    const salesBefore = await count(DEMO_STORES.sales);
    const ordersBefore = await count(DEMO_STORES.purchaseOrders);
    const returnsBefore = await count(DEMO_STORES.salesReturns);

    // Create cross-domain records through the real services.
    const { sale } = await createSalesService(cashier as SalesActor).checkout(GROCERY, {
      branchId: 'br-demo-grocery-main',
      lines: [{ productId: 'prod-g-rice-5', qty: 1 }],
      payment: { method: 'cash', amountTendered: 100000 },
    });
    const purchasing = createPurchasingService(owner);
    await purchasing.createOrder(GROCERY, {
      branchId: 'br-demo-grocery-main',
      supplierId: 'sup-g-addy',
      lines: [{ productId: 'prod-g-rice-5', orderedQty: 5, unitCost: 300 }],
    });
    await createSalesService(manager as SalesActor).createReturn(GROCERY, {
      saleId: sale.id,
      lines: [{ productId: 'prod-g-rice-5', qty: 1, reason: 'changed mind', resellable: true }],
      refundMethod: 'cash',
    });
    const queue = new OfflineQueue(getOfflineStore());
    await queue.enqueue({
      kind: 'sale',
      businessId: GROCERY,
      branchId: 'br-demo-grocery-main',
      payload: { items: [] },
      clientTransactionId: 'restore-cross-domain-tx',
    });

    expect(await count(DEMO_STORES.sales)).toBe(salesBefore + 1);
    expect(await count(DEMO_STORES.purchaseOrders)).toBe(ordersBefore + 1);
    expect(await count(DEMO_STORES.salesReturns)).toBe(returnsBefore + 1);

    await restoreAllDemoData(owner);

    expect(await count(DEMO_STORES.sales)).toBe(salesBefore);
    expect(await count(DEMO_STORES.purchaseOrders)).toBe(ordersBefore);
    expect(await count(DEMO_STORES.salesReturns)).toBe(returnsBefore);
    expect(await queue.list()).toHaveLength(0);
  });

  it('rejects non-owner roles before touching any data', async () => {
    await catalog.createProduct(GROCERY, {
      name: 'Forbidden Item',
      sku: 'FORBID-1',
      costPrice: 1,
      sellingPrice: 2,
      unit: 'piece',
      productType: 'standard',
      variants: [],
    });

    for (const actor of [admin, cashier, null]) {
      await expect(restoreAllDemoData(actor)).rejects.toBeInstanceOf(DemoRestoreError);
      await expect(restoreAllDemoData(actor)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }

    // Nothing was reset — the product still exists.
    const found = await catalog.listProducts(GROCERY, { q: 'Forbidden Item' });
    expect(found.total).toBe(1);
  });
});

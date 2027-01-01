import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DemoDatabase } from '../../../lib/demo/idb';
import { allCatalogSeeds } from './catalog.seed';
import { DemoCatalogError, DemoCatalogService } from './demo-catalog.service';
import type { ProductInput } from './catalog.types';

const GROCERY = 'biz-demo-grocery';
const FASHION = 'biz-demo-fashion';

const BRANCHES: Record<string, { branchId: string; branchName: string }[]> = {
  [GROCERY]: [
    { branchId: 'br-demo-grocery-main', branchName: 'Main Branch' },
    { branchId: 'br-demo-grocery-bole', branchName: 'Bole Branch' },
  ],
  [FASHION]: [
    { branchId: 'br-demo-fashion-main', branchName: 'Bole Branch' },
    { branchId: 'br-demo-fashion-merkato', branchName: 'Merkato Branch' },
  ],
  'biz-demo-pharmacy': [{ branchId: 'br-demo-pharmacy-main', branchName: 'Central Branch' }],
  'biz-demo-cosmetics': [
    { branchId: 'br-demo-cosmetics-main', branchName: 'Mexico Branch' },
    { branchId: 'br-demo-cosmetics-bole', branchName: 'Bole Branch' },
  ],
};

let dbCounter = 0;
let service: DemoCatalogService;
let dbName: string;

beforeEach(() => {
  dbName = `arp-catalog-test-${++dbCounter}`;
  const db = new DemoDatabase(undefined, dbName);
  service = new DemoCatalogService(db, async (businessId) => BRANCHES[businessId] ?? []);
});

function validInput(overrides: Partial<ProductInput> = {}): ProductInput {
  return {
    name: 'Test Product',
    sku: 'TEST-001',
    costPrice: 100,
    sellingPrice: 150,
    unit: 'piece',
    productType: 'standard',
    variants: [],
    ...overrides,
  };
}

describe('seeding', () => {
  it('seeds every demo business with products and categories', async () => {
    const seeds = allCatalogSeeds();
    for (const seed of seeds) {
      const businessId = seed.categories[0]?.businessId;
      expect(businessId).toBeTruthy();
      const page = await service.listProducts(businessId!, { pageSize: 50 });
      expect(page.total).toBe(seed.products.length);
      const cats = await service.listCategories(businessId!);
      expect(cats.length).toBe(seed.categories.length);
    }
  });

  it('never mixes records across businesses', async () => {
    const grocery = await service.listProducts(GROCERY, { pageSize: 50 });
    const fashion = await service.listProducts(FASHION, { pageSize: 50 });
    expect(grocery.items.every((p) => p.businessId === GROCERY)).toBe(true);
    expect(fashion.items.every((p) => p.businessId === FASHION)).toBe(true);
    // Same SKU space is per-business: fashion SKUs must not appear in grocery.
    const grocerySkus = new Set(grocery.items.map((p) => p.sku));
    expect(fashion.items.some((p) => grocerySkus.has(p.sku))).toBe(false);
  });
});

describe('listProducts query', () => {
  it('searches by name and SKU', async () => {
    const byName = await service.listProducts(GROCERY, { q: 'teff' });
    expect(byName.total).toBeGreaterThanOrEqual(2);
    expect(byName.items.every((p) => p.name.toLowerCase().includes('teff'))).toBe(true);

    const bySku = await service.listProducts(GROCERY, { q: 'GR-RICE' });
    expect(bySku.items.map((p) => p.sku)).toContain('GR-RICE-5KG');

    const bySkuFragment = await service.listProducts(GROCERY, { q: 'TEFF-1KG' });
    expect(bySkuFragment.items.map((p) => p.sku)).toContain('GR-TEFF-1KG');
  });

  it('filters by category and status', async () => {
    const staples = await service.listProducts(GROCERY, { categoryId: 'cat-g-staples' });
    expect(staples.items.every((p) => p.categoryId === 'cat-g-staples')).toBe(true);
    expect(staples.total).toBeGreaterThan(0);

    const archived = await service.listProducts(GROCERY, { status: 'archived' });
    expect(archived.items.every((p) => p.status === 'archived')).toBe(true);
  });

  it('sorts and paginates', async () => {
    const page1 = await service.listProducts(GROCERY, { sort: 'name', page: 1, pageSize: 5 });
    const page2 = await service.listProducts(GROCERY, { sort: 'name', page: 2, pageSize: 5 });
    expect(page1.items).toHaveLength(5);
    expect(page2.items.length).toBeGreaterThan(0);
    expect(page1.items[0]!.id).not.toBe(page2.items[0]!.id);

    const desc = await service.listProducts(GROCERY, { sort: '-price', pageSize: 50 });
    const prices = desc.items.map((p) => p.sellingPrice);
    expect([...prices].sort((a, b) => b - a)).toEqual(prices);
  });
});

describe('mutations', () => {
  it('creates a product that persists across service instances', async () => {
    const created = await service.createProduct(GROCERY, validInput({ name: 'Adae Honey 500g' }));
    expect(created.id).toMatch(/^prod-demo-/);
    expect(created.businessId).toBe(GROCERY);
    expect(created.status).toBe('active');
    expect(created.stockByBranch.map((s) => s.branchId)).toEqual([
      'br-demo-grocery-main',
      'br-demo-grocery-bole',
    ]);

    // A new service on the same DB sees the record — refresh durability.
    const reopened = new DemoCatalogService(new DemoDatabase(undefined, dbName), async () => []);
    const found = await reopened.getProduct(GROCERY, created.id);
    expect(found?.name).toBe('Adae Honey 500g');
  });

  it('rejects duplicate SKUs within the same business only', async () => {
    await expect(
      service.createProduct(GROCERY, validInput({ sku: 'GR-TEFF-1KG' })),
    ).rejects.toThrow(DemoCatalogError);
    // Same SKU in a different business is allowed.
    const ok = await service.createProduct(FASHION, validInput({ sku: 'GR-TEFF-1KG' }));
    expect(ok.businessId).toBe(FASHION);
  });

  it('rejects invalid prices', async () => {
    await expect(service.createProduct(GROCERY, validInput({ sellingPrice: -5 }))).rejects.toThrow(
      DemoCatalogError,
    );
    await expect(service.createProduct(GROCERY, validInput({ name: '   ' }))).rejects.toThrow(
      DemoCatalogError,
    );
  });

  it('updates a product and bumps updatedAt', async () => {
    const page = await service.listProducts(GROCERY, { q: 'teff', pageSize: 10 });
    const target = page.items.find((p) => p.sku === 'GR-TEFF-1KG')!;
    const updated = await service.updateProduct(GROCERY, target.id, {
      ...validInput({
        name: 'Teff (ዳጉሳ) 1kg — premium',
        sku: target.sku,
        costPrice: 65,
        sellingPrice: 90,
      }),
      variants: [],
    });
    expect(updated.name).toContain('premium');
    expect(updated.sellingPrice).toBe(90);
    expect(updated.updatedAt >= target.updatedAt).toBe(true);
  });

  it('archives and restores without deleting history', async () => {
    const created = await service.createProduct(GROCERY, validInput());
    const archived = await service.setProductStatus(GROCERY, created.id, 'archived');
    expect(archived.status).toBe('archived');
    expect(archived.archivedAt).toBeTruthy();

    // Still retrievable — archive is not delete.
    const stillThere = await service.getProduct(GROCERY, created.id);
    expect(stillThere?.status).toBe('archived');

    const restored = await service.setProductStatus(GROCERY, created.id, 'active');
    expect(restored.status).toBe('active');
    expect(restored.archivedAt).toBeUndefined();
  });

  it('hides other businesses products from getProduct', async () => {
    const fashion = await service.listProducts(FASHION, { pageSize: 1 });
    const foreign = fashion.items[0]!;
    expect(await service.getProduct(GROCERY, foreign.id)).toBeNull();
  });
});

describe('categories', () => {
  it('creates, lists and archives categories', async () => {
    const created = await service.createCategory(GROCERY, { name: 'Organic Foods' });
    expect(created.businessId).toBe(GROCERY);
    expect(created.slug).toBe('organic-foods');

    const cats = await service.listCategories(GROCERY);
    expect(cats.some((c) => c.id === created.id)).toBe(true);

    await service.setCategoryArchived(GROCERY, created.id, true);
    const after = await service.listCategories(GROCERY);
    expect(after.find((c) => c.id === created.id)?.status).toBe('archived');
  });

  it('distinguishes omitted parentId from explicit null on update', async () => {
    const parent = await service.createCategory(GROCERY, { name: 'Parent Cat' });
    const child = await service.createCategory(GROCERY, {
      name: 'Child Cat',
      parentId: parent.id,
    });
    expect(child.parentId).toBe(parent.id);

    // Omitted parentId leaves the parent unchanged.
    const unchanged = await service.updateCategory(GROCERY, child.id, {
      name: 'Child Cat',
    });
    expect(unchanged.parentId).toBe(parent.id);

    // Explicit null clears the parent.
    const cleared = await service.updateCategory(GROCERY, child.id, {
      name: 'Child Cat',
      parentId: null,
    });
    expect(cleared.parentId).toBeUndefined();
  });
});

describe('summary', () => {
  it('derives metrics from actual data', async () => {
    const summary = await service.getSummary(GROCERY);
    const seeds = allCatalogSeeds().find((s) =>
      s.categories.some((c) => c.businessId === GROCERY),
    )!;
    expect(summary.totalProducts).toBe(seeds.products.length);
    expect(summary.activeProducts + summary.draftProducts + summary.archivedProducts).toBe(
      summary.totalProducts,
    );
    expect(summary.outOfStockProducts).toBeGreaterThan(0);
    expect(summary.totalCategories).toBeGreaterThan(0);
  });
});

describe('resetDemoData', () => {
  it('restores seed state after mutations', async () => {
    const before = await service.getSummary(GROCERY);
    await service.createProduct(GROCERY, validInput({ name: 'Temporary Item' }));
    const grown = await service.getSummary(GROCERY);
    expect(grown.totalProducts).toBe(before.totalProducts + 1);

    await service.resetDemoData();
    const after = await service.getSummary(GROCERY);
    expect(after.totalProducts).toBe(before.totalProducts);

    const page = await service.listProducts(GROCERY, { q: 'Temporary Item' });
    expect(page.total).toBe(0);
  });
});

describe('stock balance initialization', () => {
  const READ_ACTOR = {
    userId: 'u',
    displayName: 'Reader',
    permissions: ['inventory.manage'],
    branchIds: [],
  };

  it('creates zero-stock balances for every branch on product create', async () => {
    const { DemoInventoryService } = await import('../../inventory/api/demo-inventory.service');
    const inv = new DemoInventoryService(new DemoDatabase(undefined, dbName), READ_ACTOR);

    const created = await service.createProduct(GROCERY, validInput({ name: 'Balance Test' }));
    const page = await inv.listBalances(GROCERY, { q: 'Balance Test', pageSize: 50 });
    const rows = page.items.filter((b) => b.productId === created.id);
    expect(rows.map((r) => r.branchId).sort()).toEqual([
      'br-demo-grocery-bole',
      'br-demo-grocery-main',
    ]);
    for (const r of rows) {
      expect(r.onHand).toBe(0);
      expect(r.reserved).toBe(0);
      expect(r.quarantined).toBe(0);
      expect(r.variantId).toBeUndefined();
    }
  });

  it('creates per-variant balances and is idempotent across updates', async () => {
    const { DemoInventoryService } = await import('../../inventory/api/demo-inventory.service');
    const inv = new DemoInventoryService(new DemoDatabase(undefined, dbName), READ_ACTOR);

    const created = await service.createProduct(
      GROCERY,
      validInput({
        name: 'Variant Product',
        variants: [
          { sku: 'VP-S', name: 'Small' },
          { sku: 'VP-L', name: 'Large' },
        ],
      }),
    );
    const variantIds = created.variants.map((v) => v.id);
    expect(variantIds).toHaveLength(2);

    const page = await inv.listBalances(GROCERY, { q: 'Variant Product', pageSize: 50 });
    const rows = page.items.filter((b) => b.productId === created.id);
    // 2 base (one per branch) + 2 variants × 2 branches = 6 balances.
    expect(rows).toHaveLength(6);
    expect(new Set(rows.filter((r) => r.variantId).map((r) => r.variantId))).toEqual(
      new Set(variantIds),
    );

    // Re-saving the product must not duplicate or overwrite balances.
    const updated = await service.updateProduct(GROCERY, created.id, {
      ...validInput({ name: 'Variant Product Renamed' }),
      variants: created.variants.map((v) => ({ id: v.id, sku: v.sku, name: v.name })),
    });
    expect(updated.id).toBe(created.id);
    const again = await inv.listBalances(GROCERY, { q: 'Variant Product', pageSize: 50 });
    expect(again.items.filter((b) => b.productId === created.id)).toHaveLength(6);
  });
});

describe('industry category seeding', () => {
  it('seeds the standard industry tree for a user-created demo business', async () => {
    const biz = 'biz-test-pharmacy-seed';
    window.localStorage.removeItem('arp.demo.businesses.v1');
    const { registerDemoBusiness } = await import('../../dashboard/api/demo-business-registry');
    registerDemoBusiness({
      businessId: biz,
      businessName: 'Test Pharmacy',
      industry: 'pharmacy',
      branchId: 'br-test-main',
      branchName: 'Main',
      createdAt: new Date().toISOString(),
    });

    const cats = await service.listCategories(biz);
    expect(cats.length).toBeGreaterThan(15);
    // Children resolve their parent (two-level tree like the API seed).
    const child = cats.find((c) => c.name === 'Cough & Throat');
    const parent = cats.find((c) => c.name === 'Cold, Flu & Allergy');
    expect(child?.parentId).toBe(parent?.id);
    // Top-level seeds carry the stable industry key as slug.
    expect(cats.find((c) => c.name === 'Pain Relief & Analgesics')?.slug).toBe('analgesics');

    // Idempotent — a second listing returns the same set, no duplicates.
    const again = await service.listCategories(biz);
    expect(again.length).toBe(cats.length);
    window.localStorage.removeItem('arp.demo.businesses.v1');
  });

  it('keeps user-created categories and never re-seeds over them', async () => {
    const biz = 'biz-test-grocery-seed';
    window.localStorage.removeItem('arp.demo.businesses.v1');
    const { registerDemoBusiness } = await import('../../dashboard/api/demo-business-registry');
    registerDemoBusiness({
      businessId: biz,
      businessName: 'Test Grocery',
      industry: 'grocery',
      branchId: 'br-test-main',
      branchName: 'Main',
      createdAt: new Date().toISOString(),
    });

    const seeded = await service.listCategories(biz);
    const custom = await service.createCategory(biz, { name: 'My Special Aisle' });
    const after = await service.listCategories(biz);
    expect(after.length).toBe(seeded.length + 1);
    expect(after.some((c) => c.id === custom.id)).toBe(true);
    window.localStorage.removeItem('arp.demo.businesses.v1');
  });
});

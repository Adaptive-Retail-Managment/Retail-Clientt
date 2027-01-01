import {
  DEMO_ENVIRONMENT,
  DEMO_STORES,
  getDemoDatabase,
  type DemoDatabase,
} from '../../../lib/demo/idb';
import type { BusinessBranch } from '../../dashboard/api/business-context.service';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import {
  DemoInventoryService,
  type InventoryActor,
} from '../../inventory/api/demo-inventory.service';
import type { StockBalance } from '../../inventory/api/inventory.types';
import { allCatalogSeeds } from './catalog.seed';
import { industryCategoriesFor } from './industry-categories';
import { industryProductsFor } from './industry-products';
import type { IndustryProductSeed } from './industry-products';
import { searchProductTemplates } from './product-catalog';
import {
  ATTRIBUTE_FIELD_KEYS,
  ATTRIBUTE_LABELS,
  ATTRIBUTE_MULTI_SELECT_KEYS,
  ATTRIBUTE_OPTIONS,
  ATTRIBUTE_PRODUCT_TYPE_KEYS,
  productTypeOptionsFor,
  unitOptionsFor,
} from './product-options';
import { DEMO_BRAND_REFERENCES } from './brand-reference';
import type { CatalogService } from './catalog.service';
import type {
  AttributeDefRef,
  BrandReference,
  BranchStock,
  CatalogPage,
  CatalogQuery,
  CatalogStockStatus,
  CatalogSummary,
  CategoryInput,
  Product,
  ProductCategory,
  ProductInput,
  ProductStatus,
  ProductTemplateRef,
  ProductTypeOption,
  ProductVariant,
  UnitRef,
} from './catalog.types';

const META_SEED_KEY = 'catalog.seedVersion';
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

/** Read-only actor for the internal stock overlay — never used for writes. */
const SYSTEM_INVENTORY_ACTOR: InventoryActor = {
  userId: 'system',
  displayName: 'System',
  permissions: ['inventory.manage', 'inventory.records', 'inventory.physical'],
  branchIds: [],
};

export class DemoCatalogError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_FOUND' | 'VALIDATION' | 'DUPLICATE_SKU' | 'DEMO_ONLY',
  ) {
    super(message);
    this.name = 'DemoCatalogError';
  }
}

type BranchResolver = (businessId: string) => Promise<BusinessBranch[]>;

/**
 * IndexedDB-backed CatalogService — the demo implementation.
 *
 * All records live in the `arp-demo-data` database, namespaced by
 * `businessId`, and are seeded from catalog.seed.ts on first use. Writes
 * (create/update/archive) persist across refresh; `resetDemoData()` restores
 * the seed fixtures. Filtering/sorting/pagination happen in memory because
 * demo volumes are small — the same CatalogQuery maps cleanly onto API query
 * params when ApiCatalogService replaces this class.
 */
export class DemoCatalogService implements CatalogService {
  private readonly db: DemoDatabase;
  private readonly resolveBranches: BranchResolver;
  private readonly inventory: DemoInventoryService;
  private seeded: Promise<void> | null = null;

  constructor(db: DemoDatabase = getDemoDatabase(), resolveBranches?: BranchResolver) {
    this.db = db;
    // Shares the same DemoDatabase so the stock overlay reads the exact
    // balances the inventory service writes. System actor = read-only usage.
    this.inventory = new DemoInventoryService(db, SYSTEM_INVENTORY_ACTOR);
    this.resolveBranches =
      resolveBranches ??
      (async (businessId) => {
        const profile = await defaultBusinessContextService.getContext(businessId);
        return profile.branches;
      });
  }

  /** Seed on first use; re-seed when DEMO_ENVIRONMENT.seedVersion changes. */
  private ensureSeeded(): Promise<void> {
    this.seeded ??= this.db
      .getMeta<number>(META_SEED_KEY)
      .then(async (version) => {
        if (version === DEMO_ENVIRONMENT.seedVersion) return;
        await this.reseed();
      })
      .catch((error) => {
        this.seeded = null;
        throw error;
      });
    return this.seeded;
  }

  private async reseed(): Promise<void> {
    // Scoped reset: only catalog stores — inventory balances/movements and
    // other domains' data must survive a catalog reseed.
    await this.db.clearStores([DEMO_STORES.products, DEMO_STORES.categories]);
    const seeds = allCatalogSeeds();
    await this.db.bulkPut(
      DEMO_STORES.categories,
      seeds.flatMap((s) => s.categories),
    );
    await this.db.bulkPut(
      DEMO_STORES.products,
      seeds.flatMap((s) => s.products),
    );
    await this.db.setMeta(META_SEED_KEY, DEMO_ENVIRONMENT.seedVersion);
  }

  async resetDemoData(): Promise<void> {
    await this.reseed();
    this.seeded = Promise.resolve();
  }

  // -- Products -----------------------------------------------------------

  async listProducts(businessId: string, query: CatalogQuery = {}): Promise<CatalogPage> {
    await this.ensureSeeded();
    const all = await this.db.getAll<Product>(DEMO_STORES.products, businessId);
    const filtered = this.applyQuery(all, query);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
    const start = (page - 1) * pageSize;
    const items = await this.overlayStock(businessId, filtered.slice(start, start + pageSize));
    return {
      items,
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async getProduct(businessId: string, productId: string): Promise<Product | null> {
    await this.ensureSeeded();
    const product = await this.db.get<Product>(DEMO_STORES.products, productId);
    // Tenant guard: a product from another business is invisible.
    if (!product || product.businessId !== businessId) return null;
    const overlaid = (await this.overlayStock(businessId, [product]))[0]!;
    return overlaid;
  }

  async createProduct(businessId: string, input: ProductInput): Promise<Product> {
    await this.ensureSeeded();
    this.validateInput(input);
    await this.assertSkuUnique(businessId, input.sku);
    const branches = await this.resolveBranches(businessId);
    await this.resolveVariantSkus(businessId, input.sku, input.variants);
    const now = new Date().toISOString();
    const product: Product = {
      id: `prod-demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      businessId,
      industry: (await this.industryFor(businessId)) ?? 'grocery',
      status: 'active',
      currency: 'ETB',
      images: [],
      stockByBranch: branches.map((b) => ({ branchId: b.branchId, onHand: 0 })),
      createdAt: now,
      updatedAt: now,
      ...this.inputToFields(input),
      variants: input.variants.map((v) => this.variantFromInput(v, branches)),
    };
    await this.db.put(DEMO_STORES.products, product);
    // Zero-stock balances per branch (base + variants) so the product is
    // visible in inventory and POS stock checks immediately.
    await this.inventory.ensureBalancesForProduct(businessId, product);
    const overlaid = (await this.overlayStock(businessId, [product]))[0]!;
    return overlaid;
  }

  async updateProduct(
    businessId: string,
    productId: string,
    input: ProductInput,
  ): Promise<Product> {
    await this.ensureSeeded();
    this.validateInput(input);
    const existing = await this.getProduct(businessId, productId);
    if (!existing) throw new DemoCatalogError('Product not found', 'NOT_FOUND');
    if (existing.sku !== input.sku) await this.assertSkuUnique(businessId, input.sku, productId);

    const branches = await this.resolveBranches(businessId);
    await this.resolveVariantSkus(businessId, input.sku, input.variants, productId);
    const previousVariants = new Map(existing.variants.map((v) => [v.id, v]));
    const updated: Product = {
      ...existing,
      ...this.inputToFields(input),
      variants: input.variants.map((v) => {
        const prev = v.id ? previousVariants.get(v.id) : undefined;
        return this.variantFromInput(v, branches, prev);
      }),
      updatedAt: new Date().toISOString(),
    };
    // Variants omitted from the payload are archived (never deleted) —
    // mirrors the API, which keeps balances/sales history intact.
    const keptIds = new Set(updated.variants.map((v) => v.id));
    const now = new Date().toISOString();
    updated.variants = [
      ...updated.variants,
      ...existing.variants
        .filter((v) => !keptIds.has(v.id))
        .map((v) => ({ ...v, status: 'archived' as const, archivedAt: v.archivedAt ?? now })),
    ];
    await this.db.put(DEMO_STORES.products, updated);
    // New variants/branches may need zero-stock balances initialized.
    await this.inventory.ensureBalancesForProduct(businessId, updated);
    const overlaid = (await this.overlayStock(businessId, [updated]))[0]!;
    return overlaid;
  }

  async setProductStatus(
    businessId: string,
    productId: string,
    status: Exclude<ProductStatus, 'draft'>,
  ): Promise<Product> {
    await this.ensureSeeded();
    const existing = await this.getProduct(businessId, productId);
    if (!existing) throw new DemoCatalogError('Product not found', 'NOT_FOUND');
    const updated: Product = {
      ...existing,
      status,
      archivedAt: status === 'archived' ? new Date().toISOString() : undefined,
      updatedAt: new Date().toISOString(),
    };
    await this.db.put(DEMO_STORES.products, updated);
    const overlaid = (await this.overlayStock(businessId, [updated]))[0]!;
    return overlaid;
  }

  // -- Categories ---------------------------------------------------------

  async listCategories(businessId: string): Promise<ProductCategory[]> {
    await this.ensureSeeded();
    let all = await this.db.getAll<ProductCategory>(DEMO_STORES.categories, businessId);
    // Businesses created in demo mode (unlike the four seeded demo
    // businesses) start with no categories — give them the standard
    // industry tree on first access, mirroring API onboarding seeding.
    if (all.length === 0) {
      all = await this.seedIndustryCategories(businessId);
    }
    return all.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  /**
   * Insert the industry's standard category tree for a business that has
   * none. Two passes so children resolve parentId — same shape as the
   * backend IndustrySeedService. Idempotent: deterministic ids and `put`,
   * and it only runs while the business has zero categories.
   */
  private async seedIndustryCategories(businessId: string): Promise<ProductCategory[]> {
    const industry = await this.industryFor(businessId);
    const seeds = industryCategoriesFor(industry);
    if (seeds.length === 0) return [];
    const byKey = new Map<string, ProductCategory>();
    const created: ProductCategory[] = [];
    for (const pass of [false, true]) {
      for (const seed of seeds.filter((s) => Boolean(s.parentKey) === pass)) {
        const category: ProductCategory = {
          id: `cat-demo-seed-${businessId}-${seed.key}`,
          businessId,
          parentId: seed.parentKey ? byKey.get(seed.parentKey)?.id : undefined,
          name: seed.name,
          slug: seed.key,
          sortOrder: seed.sortOrder,
          status: 'active',
        };
        await this.db.put(DEMO_STORES.categories, category);
        byKey.set(seed.key, category);
        created.push(category);
      }
    }
    return created;
  }

  async listBrands(businessId: string): Promise<string[]> {
    await this.ensureSeeded();
    const all = await this.db.getAll<Product>(DEMO_STORES.products, businessId);
    const brands = new Set<string>();
    for (const p of all) {
      const b = p.brand?.trim();
      if (b) brands.add(b);
    }
    return [...brands].sort((a, b) => a.localeCompare(b));
  }

  /** Demo brands materialize on the product that uses them — return the name. */
  async createBrand(_businessId: string, name: string): Promise<string> {
    return name.trim();
  }

  async listTemplates(businessId: string): Promise<ProductTemplateRef[]> {
    const industry = (await this.industryFor(businessId)) ?? 'grocery';
    return searchProductTemplates(industry).map((tpl) => ({
      id: tpl.id,
      key: tpl.id,
      name: tpl.name,
      productType: 'standard',
      unitCode: tpl.unit ? tpl.unit.toUpperCase() : undefined,
      categoryKey: tpl.categoryHint
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
      typeKey: tpl.typeKey,
      attributes: tpl.attributes,
    }));
  }

  async listProductTypes(businessId: string): Promise<ProductTypeOption[]> {
    const industry = (await this.industryFor(businessId)) ?? 'grocery';
    return productTypeOptionsFor(industry).map((t) => ({
      key: t.value,
      name: t.label,
      sortOrder: undefined,
    }));
  }

  async listBrandReferences(businessId: string, query?: string): Promise<BrandReference[]> {
    const industry = (await this.industryFor(businessId)) ?? 'grocery';
    const q = query?.trim().toLowerCase();
    return DEMO_BRAND_REFERENCES[industry]
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) =>
        a.isPopular === b.isPopular ? a.name.localeCompare(b.name) : a.isPopular ? -1 : 1,
      );
  }

  async listUnits(businessId: string): Promise<UnitRef[]> {
    const industry = (await this.industryFor(businessId)) ?? 'grocery';
    return unitOptionsFor(industry).map((u) => ({
      id: u.value,
      code: u.value.toUpperCase(),
      name: u.label,
      kind: 'COUNT',
    }));
  }

  /** Demo attribute definitions mirror the seeded per-industry vocabulary. */
  async listAttributeDefinitions(businessId: string): Promise<AttributeDefRef[]> {
    const industry = (await this.industryFor(businessId)) ?? 'grocery';
    const multiKeys = new Set(ATTRIBUTE_MULTI_SELECT_KEYS[industry]);
    const typeKeys = ATTRIBUTE_PRODUCT_TYPE_KEYS[industry];
    return ATTRIBUTE_FIELD_KEYS[industry].map((key, i) => {
      const vocab = ATTRIBUTE_OPTIONS[industry][key];
      const isSelect = vocab !== undefined && vocab.length > 0;
      return {
        id: `demo-attr-${industry}-${key}`,
        key,
        label: ATTRIBUTE_LABELS[key] ?? key,
        dataType: !isSelect
          ? ('TEXT' as const)
          : multiKeys.has(key)
            ? ('MULTI_SELECT' as const)
            : ('SELECT' as const),
        isVariantAxis: ['size', 'color', 'shade'].includes(key),
        isRequired: false,
        options: isSelect ? vocab : undefined,
        productTypeKeys: typeKeys[key],
        sortOrder: i + 1,
      };
    });
  }

  /** Industry-specific product name references. */
  async listProductReferences(businessId: string): Promise<IndustryProductSeed[]> {
    const industry = (await this.industryFor(businessId)) ?? 'grocery';
    return industryProductsFor(industry);
  }

  async createCategory(businessId: string, input: CategoryInput): Promise<ProductCategory> {
    await this.ensureSeeded();
    const name = input.name.trim();
    if (!name) throw new DemoCatalogError('Category name is required', 'VALIDATION');
    const existing = await this.listCategories(businessId);
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new DemoCatalogError('A category with this name already exists', 'DUPLICATE_SKU');
    }
    const category: ProductCategory = {
      id: `cat-demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      businessId,
      parentId: input.parentId ?? undefined,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      sortOrder: input.sortOrder ?? existing.length + 1,
      status: 'active',
    };
    await this.db.put(DEMO_STORES.categories, category);
    return category;
  }

  async updateCategory(
    businessId: string,
    categoryId: string,
    input: CategoryInput,
  ): Promise<ProductCategory> {
    await this.ensureSeeded();
    const category = await this.db.get<ProductCategory>(DEMO_STORES.categories, categoryId);
    if (!category || category.businessId !== businessId) {
      throw new DemoCatalogError('Category not found', 'NOT_FOUND');
    }
    const name = input.name.trim();
    if (!name) throw new DemoCatalogError('Category name is required', 'VALIDATION');
    const siblings = (await this.listCategories(businessId)).filter(
      (c) => c.id !== categoryId,
    );
    if (siblings.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new DemoCatalogError('A category with this name already exists', 'DUPLICATE_SKU');
    }
    const updated: ProductCategory = {
      ...category,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      // undefined = keep existing parent; null = explicitly clear it.
      parentId:
        input.parentId === undefined ? category.parentId : (input.parentId ?? undefined),
      sortOrder: input.sortOrder ?? category.sortOrder,
    };
    await this.db.put(DEMO_STORES.categories, updated);
    return updated;
  }

  async setCategoryArchived(
    businessId: string,
    categoryId: string,
    archived: boolean,
  ): Promise<void> {
    await this.ensureSeeded();
    const category = await this.db.get<ProductCategory>(DEMO_STORES.categories, categoryId);
    if (!category || category.businessId !== businessId) {
      throw new DemoCatalogError('Category not found', 'NOT_FOUND');
    }
    await this.db.put(DEMO_STORES.categories, {
      ...category,
      status: archived ? 'archived' : 'active',
      archivedAt: archived ? new Date().toISOString() : undefined,
    });
  }

  // -- Summary ------------------------------------------------------------

  async getSummary(businessId: string): Promise<CatalogSummary> {
    await this.ensureSeeded();
    const [rawProducts, categories] = await Promise.all([
      this.db.getAll<Product>(DEMO_STORES.products, businessId),
      this.db.getAll<ProductCategory>(DEMO_STORES.categories, businessId),
    ]);
    const products = await this.overlayStock(businessId, rawProducts);
    const stockOf = (p: Product) => totalOnHand(p);
    return {
      totalProducts: products.length,
      activeProducts: products.filter((p) => p.status === 'active').length,
      draftProducts: products.filter((p) => p.status === 'draft').length,
      archivedProducts: products.filter((p) => p.status === 'archived').length,
      lowStockProducts: products.filter(
        (p) => p.status === 'active' && stockOf(p) > 0 && stockOf(p) <= reorderLevelOf(p),
      ).length,
      outOfStockProducts: products.filter((p) => p.status === 'active' && stockOf(p) === 0).length,
      totalCategories: categories.filter((c) => c.status === 'active').length,
    };
  }

  // -- internals ----------------------------------------------------------

  /**
   * Rewrite products' stockByBranch from authoritative inventory balances.
   * Returns the input untouched when inventory has no data for the business
   * (e.g. inventory not yet seeded or a catalog-only test database).
   */
  private async overlayStock(businessId: string, products: Product[]): Promise<Product[]> {
    if (products.length === 0) return products;
    let balances: StockBalance[];
    try {
      balances = await this.inventory.allBalances(businessId);
    } catch {
      return products;
    }
    if (balances.length === 0) return products;
    const byProduct = new Map<string, StockBalance[]>();
    for (const b of balances) {
      const arr = byProduct.get(b.productId) ?? [];
      arr.push(b);
      byProduct.set(b.productId, arr);
    }
    return products.map((p) => {
      const rows = byProduct.get(p.id);
      return rows ? overlayProductStock(p, rows) : p;
    });
  }

  private applyQuery(products: Product[], query: CatalogQuery): Product[] {
    let result = products;

    const q = query.q?.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
      );
    }
    if (query.categoryId) {
      result = result.filter((p) => p.categoryId === query.categoryId);
    }
    if (query.status && query.status !== 'all') {
      result = result.filter((p) => p.status === query.status);
    }
    if (query.productTypeKey) {
      result = result.filter((p) => p.productTypeKey === query.productTypeKey);
    }
    if (query.stockStatus && query.stockStatus !== 'all') {
      result = result.filter((p) => catalogStockStatusOf(p, query.branchId) === query.stockStatus);
    }

    const dir = query.sort?.startsWith('-') ? -1 : 1;
    const sortKey = (query.sort ?? 'name').replace(/^-/, '');
    result = [...result].sort((a, b) => compareProducts(a, b, sortKey) * dir);
    return result;
  }

  private validateInput(input: ProductInput): void {
    if (!input.name.trim()) {
      throw new DemoCatalogError('Product name is required', 'VALIDATION');
    }
    if (!input.sku.trim()) {
      throw new DemoCatalogError('SKU is required', 'VALIDATION');
    }
    if (!Number.isFinite(input.costPrice) || input.costPrice < 0) {
      throw new DemoCatalogError('Cost price must be a non-negative number', 'VALIDATION');
    }
    if (!Number.isFinite(input.sellingPrice) || input.sellingPrice < 0) {
      throw new DemoCatalogError('Selling price must be a non-negative number', 'VALIDATION');
    }
    if (
      input.compareAtPrice !== undefined &&
      (!Number.isFinite(input.compareAtPrice) || input.compareAtPrice < 0)
    ) {
      throw new DemoCatalogError('Compare-at price must be a non-negative number', 'VALIDATION');
    }
    if (input.shelfLifeDays !== undefined && input.shelfLifeDays < 0) {
      throw new DemoCatalogError('Shelf life must be non-negative', 'VALIDATION');
    }
  }

  private async assertSkuUnique(
    businessId: string,
    sku: string,
    excludeId?: string,
  ): Promise<void> {
    const all = await this.db.getAll<Product>(DEMO_STORES.products, businessId);
    const clash = all.find(
      (p) => p.sku.toLowerCase() === sku.trim().toLowerCase() && p.id !== excludeId,
    );
    if (clash) throw new DemoCatalogError(`SKU "${sku}" is already in use`, 'DUPLICATE_SKU');
  }

  private async industryFor(businessId: string): Promise<Product['industry'] | null> {
    try {
      const profile = await defaultBusinessContextService.getContext(businessId);
      return profile.industry;
    } catch {
      return null;
    }
  }

  private inputToFields(input: ProductInput) {
    return {
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      sku: input.sku.trim(),

      categoryId: input.categoryId || undefined,
      brand: input.brand?.trim() || undefined,
      productType: input.productType,
      productTypeKey: input.productTypeKey,
      costPrice: input.costPrice,
      sellingPrice: input.sellingPrice,
      compareAtPrice: input.compareAtPrice,
      unit: input.unit.trim() || 'piece',
      isPerishable: input.isPerishable,
      shelfLifeDays: input.shelfLifeDays,
      reorderLevel: input.reorderLevel,
      attributes: input.attributes,
    };
  }

  /**
   * Mirrors the API contract: fills missing variant SKUs with unique
   * generated values and rejects SKUs already used by another product or
   * variant in the business. A kept variant may retain its own SKU.
   */
  private async resolveVariantSkus(
    businessId: string,
    productSku: string,
    variants: ProductVariantInputT[],
    excludeProductId?: string,
  ): Promise<void> {
    if (variants.length === 0) return;
    const products = await this.db.getAll<Product>(DEMO_STORES.products, businessId);
    const allSkus = new Set<string>();
    const ownVariantSkuOwner = new Map<string, string>();
    for (const p of products) {
      allSkus.add(p.sku);
      for (const v of p.variants) {
        allSkus.add(v.sku);
        if (p.id === excludeProductId) ownVariantSkuOwner.set(v.sku, v.id);
      }
    }
    const taken = new Set<string>();
    for (const v of variants) {
      const sku = v.sku?.trim();
      if (sku) {
        const own = ownVariantSkuOwner.get(sku);
        const isOwnKept = own !== undefined && v.id === own;
        if ((allSkus.has(sku) && !isOwnKept) || taken.has(sku) || sku === productSku) {
          throw new DemoCatalogError(`SKU '${sku}' is already in use`, 'DUPLICATE_SKU');
        }
        v.sku = sku;
        taken.add(sku);
        continue;
      }
      const base = `${productSku}-${slugify(v.name || 'variant')}`.slice(0, 80);
      let candidate = base;
      let suffix = 2;
      while (candidate === productSku || taken.has(candidate) || allSkus.has(candidate)) {
        candidate = `${base}-${suffix}`.slice(0, 80);
        suffix += 1;
      }
      v.sku = candidate;
      taken.add(candidate);
    }
  }

  private variantFromInput(
    input: ProductVariantInputT,
    branches: BusinessBranch[],
    previous?: ProductVariant,
  ): ProductVariant {
    const stockByBranch: BranchStock[] =
      previous?.stockByBranch ?? branches.map((b) => ({ branchId: b.branchId, onHand: 0 }));
    const status = input.status ?? previous?.status ?? 'active';
    return {
      id:
        input.id ?? `var-demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      sku: (input.sku ?? '').trim(),
      name: input.name.trim(),
      status,
      archivedAt:
        status === 'archived' ? (previous?.archivedAt ?? new Date().toISOString()) : undefined,
      unit: input.unit?.trim() || undefined,
      attributes: input.attributes,
      costPrice: input.costPrice,
      sellingPrice: input.sellingPrice,
      stockByBranch,
    };
  }
}

type ProductVariantInputT = ProductInput['variants'][number];

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'variant'
  );
}

function reorderLevelOf(p: Product): number {
  return p.reorderLevel ?? 5;
}

/** Total units on hand across all branches. */
export function totalOnHand(p: Pick<Product, 'stockByBranch'>): number {
  return p.stockByBranch.reduce((sum, s) => sum + s.onHand, 0);
}

/** On-hand units at one branch (0 when the branch has no stock row). */
export function stockAtBranch(
  p: Pick<Product, 'stockByBranch'>,
  branchId: string | null | undefined,
): number {
  if (!branchId) return totalOnHand(p);
  return p.stockByBranch.find((s) => s.branchId === branchId)?.onHand ?? 0;
}

export function isOutOfStock(p: Product, branchId?: string | null): boolean {
  return stockAtBranch(p, branchId) === 0;
}

export function isLowStock(p: Product, branchId?: string | null): boolean {
  const qty = stockAtBranch(p, branchId);
  return qty > 0 && qty <= (p.reorderLevel ?? 5);
}

/** Available units at one branch (on-hand minus reservations), or across all
 * branches when no branch is selected. */
export function availableAtBranch(
  p: Pick<Product, 'stockByBranch'>,
  branchId?: string | null,
): number {
  const rows = branchId ? p.stockByBranch.filter((s) => s.branchId === branchId) : p.stockByBranch;
  return rows.reduce((sum, s) => sum + Math.max(0, s.onHand - (s.reserved ?? 0)), 0);
}

/** Catalog-level stock bucket used by the catalogue viewer filters. */
export function catalogStockStatusOf(
  p: Pick<Product, 'stockByBranch' | 'reorderLevel'>,
  branchId?: string | null,
): CatalogStockStatus {
  const available = availableAtBranch(p, branchId);
  if (available <= 0) return 'out_of_stock';
  if (available <= (p.reorderLevel ?? 5)) return 'low_stock';
  return 'in_stock';
}

// -- Stock overlay ---------------------------------------------------------
//
// Inventory balances are the single authority for stock quantities. The
// catalog's embedded `stockByBranch` values are seed/opening figures only;
// every read path rewrites them from StockBalance rows so catalog badges,
// detail pages and summaries always reflect live inventory. Products with
// no balance rows (e.g. newly created) keep their embedded values.

function mergeBranchStock(
  existing: BranchStock[],
  rows: { branchId: string; onHand: number }[],
): BranchStock[] {
  const byBranch = new Map(rows.map((b) => [b.branchId, b.onHand]));
  const seen = new Set<string>();
  const out = existing.map((s) => {
    seen.add(s.branchId);
    return { branchId: s.branchId, onHand: byBranch.get(s.branchId) ?? 0 };
  });
  for (const [branchId, onHand] of byBranch) {
    if (!seen.has(branchId)) out.push({ branchId, onHand });
  }
  return out;
}

function overlayProductStock(p: Product, rows: StockBalance[]): Product {
  const variantRows = rows.filter((b) => b.variantId);
  const productRows = rows.filter((b) => !b.variantId);

  if (p.variants.length > 0) {
    // Variant products hold stock at variant level; the product-level view
    // is the per-branch sum across its variants.
    const variants = p.variants.map((v) => ({
      ...v,
      stockByBranch: mergeBranchStock(
        v.stockByBranch,
        variantRows.filter((b) => b.variantId === v.id),
      ),
    }));
    const totals = new Map<string, number>();
    for (const b of variantRows) {
      totals.set(b.branchId, (totals.get(b.branchId) ?? 0) + b.onHand);
    }
    const productLevel = mergeBranchStock(
      p.stockByBranch,
      [...totals.entries()].map(([branchId, onHand]) => ({ branchId, onHand })),
    );
    return { ...p, stockByBranch: productLevel, variants };
  }

  return { ...p, stockByBranch: mergeBranchStock(p.stockByBranch, productRows) };
}

function compareProducts(a: Product, b: Product, sort: string): number {
  switch (sort) {
    case 'name':
      return a.name.localeCompare(b.name);
    case 'sku':
      return a.sku.localeCompare(b.sku);
    case 'price':
      return a.sellingPrice - b.sellingPrice;
    case 'created':
      return a.createdAt.localeCompare(b.createdAt);
    default:
      return 0;
  }
}

export const defaultCatalogService: CatalogService = new DemoCatalogService();

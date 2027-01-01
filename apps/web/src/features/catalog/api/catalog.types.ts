import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Product catalog domain types.
 *
 * Field names deliberately mirror the Retail-Server Prisma catalog models
 * (Product, ProductVariant, Category, ProductPrice) closely enough that a
 * future ApiCatalogService can map between them without changing pages.
 * Known deliberate differences from the Prisma schema:
 *  - Prices are plain ETB numbers here; the API contract uses
 *    `{ amountMinor, currency }` money objects — the mapper converts.
 *  - `brand` is a free-text field in the demo; the schema has a Brand entity.
 *  - Industry-specific data lives in the optional `attributes` record
 *    (pharmacy strength/form, fashion size/color, cosmetics volume/shade…)
 *    instead of dedicated columns, matching the AttributeDefinition design.
 *  - Stock is embedded per product/variant (`stockByBranch`) for the demo;
 *    the schema keeps it in StockBalance keyed by (branchId, variantId).
 */

export type ProductStatus = 'draft' | 'active' | 'archived';
export type ProductType = 'standard' | 'variant' | 'service' | 'bundle';

export interface Money {
  /** Amount in ETB. The real API uses integer minor units; see file header. */
  amount: number;
  currency: 'ETB';
}

export interface ProductImage {
  id: string;
  /** Optional image URL; when absent the UI renders a placeholder tile. */
  url?: string;
  alt: string;
  isPrimary?: boolean;
}

/** Stock held at one branch for a product or variant. */
export interface BranchStock {
  branchId: string;
  onHand: number;
  reserved?: number;
}

export interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  status: ProductStatus;
  /** The variant that carries the product-level SKU/price. */
  isDefault?: boolean;
  archivedAt?: string;
  /** e.g. 'piece', 'pair', 'strip' — falls back to the product unit. */
  unit?: string;
  /** Industry-specific variant axes, e.g. { size: 'M', color: 'Blue' }. */
  attributes?: Record<string, string>;
  costPrice?: number;
  sellingPrice?: number;
  stockByBranch: BranchStock[];
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  sku: string;
  categoryId?: string;
  brand?: string;
  industry: IndustryId;
  productType: ProductType;
  /** Retail classification key within the business's industry (optional). */
  productTypeKey?: string;
  status: ProductStatus;
  costPrice: number;
  sellingPrice: number;
  /** Optional struck-through comparison price. */
  compareAtPrice?: number;
  currency: 'ETB';
  /** Base unit label, e.g. 'piece', 'kg', 'strip', 'bottle'. */
  unit: string;
  isPerishable?: boolean;
  shelfLifeDays?: number;
  /** Stock at or below this level counts as low stock. */
  reorderLevel?: number;
  images: ProductImage[];
  variants: ProductVariant[];
  stockByBranch: BranchStock[];
  /** Optional industry-specific attributes (not variant axes). */
  attributes?: Record<string, string | number | boolean>;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

export interface ProductCategory {
  id: string;
  businessId: string;
  parentId?: string;
  name: string;
  slug: string;
  sortOrder: number;
  status: 'active' | 'archived';
  archivedAt?: string;
}

/** Writable product fields (create + edit share one shape). */
export interface ProductInput {
  name: string;
  description?: string;
  sku: string;
  categoryId?: string;
  brand?: string;
  productType: ProductType;
  /** Retail product-type key for the business's industry. */
  productTypeKey?: string;
  costPrice: number;
  sellingPrice: number;
  compareAtPrice?: number;
  unit: string;
  isPerishable?: boolean;
  shelfLifeDays?: number;
  reorderLevel?: number;
  attributes?: Record<string, string | number | boolean>;
  variants: ProductVariantInput[];
}

export interface ProductVariantInput {
  id?: string;
  /** Optional on create — the server/demo service generates a unique SKU. */
  sku?: string;
  name: string;
  unit?: string;
  attributes?: Record<string, string>;
  costPrice?: number;
  sellingPrice?: number;
  /** 'archived' keeps an existing variant archived; omitted means active. */
  status?: ProductStatus;
}

export interface CategoryInput {
  name: string;
  /** undefined = unchanged on update; null = explicitly clear the parent. */
  parentId?: string | null;
  sortOrder?: number;
}

// ---------------------------------------------------------------------------
// Industry reference data (product form pickers)
// ---------------------------------------------------------------------------

/** Shared product template — reference data, never a business product. */
export interface ProductTemplateRef {
  id: string;
  key: string;
  name: string;
  description?: string;
  productType: ProductType;
  /** Suggested unit code, e.g. 'PIECE', 'KG', 'STRIP'. */
  unitCode?: string;
  /** Slug of the seeded starter category this template suggests. */
  categoryKey?: string;
  /** Industry product-type key this template suggests. */
  typeKey?: string;
  attributes?: Record<string, string>;
}

/** Retail product type — industry-scoped reference data. */
export interface ProductTypeOption {
  key: string;
  name: string;
  sortOrder?: number;
}

/**
 * Shared, verified brand reference — a suggestion only. Selecting one
 * materializes a business-owned Brand row; custom brands stay private.
 */
export interface BrandReference {
  key: string;
  name: string;
  countryOfOrigin?: string;
  categoryKey?: string;
  isPopular: boolean;
}

export interface UnitRef {
  id: string;
  code: string;
  name: string;
  kind: string;
}

export type AttributeDataType = 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'DATE' | 'SELECT' | 'MULTI_SELECT';

export interface AttributeOptionRef {
  value: string;
  label: string;
}

export interface AttributeDefRef {
  id: string;
  key: string;
  label: string;
  dataType: AttributeDataType;
  isVariantAxis: boolean;
  isRequired: boolean;
  options?: AttributeOptionRef[];
  /**
   * Industry product-type keys this attribute applies to. Absent/empty
   * means the attribute applies to every product type in the industry.
   */
  productTypeKeys?: string[];
  sortOrder: number;
}

export type ProductSort =
  'name' | '-name' | 'sku' | '-sku' | 'price' | '-price' | 'created' | '-created';

/** Stock-position filter for the product catalogue (catalog-level, branch-scoped). */
export type CatalogStockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface CatalogQuery {
  /** Free-text search over name and SKU. */
  q?: string;
  categoryId?: string;
  /** Industry product-type key (shared reference data). */
  productTypeKey?: string;
  status?: ProductStatus | 'all';
  /** Available-stock bucket evaluated against reorderLevel at `branchId`. */
  stockStatus?: CatalogStockStatus | 'all';
  /** Branch scope for stockStatus evaluation and stock display. */
  branchId?: string;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
}

export interface CatalogPage {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CatalogSummary {
  totalProducts: number;
  activeProducts: number;
  draftProducts: number;
  archivedProducts: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  totalCategories: number;
}

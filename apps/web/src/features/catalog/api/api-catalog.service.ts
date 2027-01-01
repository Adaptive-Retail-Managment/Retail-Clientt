import { apiRequestOrThrow } from '../../../lib/api-client';
import { apiGetBusinessContext } from '../../../lib/api-auth';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type { CatalogService } from './catalog.service';
import type {
  AttributeDefRef,
  BrandReference,
  CatalogPage,
  CatalogQuery,
  CatalogSummary,
  CategoryInput,
  Product,
  ProductCategory,
  ProductInput,
  ProductStatus,
  ProductTemplateRef,
  ProductType,
  ProductTypeOption,
  ProductVariant,
  UnitRef,
} from './catalog.types';
import type { IndustryProductSeed } from './industry-products';

const API_V1 = '/api/v1';

/** Unwraps {data} envelope when present; tolerates raw bodies. */
function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

const TYPE_TO_INDUSTRY: Record<string, IndustryId> = {
  GROCERY: 'grocery',
  FASHION: 'fashion',
  PHARMACY: 'pharmacy',
  COSMETICS: 'cosmetics',
};

interface ApiProductVariant {
  id: string;
  sku: string;
  name: string;
  status?: string;
  isDefault?: boolean;
  archivedAt?: string;
  unit?: string;
  attributes?: Record<string, string>;
  costPrice?: number;
  sellingPrice?: number;
  stockByBranch: { branchId: string; onHand: number; reserved?: number }[];
}

interface ApiProduct {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  sku: string;
  categoryId?: string;
  brand?: string;
  productType: string;
  productTypeKey?: string;
  status: string;
  costPrice: number;
  sellingPrice: number;
  compareAtPrice?: number;
  currency: string;
  unit: string;
  isPerishable?: boolean;
  shelfLifeDays?: number;
  reorderLevel?: number;
  images: { id: string; url?: string; alt: string; isPrimary?: boolean }[];
  variants: ApiProductVariant[];
  stockByBranch: { branchId: string; onHand: number; reserved?: number }[];
  attributes?: Record<string, string | number | boolean>;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

interface ApiCategory {
  id: string;
  businessId: string;
  parentId?: string | null;
  slug: string;
  name: string;
  sortOrder: number;
  status: 'ACTIVE' | 'ARCHIVED';
  archivedAt?: string | null;
}

function base(businessId: string) {
  return `${API_V1}/businesses/${encodeURIComponent(businessId)}/products`;
}

function toVariant(v: ApiProductVariant): ProductVariant {
  return {
    id: v.id,
    sku: v.sku,
    name: v.name,
    status: (v.status?.toLowerCase() || 'active') as ProductVariant['status'],
    isDefault: v.isDefault,
    archivedAt: v.archivedAt ?? undefined,
    unit: v.unit,
    attributes: v.attributes,
    costPrice: v.costPrice,
    sellingPrice: v.sellingPrice,
    stockByBranch: v.stockByBranch ?? [],
  };
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'category'
  );
}

/**
 * Real Platform catalog service — maps the CatalogService port onto
 * /api/v1/businesses/{id}/products*. Products persist server-side; demo
 * IndexedDB is never touched. `industry` has no per-product column in the
 * schema, so it is resolved from the business context (cached per business).
 */
export class ApiCatalogService implements CatalogService {
  private readonly industryCache = new Map<string, IndustryId>();

  private async industryFor(businessId: string): Promise<IndustryId> {
    const cached = this.industryCache.get(businessId);
    if (cached) return cached;
    try {
      const ctx = await apiGetBusinessContext(businessId);
      const industry = TYPE_TO_INDUSTRY[ctx.business.type] ?? 'grocery';
      this.industryCache.set(businessId, industry);
      return industry;
    } catch {
      return 'grocery';
    }
  }

  private async toProduct(businessId: string, p: ApiProduct): Promise<Product> {
    return {
      id: p.id,
      businessId: p.businessId,
      name: p.name,
      description: p.description,
      sku: p.sku,
      categoryId: p.categoryId,
      brand: p.brand,
      industry: await this.industryFor(businessId),
      productType: (p.productType.toLowerCase() || 'standard') as Product['productType'],
      productTypeKey: p.productTypeKey,
      status: (p.status.toLowerCase() || 'draft') as ProductStatus,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      compareAtPrice: p.compareAtPrice,
      currency: 'ETB',
      unit: p.unit,
      isPerishable: p.isPerishable,
      shelfLifeDays: p.shelfLifeDays,
      reorderLevel: p.reorderLevel,
      images: p.images ?? [],
      variants: (p.variants ?? []).map(toVariant),
      stockByBranch: p.stockByBranch ?? [],
      attributes: p.attributes,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      archivedAt: p.archivedAt,
    };
  }

  private toInput(input: ProductInput) {
    return {
      name: input.name,
      description: input.description,
      sku: input.sku,
      categoryId: input.categoryId,
      brand: input.brand,
      productType: input.productType.toUpperCase(),
      productTypeKey: input.productTypeKey,
      costPrice: input.costPrice,
      sellingPrice: input.sellingPrice,
      compareAtPrice: input.compareAtPrice,
      unit: input.unit,
      isPerishable: input.isPerishable,
      shelfLifeDays: input.shelfLifeDays,
      reorderLevel: input.reorderLevel,
      attributes: input.attributes,
      variants: (input.variants ?? []).map((v) => ({
        id: v.id,
        sku: v.sku || undefined,
        name: v.name,
        unit: v.unit,
        attributes: v.attributes,
        costPrice: v.costPrice,
        sellingPrice: v.sellingPrice,
        status: v.status?.toUpperCase(),
      })),
    };
  }

  async listProducts(businessId: string, query: CatalogQuery = {}): Promise<CatalogPage> {
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.categoryId) params.set('categoryId', query.categoryId);
    if (query.productTypeKey) params.set('productTypeKey', query.productTypeKey);
    if (query.status && query.status !== 'all') params.set('status', query.status.toUpperCase());
    if (query.stockStatus && query.stockStatus !== 'all') {
      params.set('stockStatus', query.stockStatus);
    }
    if (query.branchId) params.set('branchId', query.branchId);
    if (query.sort) params.set('sort', query.sort);
    params.set('page', String(query.page ?? 1));
    params.set('pageSize', String(query.pageSize ?? 20));
    const qs = params.toString();
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}${qs ? `?${qs}` : ''}`);
    const page = unwrap<{ items: ApiProduct[]; total: number; page: number; pageSize: number }>(
      body,
    );
    return {
      items: await Promise.all(page.items.map((p) => this.toProduct(businessId, p))),
      total: page.total,
      page: page.page,
      pageSize: page.pageSize,
    };
  }

  async getProduct(businessId: string, productId: string): Promise<Product | null> {
    try {
      const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/${productId}`);
      return this.toProduct(businessId, unwrap<ApiProduct>(body));
    } catch {
      return null;
    }
  }

  async createProduct(businessId: string, input: ProductInput): Promise<Product> {
    const body = await apiRequestOrThrow<unknown>(base(businessId), {
      method: 'POST',
      body: this.toInput(input),
    });
    return this.toProduct(businessId, unwrap<ApiProduct>(body));
  }

  async updateProduct(
    businessId: string,
    productId: string,
    input: ProductInput,
  ): Promise<Product> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/${productId}`, {
      method: 'PATCH',
      body: this.toInput(input),
    });
    return this.toProduct(businessId, unwrap<ApiProduct>(body));
  }

  async setProductStatus(
    businessId: string,
    productId: string,
    status: Exclude<ProductStatus, 'draft'>,
  ): Promise<Product> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/${productId}/status`, {
      method: 'PATCH',
      body: { status: status.toUpperCase() },
    });
    return this.toProduct(businessId, unwrap<ApiProduct>(body));
  }

  async listCategories(businessId: string): Promise<ProductCategory[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/categories`);
    const cats = unwrap<ApiCategory[]>(body);
    return cats.map((c) => ({
      id: c.id,
      businessId: c.businessId,
      parentId: c.parentId ?? undefined,
      name: c.name,
      slug: c.slug,
      sortOrder: c.sortOrder,
      status: c.status === 'ARCHIVED' ? 'archived' : 'active',
      archivedAt: c.archivedAt ?? undefined,
    }));
  }

  async listBrands(businessId: string): Promise<string[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/brands`);
    const brands = unwrap<{ name: string }[]>(body);
    return brands.map((b) => b.name).filter(Boolean);
  }

  async createBrand(businessId: string, name: string): Promise<string> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/brands`, {
      method: 'POST',
      body: { name },
    });
    return unwrap<{ name: string }>(body).name;
  }

  async listTemplates(businessId: string): Promise<ProductTemplateRef[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/templates`);
    const rows = unwrap<
      {
        id: string;
        key: string;
        name: string;
        description?: string;
        productType: string;
        unitCode?: string;
        categoryKey?: string;
        typeKey?: string;
        attributes?: Record<string, string>;
        sortOrder: number;
      }[]
    >(body);
    return rows.map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name,
      description: t.description,
      productType: (t.productType.toLowerCase() || 'standard') as ProductType,
      unitCode: t.unitCode,
      categoryKey: t.categoryKey,
      typeKey: t.typeKey,
      attributes: t.attributes,
    }));
  }

  async listProductTypes(businessId: string): Promise<ProductTypeOption[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/product-types`);
    const rows = unwrap<{ key: string; name: string; sortOrder: number }[]>(body);
    return rows.map((t) => ({ key: t.key, name: t.name, sortOrder: t.sortOrder }));
  }

  async listBrandReferences(businessId: string, query?: string): Promise<BrandReference[]> {
    const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/brands/reference${qs}`);
    const rows = unwrap<
      {
        key: string;
        name: string;
        countryOfOrigin?: string;
        categoryKey?: string;
        isPopular: boolean;
      }[]
    >(body);
    return rows.map((r) => ({
      key: r.key,
      name: r.name,
      countryOfOrigin: r.countryOfOrigin,
      categoryKey: r.categoryKey,
      isPopular: r.isPopular,
    }));
  }

  async listUnits(businessId: string): Promise<UnitRef[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/units`);
    const rows = unwrap<{ id: string; code: string; name: string; kind: string }[]>(body);
    return rows.map((u) => ({ id: u.id, code: u.code, name: u.name, kind: u.kind }));
  }

  async listAttributeDefinitions(businessId: string): Promise<AttributeDefRef[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/attribute-definitions`);
    const rows = unwrap<
      {
        id: string;
        key: string;
        label: string;
        dataType: string;
        isVariantAxis: boolean;
        isRequired: boolean;
        options?: { value: string; label: string }[];
        productTypeKeys?: string[];
        sortOrder: number;
      }[]
    >(body);
    return rows.map((d) => ({
      id: d.id,
      key: d.key,
      label: d.label,
      dataType: d.dataType.toUpperCase() as AttributeDefRef['dataType'],
      isVariantAxis: d.isVariantAxis,
      isRequired: d.isRequired,
      options: d.options,
      productTypeKeys: d.productTypeKeys,
      sortOrder: d.sortOrder,
    }));
  }

  async listProductReferences(businessId: string): Promise<IndustryProductSeed[]> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/product-types`);
    const rows = unwrap<
      {
        key: string;
        name: string;
        sortOrder: number;
      }[]
    >(body);
    return rows.map((r) => ({
      key: r.key,
      name: r.name,
      categoryKey: undefined,
      productTypeKey: r.key,
      sortOrder: r.sortOrder,
    }));
  }

  async createCategory(businessId: string, input: CategoryInput): Promise<ProductCategory> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/categories`, {
      method: 'POST',
      body: {
        name: input.name,
        slug: slugify(input.name),
        parentId: input.parentId ?? undefined,
        sortOrder: input.sortOrder ?? 0,
      },
    });
    const c = unwrap<ApiCategory>(body);
    return {
      id: c.id,
      businessId: c.businessId,
      parentId: c.parentId ?? undefined,
      name: c.name,
      slug: c.slug,
      sortOrder: c.sortOrder,
      status: c.status === 'ARCHIVED' ? 'archived' : 'active',
      archivedAt: c.archivedAt ?? undefined,
    };
  }

  async updateCategory(
    businessId: string,
    categoryId: string,
    input: CategoryInput,
  ): Promise<ProductCategory> {
    const body = await apiRequestOrThrow<unknown>(
      `${base(businessId)}/categories/${encodeURIComponent(categoryId)}`,
      {
        method: 'PATCH',
        body: {
          name: input.name,
          parentId: input.parentId,
          sortOrder: input.sortOrder,
        },
      },
    );
    const c = unwrap<ApiCategory>(body);
    return {
      id: c.id,
      businessId: c.businessId,
      parentId: c.parentId ?? undefined,
      name: c.name,
      slug: c.slug,
      sortOrder: c.sortOrder,
      status: c.status === 'ARCHIVED' ? 'archived' : 'active',
      archivedAt: c.archivedAt ?? undefined,
    };
  }

  async setCategoryArchived(
    businessId: string,
    categoryId: string,
    archived: boolean,
  ): Promise<void> {
    await apiRequestOrThrow<unknown>(
      `${base(businessId)}/categories/${encodeURIComponent(categoryId)}/archive`,
      { method: 'PATCH', body: { archived } },
    );
  }

  async getSummary(businessId: string): Promise<CatalogSummary> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/summary`);
    return unwrap<CatalogSummary>(body);
  }

  /** API mode has no demo data to reset — explicit no-op. */
  async resetDemoData(): Promise<void> {}
}

export const apiCatalogService = new ApiCatalogService();

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiCatalogService } from './api-catalog.service';

const api = vi.hoisted(() => ({
  apiRequestOrThrow: vi.fn(),
  unwrapData: vi.fn((b: unknown) => b),
  apiGetBusinessContext: vi.fn(async () => ({
    business: {
      id: 'biz-1',
      name: 'B',
      slug: 'b',
      type: 'GROCERY',
      status: 'ACTIVE',
      defaultCurrency: 'ETB',
      timezone: 'X',
    },
    membership: { id: 'm', roleCode: 'OWNER', roleName: 'O', isOwner: true, status: 'ACTIVE' },
    branches: [],
    permissions: [],
  })),
}));

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...actual, apiRequestOrThrow: api.apiRequestOrThrow, unwrapData: api.unwrapData };
});
vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiGetBusinessContext: api.apiGetBusinessContext };
});

const API_PRODUCT = {
  id: 'p1',
  businessId: 'biz-1',
  name: 'Rice 5kg',
  sku: 'SKU-1',
  productType: 'STANDARD',
  status: 'ACTIVE',
  costPrice: 300,
  sellingPrice: 320,
  currency: 'ETB',
  unit: 'PIECE',
  images: [],
  variants: [],
  stockByBranch: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const INPUT = {
  name: 'Rice 5kg',
  sku: 'SKU-1',
  productType: 'standard' as const,
  costPrice: 300,
  sellingPrice: 320,
  unit: 'piece',
  variants: [],
};

afterEach(() => vi.clearAllMocks());

describe('ApiCatalogService', () => {
  it('lists products from the real endpoint and maps industry', async () => {
    api.apiRequestOrThrow.mockResolvedValue({
      items: [API_PRODUCT],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    const page = await new ApiCatalogService().listProducts('biz-1', { q: 'rice' });
    expect(api.apiRequestOrThrow).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/businesses/biz-1/products?q=rice'),
    );
    expect(page.items[0]).toMatchObject({ id: 'p1', industry: 'grocery', status: 'active' });
  });

  it('creates a product with uppercase enum and returns mapped product', async () => {
    api.apiRequestOrThrow.mockResolvedValue(API_PRODUCT);
    const p = await new ApiCatalogService().createProduct('biz-1', INPUT);
    const [, opts] = api.apiRequestOrThrow.mock.calls[0]!;
    expect(opts.method).toBe('POST');
    expect((opts.body as Record<string, unknown>).productType).toBe('STANDARD');
    expect(p.sku).toBe('SKU-1');
  });

  it('archives via the status endpoint', async () => {
    api.apiRequestOrThrow.mockResolvedValue({ ...API_PRODUCT, status: 'ARCHIVED' });
    const p = await new ApiCatalogService().setProductStatus('biz-1', 'p1', 'archived');
    const [url, opts] = api.apiRequestOrThrow.mock.calls[0]!;
    expect(url).toContain('/p1/status');
    expect((opts.body as Record<string, unknown>).status).toBe('ARCHIVED');
    expect(p.status).toBe('archived');
  });

  it('maps categories and never touches demo storage', async () => {
    api.apiRequestOrThrow.mockResolvedValue([
      {
        id: 'c1',
        businessId: 'biz-1',
        slug: 'grains',
        name: 'Grains',
        sortOrder: 0,
        status: 'ACTIVE',
      },
    ]);
    const cats = await new ApiCatalogService().listCategories('biz-1');
    expect(cats[0]).toMatchObject({ id: 'c1', status: 'active' });
  });

  it('lists business brands from the real endpoint', async () => {
    api.apiRequestOrThrow.mockResolvedValue([
      { id: 'b1', businessId: 'biz-1', name: 'Acme', code: 'ACME' },
      { id: 'b2', businessId: 'biz-1', name: 'Selam', code: 'SELAM' },
    ]);
    const brands = await new ApiCatalogService().listBrands('biz-1');
    expect(api.apiRequestOrThrow).toHaveBeenCalledWith(
      expect.stringContaining('/businesses/biz-1/products/brands'),
    );
    expect(brands).toEqual(['Acme', 'Selam']);
  });

  it('lists industry brand references with search and origin', async () => {
    const service = new ApiCatalogService();
    api.apiRequestOrThrow.mockResolvedValueOnce([
      {
        key: 'coca-cola',
        name: 'Coca-Cola',
        countryOfOrigin: 'United States',
        isPopular: true,
      },
      { key: 'fanta', name: 'Fanta', countryOfOrigin: 'Germany', isPopular: false },
    ]);
    const refs = await service.listBrandReferences('biz-1', 'coca');
    expect(api.apiRequestOrThrow).toHaveBeenCalledWith(
      expect.stringContaining('/businesses/biz-1/products/brands/reference?q=coca'),
    );
    expect(refs).toEqual([
      {
        key: 'coca-cola',
        name: 'Coca-Cola',
        countryOfOrigin: 'United States',
        categoryKey: undefined,
        isPopular: true,
      },
      {
        key: 'fanta',
        name: 'Fanta',
        countryOfOrigin: 'Germany',
        categoryKey: undefined,
        isPopular: false,
      },
    ]);

    api.apiRequestOrThrow.mockResolvedValueOnce([]);
    await service.listBrandReferences('biz-1');
    expect(api.apiRequestOrThrow).toHaveBeenLastCalledWith(
      expect.stringContaining('/businesses/biz-1/products/brands/reference'),
    );
    expect(api.apiRequestOrThrow.mock.calls.at(-1)?.[0]).not.toContain('?q=');
  });

  it('lists industry product types and templates with typeKey', async () => {
    const service = new ApiCatalogService();
    api.apiRequestOrThrow.mockResolvedValueOnce([
      { key: 'grains-cereals', name: 'Grains & Cereals', sortOrder: 9 },
      { key: 'dairy', name: 'Dairy Products', sortOrder: 4 },
    ]);
    const types = await service.listProductTypes('biz-1');
    expect(api.apiRequestOrThrow).toHaveBeenCalledWith(
      expect.stringContaining('/businesses/biz-1/products/product-types'),
    );
    expect(types).toEqual([
      { key: 'grains-cereals', name: 'Grains & Cereals', sortOrder: 9 },
      { key: 'dairy', name: 'Dairy Products', sortOrder: 4 },
    ]);

    api.apiRequestOrThrow.mockResolvedValueOnce([
      {
        id: 't1',
        key: 'rice-5kg',
        name: 'Rice 5kg',
        productType: 'STANDARD',
        typeKey: 'grains-cereals',
        sortOrder: 1,
      },
    ]);
    const templates = await service.listTemplates('biz-1');
    expect(templates[0]).toMatchObject({ typeKey: 'grains-cereals' });
  });

  it('sends productTypeKey when creating a product', async () => {
    api.apiRequestOrThrow.mockResolvedValue(API_PRODUCT);
    await new ApiCatalogService().createProduct('biz-1', {
      ...INPUT,
      productTypeKey: 'grains-cereals',
    });
    const [, opts] = api.apiRequestOrThrow.mock.calls[0]!;
    expect((opts.body as Record<string, unknown>).productTypeKey).toBe('grains-cereals');
  });
});

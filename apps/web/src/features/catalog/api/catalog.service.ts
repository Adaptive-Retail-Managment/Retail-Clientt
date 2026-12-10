import type {
  CatalogPage,
  CatalogQuery,
  CatalogSummary,
  CategoryInput,
  Product,
  ProductCategory,
  ProductInput,
  ProductStatus,
} from './catalog.types';

/**
 * Catalog service port. Pages consume this interface only — the demo
 * implementation is IndexedDB-backed; a future ApiCatalogService maps the
 * same calls to /api/v1/businesses/{id}/products without UI changes.
 */
export interface CatalogService {
  listProducts(businessId: string, query?: CatalogQuery): Promise<CatalogPage>;
  getProduct(businessId: string, productId: string): Promise<Product | null>;
  createProduct(businessId: string, input: ProductInput): Promise<Product>;
  updateProduct(businessId: string, productId: string, input: ProductInput): Promise<Product>;
  /** Archive keeps history; restore returns the product to active. */
  setProductStatus(
    businessId: string,
    productId: string,
    status: Exclude<ProductStatus, 'draft'>,
  ): Promise<Product>;
  listCategories(businessId: string): Promise<ProductCategory[]>;
  createCategory(businessId: string, input: CategoryInput): Promise<ProductCategory>;
  setCategoryArchived(businessId: string, categoryId: string, archived: boolean): Promise<void>;
  getSummary(businessId: string): Promise<CatalogSummary>;
  /** Demo only: wipe stored demo records and reseed from fixtures. */
  resetDemoData(): Promise<void>;
}

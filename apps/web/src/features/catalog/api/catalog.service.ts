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
  ProductTypeOption,
  UnitRef,
} from './catalog.types';
import type { IndustryProductSeed } from './industry-products';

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
  /** Business-scoped brand names already in use (for dropdown options). */
  listBrands(businessId: string): Promise<string[]>;
  /** Find-or-create a business brand by display name; returns its name. */
  createBrand(businessId: string, name: string): Promise<string>;
  /** Product templates for the business's industry (shared reference data). */
  listTemplates(businessId: string): Promise<ProductTemplateRef[]>;
  /** Retail product types for the business's industry (shared reference data). */
  listProductTypes(businessId: string): Promise<ProductTypeOption[]>;
  /** Shared brand references for the business's industry, popular first. */
  listBrandReferences(businessId: string, query?: string): Promise<BrandReference[]>;
  /** Units of measurement available to the business. */
  listUnits(businessId: string): Promise<UnitRef[]>;
  /** PRODUCT attribute definitions with their option vocabularies. */
  listAttributeDefinitions(businessId: string): Promise<AttributeDefRef[]>;
  /** Industry-specific product name references for the business's industry. */
  listProductReferences(businessId: string): Promise<IndustryProductSeed[]>;
  createCategory(businessId: string, input: CategoryInput): Promise<ProductCategory>;
  updateCategory(
    businessId: string,
    categoryId: string,
    input: CategoryInput,
  ): Promise<ProductCategory>;
  setCategoryArchived(businessId: string, categoryId: string, archived: boolean): Promise<void>;
  getSummary(businessId: string): Promise<CatalogSummary>;
  /** Demo only: wipe stored demo records and reseed from fixtures. */
  resetDemoData(): Promise<void>;
}

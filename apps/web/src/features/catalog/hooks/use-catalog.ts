import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogService } from '../api/catalog.service';
import type {
  CatalogPage,
  CatalogQuery,
  CatalogSummary,
  CategoryInput,
  Product,
  ProductCategory,
  ProductInput,
  ProductStatus,
} from '../api/catalog.types';

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

interface UseCatalogOptions {
  service: CatalogService;
  businessId: string | null;
  query: CatalogQuery;
}

export interface CatalogState {
  status: CatalogStatus;
  page: CatalogPage | null;
  categories: ProductCategory[];
  summary: CatalogSummary | null;
  refresh: () => void;
  createProduct: (input: ProductInput) => Promise<Product>;
  updateProduct: (productId: string, input: ProductInput) => Promise<Product>;
  setProductStatus: (
    productId: string,
    status: Exclude<ProductStatus, 'draft'>,
  ) => Promise<Product>;
  createCategory: (input: CategoryInput) => Promise<ProductCategory>;
  updateCategory: (
    categoryId: string,
    input: CategoryInput,
  ) => Promise<ProductCategory>;
  setCategoryArchived: (categoryId: string, archived: boolean) => Promise<void>;
  resetDemoData: () => Promise<void>;
}

/**
 * Loads the product catalog for the active business and exposes mutations.
 * Every call goes through the injected CatalogService — components never
 * touch storage or fixtures directly. Refetches whenever businessId or the
 * query changes; mutations refresh the list automatically.
 */
export function useCatalog({ service, businessId, query }: UseCatalogOptions): CatalogState {
  const [status, setStatus] = useState<CatalogStatus>('idle');
  const [page, setPage] = useState<CatalogPage | null>(null);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [summary, setSummary] = useState<CatalogSummary | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestSeq = useRef(0);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId) {
      setStatus('idle');
      return;
    }
    let cancelled = false;
    const seq = ++requestSeq.current;
    setStatus('loading');

    void Promise.all([
      service.listProducts(businessId, query),
      service.listCategories(businessId),
      service.getSummary(businessId),
    ])
      .then(([products, cats, sum]) => {
        if (cancelled || seq !== requestSeq.current) return;
        setPage(products);
        setCategories(cats);
        setSummary(sum);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled && seq === requestSeq.current) setStatus('error');
      });

    return () => {
      cancelled = true;
    };
    // query is a stable-ish object built by the caller per render cycle;
    // depend on its serialized form to avoid refetch loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, businessId, JSON.stringify(query), reloadToken]);

  const requireBusiness = useCallback(() => {
    if (!businessId) throw new Error('No active business selected');
    return businessId;
  }, [businessId]);

  const createProduct = useCallback(
    async (input: ProductInput) => {
      const product = await service.createProduct(requireBusiness(), input);
      refresh();
      return product;
    },
    [service, requireBusiness, refresh],
  );

  const updateProduct = useCallback(
    async (productId: string, input: ProductInput) => {
      const product = await service.updateProduct(requireBusiness(), productId, input);
      refresh();
      return product;
    },
    [service, requireBusiness, refresh],
  );

  const setProductStatus = useCallback(
    async (productId: string, status: Exclude<ProductStatus, 'draft'>) => {
      const product = await service.setProductStatus(requireBusiness(), productId, status);
      refresh();
      return product;
    },
    [service, requireBusiness, refresh],
  );

  const createCategory = useCallback(
    async (input: CategoryInput) => {
      const category = await service.createCategory(requireBusiness(), input);
      refresh();
      return category;
    },
    [service, requireBusiness, refresh],
  );

  const updateCategory = useCallback(
    async (categoryId: string, input: CategoryInput) => {
      const category = await service.updateCategory(requireBusiness(), categoryId, input);
      refresh();
      return category;
    },
    [service, requireBusiness, refresh],
  );

  const setCategoryArchived = useCallback(
    async (categoryId: string, archived: boolean) => {
      await service.setCategoryArchived(requireBusiness(), categoryId, archived);
      refresh();
    },
    [service, requireBusiness, refresh],
  );

  const resetDemoData = useCallback(async () => {
    await service.resetDemoData();
    refresh();
  }, [service, refresh]);

  return {
    status,
    page,
    categories,
    summary,
    refresh,
    createProduct,
    updateProduct,
    setProductStatus,
    createCategory,
    updateCategory,
    setCategoryArchived,
    resetDemoData,
  };
}

interface UseProductOptions {
  service: CatalogService;
  businessId: string | null;
  productId: string | undefined;
}

export interface ProductState {
  status: CatalogStatus;
  product: Product | null;
  refresh: () => void;
}

/** Loads a single product for the detail/edit pages. */
export function useProduct({ service, businessId, productId }: UseProductOptions): ProductState {
  const [status, setStatus] = useState<CatalogStatus>('idle');
  const [product, setProduct] = useState<Product | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId || !productId) {
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    service
      .getProduct(businessId, productId)
      .then((found) => {
        if (cancelled) return;
        setProduct(found);
        setStatus(found ? 'ready' : 'error');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [service, businessId, productId, reloadToken]);

  return { status, product, refresh };
}

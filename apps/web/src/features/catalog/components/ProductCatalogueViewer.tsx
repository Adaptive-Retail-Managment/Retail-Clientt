import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Pagination,
  SearchableSelect,
  Skeleton,
  Table,
  TBody,
  TD,
  TextField,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { getCatalogService } from '../../../lib/service-factories';
import { availableAtBranch, catalogStockStatusOf } from '../api/demo-catalog.service';
import type { CatalogService } from '../api/catalog.service';
import type {
  CatalogQuery,
  CatalogStockStatus,
  Product,
  ProductSort,
  ProductTypeOption,
} from '../api/catalog.types';
import { useCatalog } from '../hooks/use-catalog';
import { useCatalogT } from '../lib/catalog-i18n';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { ProductFormPage } from '../pages/ProductFormPage';
import '../catalog.css';

const PAGE_SIZE = 8;
const STOCK_STATUSES: CatalogStockStatus[] = ['in_stock', 'low_stock', 'out_of_stock'];

type ViewerView =
  { type: 'list' } | { type: 'detail'; productId: string } | { type: 'edit'; productId: string };

interface ProductCatalogueViewerProps {
  open: boolean;
  onClose: () => void;
  service?: CatalogService;
  /** Lets the host swap to the Add Product card (e.g. from the empty state). */
  onRequestAdd?: () => void;
}

/**
 * Product Catalogue action viewer — the Module-2 list surface. Search,
 * category / product-type / stock-status filters and pagination all flow
 * through CatalogQuery; view/edit happen inside the same dialog so the
 * module context is preserved. Filter state lives here (above the Dialog)
 * so it survives close/reopen; the list itself refetches on each open.
 */
export function ProductCatalogueViewer({
  open,
  onClose,
  service = getCatalogService(),
  onRequestAdd,
}: ProductCatalogueViewerProps) {
  const { t } = useTranslation();
  const catT = useCatalogT();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const canManage = can('catalog.manage');
  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

  const [view, setView] = useState<ViewerView>({ type: 'list' });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [productTypeKey, setProductTypeKey] = useState('');
  const [stockStatus, setStockStatus] = useState<CatalogStockStatus | 'all'>('all');
  const [sort, setSort] = useState<ProductSort>('name');
  const [page, setPage] = useState(1);
  const [productTypes, setProductTypes] = useState<ProductTypeOption[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!open || !businessId) return;
    let cancelled = false;
    void service
      .listProductTypes(businessId)
      .then((types) => {
        if (!cancelled) setProductTypes(types);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, businessId, service]);

  const query = useMemo<CatalogQuery>(
    () => ({
      q: debouncedSearch || undefined,
      categoryId: categoryId || undefined,
      productTypeKey: productTypeKey || undefined,
      stockStatus,
      branchId: branchId ?? undefined,
      status: 'all',
      sort,
      page,
      pageSize: PAGE_SIZE,
    }),
    [debouncedSearch, categoryId, productTypeKey, stockStatus, branchId, sort, page],
  );

  // Idle while closed — reopening always fetches fresh data.
  const catalog = useCatalog({ service, businessId: open ? businessId : null, query });
  const products = catalog.page?.items ?? [];
  const total = catalog.page?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const categoryName = (id?: string) => catalog.categories.find((c) => c.id === id)?.name ?? '—';
  const typeLabel = (p: Product) =>
    p.productTypeKey
      ? catT.productType(
          p.productTypeKey,
          productTypes.find((pt) => pt.key === p.productTypeKey)?.name,
        )
      : '—';

  const handleClose = () => {
    setView({ type: 'list' });
    onClose();
  };

  const title =
    view.type === 'detail'
      ? t('catalog.viewer.detailTitle')
      : view.type === 'edit'
        ? t('catalog.form.editTitle')
        : t('catalog.viewer.title');

  const stockBadge = (p: Product) => {
    const status = catalogStockStatusOf(p, branchId);
    return status === 'in_stock' ? (
      <Badge tone="success">{t('catalog.stock.in')}</Badge>
    ) : status === 'low_stock' ? (
      <Badge tone="warning">{t('catalog.stock.low')}</Badge>
    ) : (
      <Badge tone="danger">{t('catalog.stock.out')}</Badge>
    );
  };

  return (
    <Dialog open={open} onClose={handleClose} title={title} size="workspace">
      {view.type === 'detail' ? (
        <ProductDetailPage
          service={service}
          productId={view.productId}
          embedded
          onBack={() => setView({ type: 'list' })}
          onEdit={(id) => setView({ type: 'edit', productId: id })}
          onChanged={catalog.refresh}
        />
      ) : view.type === 'edit' ? (
        <ProductFormPage
          service={service}
          productId={view.productId}
          embedded
          onCancel={() => setView({ type: 'detail', productId: view.productId })}
          onSaved={(saved) => {
            catalog.refresh();
            setView({ type: 'detail', productId: saved.id });
          }}
        />
      ) : (
        <div className="catalog-viewer">
          <div className="catalog-viewer__toolbar">
            <p className="catalog-count">{t('catalog.count', { shown: products.length, total })}</p>
            {canManage && onRequestAdd ? (
              <Button
                variant="primary"
                className="btn--sm"
                data-tour="catalog-add-btn"
                onClick={onRequestAdd}
              >
                {t('catalog.addProduct')}
              </Button>
            ) : null}
          </div>

          <Card className="catalog-filters" data-tour="catalog-filters">
            <div className="catalog-filters__grid">
              <TextField
                label={t('catalog.filters.search')}
                placeholder={t('catalog.filters.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <label className="field">
                <span className="field__label">{t('catalog.filters.category')}</span>
                <select
                  className="field__input"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{t('catalog.filters.allCategories')}</option>
                  {catalog.categories
                    .filter((c) => c.status === 'active')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <SearchableSelect
                label={t('catalog.filters.productType')}
                value={productTypeKey}
                onChange={(v) => {
                  setProductTypeKey(v);
                  setPage(1);
                }}
                options={productTypes.map((pt) => ({
                  value: pt.key,
                  label: catT.productType(pt.key, pt.name),
                }))}
                placeholder={t('catalog.filters.allProductTypes')}
              />
              <label className="field">
                <span className="field__label">{t('catalog.filters.stockStatus')}</span>
                <select
                  className="field__input"
                  value={stockStatus}
                  onChange={(e) => {
                    setStockStatus(e.target.value as CatalogStockStatus | 'all');
                    setPage(1);
                  }}
                >
                  <option value="all">{t('catalog.filters.allStockStatuses')}</option>
                  {STOCK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(
                        `catalog.stock.${s === 'in_stock' ? 'in' : s === 'low_stock' ? 'low' : 'out'}`,
                      )}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">{t('catalog.filters.sort')}</span>
                <select
                  className="field__input"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as ProductSort);
                    setPage(1);
                  }}
                >
                  <option value="name">{t('catalog.sort.nameAsc')}</option>
                  <option value="-name">{t('catalog.sort.nameDesc')}</option>
                  <option value="sku">{t('catalog.sort.skuAsc')}</option>
                  <option value="-created">{t('catalog.sort.newest')}</option>
                </select>
              </label>
            </div>
          </Card>

          <div className="catalog-table-card">
            {catalog.status === 'loading' || catalog.status === 'idle' ? (
              <div className="catalog-loading" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height="3rem" />
                ))}
              </div>
            ) : catalog.status === 'error' ? (
              <Alert tone="danger" title={t('catalog.error.title')}>
                <p>{t('catalog.error.body')}</p>
                <Button variant="secondary" onClick={catalog.refresh}>
                  {t('catalog.error.retry')}
                </Button>
              </Alert>
            ) : products.length === 0 ? (
              <EmptyState
                title={t('catalog.empty.title')}
                description={t('catalog.empty.body')}
                action={
                  canManage && onRequestAdd ? (
                    <Button variant="primary" onClick={onRequestAdd}>
                      {t('catalog.addProduct')}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('catalog.table.product')}</TH>
                      <TH>{t('catalog.table.sku')}</TH>
                      <TH>{t('catalog.table.type')}</TH>
                      <TH>{t('catalog.table.category')}</TH>
                      <TH>{t('catalog.table.available')}</TH>
                      <TH>{t('catalog.table.minStock')}</TH>
                      <TH>{t('catalog.table.status')}</TH>
                      <TH>{t('catalog.table.actions')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {products.map((p) => (
                      <TR key={p.id}>
                        <TD>
                          <span className="product-cell">
                            <span className="product-cell__name">
                              <button
                                type="button"
                                className="product-cell__link product-cell__link--button"
                                onClick={() => setView({ type: 'detail', productId: p.id })}
                              >
                                {p.name}
                              </button>
                              {p.brand ? (
                                <span className="product-cell__meta">{p.brand}</span>
                              ) : null}
                            </span>
                          </span>
                        </TD>
                        <TD>
                          <code className="sku">{p.sku}</code>
                        </TD>
                        <TD>{typeLabel(p)}</TD>
                        <TD>{categoryName(p.categoryId)}</TD>
                        <TD>
                          <span className="catalog-viewer__stock">
                            {availableAtBranch(p, branchId)}
                            {stockBadge(p)}
                          </span>
                        </TD>
                        <TD>{p.reorderLevel ?? '—'}</TD>
                        <TD>
                          <Badge
                            tone={
                              p.status === 'active'
                                ? 'success'
                                : p.status === 'draft'
                                  ? 'info'
                                  : 'neutral'
                            }
                          >
                            {p.status === 'active'
                              ? t('catalog.status.active')
                              : p.status === 'draft'
                                ? t('catalog.status.draft')
                                : t('catalog.status.archived')}
                          </Badge>
                        </TD>
                        <TD>
                          <span className="row-actions">
                            <Button
                              variant="ghost"
                              className="btn--sm"
                              onClick={() => setView({ type: 'detail', productId: p.id })}
                            >
                              {t('catalog.actions.view')}
                            </Button>
                            {canManage && p.status !== 'archived' ? (
                              <Button
                                variant="ghost"
                                className="btn--sm"
                                onClick={() => setView({ type: 'edit', productId: p.id })}
                              >
                                {t('catalog.actions.edit')}
                              </Button>
                            ) : null}
                          </span>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
              </>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

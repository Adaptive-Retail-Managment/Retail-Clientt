import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TextField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { restoreAllDemoData } from '../../../lib/demo/restore';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';
import { formatETB } from '../../dashboard/lib/format';
import { isLowStock, stockAtBranch } from '../api/demo-catalog.service';
import { getBusinessContextService, getCatalogService } from '../../../lib/service-factories';
import { getServiceMode } from '../../../lib/service-mode';
import type { CatalogService } from '../api/catalog.service';
import type { CatalogQuery, Product, ProductSort, ProductStatus } from '../api/catalog.types';
import { useCatalog } from '../hooks/use-catalog';
import '../catalog.css';

const PAGE_SIZE = 10;

/** Product thumbnail — seeded records carry no image URLs, so render a
 * deterministic placeholder tile tinted by industry. */
function ProductThumb({ product }: { product: Product }) {
  const initial = product.name.trim().charAt(0).toUpperCase();
  return (
    <span className={`product-thumb product-thumb--${product.industry}`} aria-hidden="true">
      {initial}
    </span>
  );
}

function StockBadge({ product, branchId }: { product: Product; branchId: string | null }) {
  const { t } = useTranslation();
  const qty = stockAtBranch(product, branchId);
  const badge =
    qty === 0 ? (
      <Badge tone="danger">{t('catalog.stock.out')}</Badge>
    ) : isLowStock(product, branchId) ? (
      <Badge tone="warning">{t('catalog.stock.low')}</Badge>
    ) : (
      <Badge tone="success">{t('catalog.stock.in')}</Badge>
    );
  return (
    <span className="stock-cell">
      <span className="stock-cell__qty">{qty}</span>
      {badge}
    </span>
  );
}

interface ProductsPageProps {
  service?: CatalogService;
}

/**
 * Product catalog list — the management surface for /app/products.
 * All data flows through CatalogService; write actions are gated by
 * catalog.manage (owner) while catalog.view (manager) gets
 * a read-only table without cost prices.
 */
export function ProductsPage({ service = getCatalogService() }: ProductsPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  const { can } = useActivePermissions();
  const { push } = useToast();

  const canManage = can('catalog.manage');
  // Routine stock actions (e.g. receive stock) follow inventory permissions.
  const canStock = can('inventory.physical') || can('inventory.manage');
  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;
  const [industry, setIndustry] = useState<string | null>(null);
  const [branches, setBranches] = useState<{ branchId: string; branchName: string }[]>([]);
  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void getBusinessContextService()
      .getContext(businessId)
      .then((profile) => {
        if (cancelled) return;
        setIndustry(profile.industry);
        setBranches(profile.branches ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [businessId]);
  const branchName = branchId
    ? (branches.find((b) => b.branchId === branchId)?.branchName ?? branchId)
    : t('inventory.stock.allBranches');
  const compactCatalog =
    industry === 'fashion' ||
    industry === 'cosmetics' ||
    industry === 'pharmacy' ||
    industry === 'grocery';

  // Actor for the coordinated demo restore — same membership resolution as
  // the feature hooks; fails closed (empty permissions) without a membership.
  const restoreActor = useMemo<InventoryActor>(() => {
    const membership = businessId
      ? session.memberships.find((m) => m.businessId === businessId)
      : session.memberships[0];
    if (!membership) {
      return { userId: 'anonymous', displayName: 'Anonymous', permissions: [], branchIds: [] };
    }
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);
  // Only roles that can reset EVERY domain see the control (owner today).
  const canRestoreDemo = can('purchasing.manage') && can('inventory.manage');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<ProductStatus | 'all'>('all');
  const [sort, setSort] = useState<ProductSort>('name');
  const [page, setPage] = useState(1);
  const [confirmArchive, setConfirmArchive] = useState<Product | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<Product | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Debounce the search box so typing doesn't fire a query per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo<CatalogQuery>(
    () => ({
      q: debouncedSearch || undefined,
      categoryId: categoryId || undefined,
      status,
      sort,
      page,
      pageSize: PAGE_SIZE,
    }),
    [debouncedSearch, categoryId, status, sort, page],
  );

  const catalog = useCatalog({ service, businessId, query });
  const products = catalog.page?.items ?? [];
  const total = catalog.page?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const categoryName = (id?: string) => catalog.categories.find((c) => c.id === id)?.name ?? '—';

  const runStatusChange = async (product: Product, next: 'active' | 'archived') => {
    setActionBusy(true);
    try {
      await catalog.setProductStatus(product.id, next);
      push(
        next === 'archived'
          ? t('catalog.toast.archived', { name: product.name })
          : t('catalog.toast.restored', { name: product.name }),
        'success',
      );
    } catch {
      push(t('catalog.toast.error'), 'error');
    } finally {
      setActionBusy(false);
      setConfirmArchive(null);
      setConfirmRestore(null);
    }
  };

  const runReset = async () => {
    setActionBusy(true);
    try {
      // One coordinated restore: catalog + inventory + sales + purchasing +
      // offline queue — never a catalog-only wipe that orphans balances.
      await restoreAllDemoData(restoreActor);
      catalog.refresh();
      push(t('catalog.toast.reset'), 'success');
    } catch {
      push(t('catalog.toast.error'), 'error');
    } finally {
      setActionBusy(false);
      setConfirmReset(false);
    }
  };

  const summaryCards = catalog.summary
    ? [
        { label: t('catalog.summary.total'), value: catalog.summary.totalProducts },
        { label: t('catalog.summary.active'), value: catalog.summary.activeProducts },
        { label: t('catalog.summary.lowStock'), value: catalog.summary.lowStockProducts },
        { label: t('catalog.summary.outOfStock'), value: catalog.summary.outOfStockProducts },
      ]
    : [];

  return (
    <div className="catalog-page">
      <header className="page-header" data-tour="products-header">
        <div>
          <h1>{t('catalog.title')}</h1>
          <p className="page-header__sub">{t('catalog.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Button variant="secondary" onClick={() => navigate('/app/products/categories')}>
            {t('catalog.categories.manage')}
          </Button>
          {canManage && getServiceMode() === 'api' ? (
            <Button
              variant="secondary"
              data-tour="products-import-btn"
              onClick={() => navigate('/app/products/import')}
            >
              {t('catalog.import.open')}
            </Button>
          ) : null}
          {canManage ? (
            <Button
              variant="primary"
              data-tour="products-add-btn"
              onClick={() => navigate('/app/products/new?modal=true')}
            >
              {t('catalog.addProduct')}
            </Button>
          ) : null}
        </div>
      </header>

      {summaryCards.length > 0 ? (
        <div className="catalog-summary">
          {summaryCards.map((card) => (
            <Card key={card.label} className="catalog-summary__card">
              <span className="catalog-summary__value">{card.value}</span>
              <span className="catalog-summary__label">{card.label}</span>
            </Card>
          ))}
        </div>
      ) : null}

      <Card className="catalog-filters">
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
          <label className="field">
            <span className="field__label">{t('catalog.filters.status')}</span>
            <select
              className="field__input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as ProductStatus | 'all');
                setPage(1);
              }}
            >
              <option value="all">{t('catalog.filters.allStatuses')}</option>
              <option value="active">{t('catalog.status.active')}</option>
              <option value="draft">{t('catalog.status.draft')}</option>
              <option value="archived">{t('catalog.status.archived')}</option>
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
              <option value="price">{t('catalog.sort.priceAsc')}</option>
              <option value="-price">{t('catalog.sort.priceDesc')}</option>
              <option value="-created">{t('catalog.sort.newest')}</option>
            </select>
          </label>
        </div>
      </Card>

      <Card className="catalog-table-card">
        {catalog.status === 'loading' || catalog.status === 'idle' ? (
          <div className="catalog-loading" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} height="3.5rem" />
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
              canManage ? (
                <Button variant="primary" onClick={() => navigate('/app/products/new?modal=true')}>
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
                  {!compactCatalog ? <TH>{t('catalog.table.id')}</TH> : null}
                  <TH>{t('catalog.table.sku')}</TH>
                  <TH>{t('catalog.table.category')}</TH>
                  <TH>{t('catalog.table.price')}</TH>
                  {canManage ? <TH>{t('catalog.table.cost')}</TH> : null}
                  <TH>{t('inventory.stock.col.branch')}</TH>
                  <TH>{t('catalog.table.stock')}</TH>
                  <TH>{t('catalog.table.status')}</TH>
                  <TH>{t('catalog.table.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {products.map((p) => (
                  <TR key={p.id}>
                    <TD>
                      <span className="product-cell">
                        <ProductThumb product={p} />
                        <span className="product-cell__name">
                          <Link to={`/app/products/${p.id}`} className="product-cell__link">
                            {p.name}
                          </Link>
                          {compactCatalog && p.brand ? (
                            <span className="product-cell__meta">{p.brand}</span>
                          ) : null}
                          {p.variants.length > 0 ? (
                            <span className="product-cell__meta">
                              {t('catalog.variants.count', { count: p.variants.length })}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </TD>
                    {!compactCatalog ? (
                      <TD>
                        <code className="sku" title={p.id}>
                          {p.id.slice(0, 8)}…
                        </code>
                      </TD>
                    ) : null}
                    <TD>
                      <code className="sku">{p.sku}</code>
                    </TD>
                    <TD>{categoryName(p.categoryId)}</TD>
                    <TD>
                      {formatETB(p.sellingPrice)}
                      {p.compareAtPrice ? (
                        <span className="price-compare">{formatETB(p.compareAtPrice)}</span>
                      ) : null}
                    </TD>
                    {canManage ? <TD>{formatETB(p.costPrice)}</TD> : null}
                    <TD>{branchName}</TD>
                    <TD>
                      <StockBadge product={p} branchId={branchId} />
                    </TD>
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
                          onClick={() => navigate(`/app/products/${p.id}`)}
                        >
                          {t('catalog.actions.view')}
                        </Button>
                        {canManage && p.status !== 'archived' ? (
                          <Button
                            variant="ghost"
                            className="btn--sm"
                            onClick={() => navigate(`/app/products/${p.id}/edit?modal=true`)}
                          >
                            {t('catalog.actions.edit')}
                          </Button>
                        ) : null}
                        {canManage && p.status === 'active' ? (
                          <Button
                            variant="ghost"
                            className="btn--sm"
                            onClick={() => setConfirmArchive(p)}
                          >
                            {t('catalog.actions.archive')}
                          </Button>
                        ) : null}
                        {canManage && p.status === 'archived' ? (
                          <Button
                            variant="ghost"
                            className="btn--sm"
                            onClick={() => setConfirmRestore(p)}
                          >
                            {t('catalog.actions.restore')}
                          </Button>
                        ) : null}
                        {canStock && p.status === 'active' ? (
                          <Button
                            variant="ghost"
                            className="btn--sm"
                            onClick={() =>
                              navigate(
                                `/app/inventory/stock-flow?tab=receive&productId=${p.id}${p.variants[0]?.id ? `&variantId=${p.variants[0].id}` : ''}`,
                              )
                            }
                          >
                            {t('catalog.actions.receiveStock')}
                          </Button>
                        ) : null}
                      </span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
            <p className="catalog-count">{t('catalog.count', { shown: products.length, total })}</p>
          </>
        )}
      </Card>

      {canManage && canRestoreDemo ? (
        <div className="catalog-demo-tools">
          <Button variant="ghost" className="btn--sm" onClick={() => setConfirmReset(true)}>
            {t('catalog.demo.reset')}
          </Button>
        </div>
      ) : null}

      <Dialog
        open={confirmArchive !== null}
        onClose={() => setConfirmArchive(null)}
        title={t('catalog.confirm.archiveTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmArchive(null)}>
              {t('catalog.confirm.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={actionBusy}
              onClick={() => confirmArchive && runStatusChange(confirmArchive, 'archived')}
            >
              {t('catalog.confirm.archive')}
            </Button>
          </>
        }
      >
        <p>{t('catalog.confirm.archiveBody', { name: confirmArchive?.name ?? '' })}</p>
      </Dialog>

      <Dialog
        open={confirmRestore !== null}
        onClose={() => setConfirmRestore(null)}
        title={t('catalog.confirm.restoreTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRestore(null)}>
              {t('catalog.confirm.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={actionBusy}
              onClick={() => confirmRestore && runStatusChange(confirmRestore, 'active')}
            >
              {t('catalog.confirm.restore')}
            </Button>
          </>
        }
      >
        <p>{t('catalog.confirm.restoreBody', { name: confirmRestore?.name ?? '' })}</p>
      </Dialog>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={t('catalog.confirm.resetTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmReset(false)}>
              {t('catalog.confirm.cancel')}
            </Button>
            <Button variant="danger" loading={actionBusy} onClick={runReset}>
              {t('catalog.confirm.reset')}
            </Button>
          </>
        }
      >
        <p>{t('catalog.confirm.resetBody')}</p>
      </Dialog>
    </div>
  );
}

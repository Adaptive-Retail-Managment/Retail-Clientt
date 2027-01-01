import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Badge,
  Card,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { Package, AlertTriangle, XCircle, Clock, PackageOpen, Boxes } from 'lucide-react';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  useBusinessProfile,
  useInventoryService,
  useBalances,
  useMovements,
  useInventorySummary,
} from '../hooks/use-products-inventory';
import { stockStatusOf, type StockBalance } from '../../inventory/api/inventory.types';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import { SummaryCard } from '../../dashboard/components/SummaryCard';
import '../products-inventory.css';

const PAGE_SIZE = 10;

const STOCK_STATUS_FILTERS = ['all', 'in_stock', 'low_stock', 'out_of_stock'] as const;
type StockStatusFilter = (typeof STOCK_STATUS_FILTERS)[number];

function statusFilterFromParam(value: string | null): StockStatusFilter {
  return STOCK_STATUS_FILTERS.includes(value as StockStatusFilter)
    ? (value as StockStatusFilter)
    : 'all';
}

export function ProductsStockUnifiedPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;
  const { service } = useInventoryService();
  const { data: business } = useBusinessProfile(businessId);
  const industry: IndustryId = (business?.industry ?? 'grocery') as IndustryId;

  // Inventory summary KPIs - must call hooks unconditionally
  const summary = useInventorySummary(service, businessId, branchId);

  // Product catalogue preview — the stock-status filter is URL-driven so the
  // Overview cards can deep-link to pre-filtered views (?status=low_stock).
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const statusFilter = statusFilterFromParam(searchParams.get('status'));
  const [page, setPage] = useState(1);

  const setStatusFilter = (value: StockStatusFilter) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === 'all') next.delete('status');
        else next.set('status', value);
        return next;
      },
      { replace: true },
    );
    setPage(1);
  };

  const balanceQuery = useMemo(
    () => ({
      branchId: branchId ?? undefined,
      q: search || undefined,
      status: statusFilter === 'all' ? undefined : statusFilter,
      page,
      pageSize: PAGE_SIZE,
      sort: '-updated' as const,
    }),
    [branchId, search, statusFilter, page],
  );
  const balances = useBalances(service, businessId, balanceQuery);

  // Recent movements
  const movementsQuery = useMemo(
    () => ({
      branchId: branchId ?? undefined,
      page: 1,
      pageSize: 5,
      sort: '-date' as const,
    }),
    [branchId],
  );
  const movements = useMovements(service, businessId, movementsQuery);

  // Low stock items
  const lowStockQuery = useMemo(
    () => ({
      branchId: branchId ?? undefined,
      status: 'low_stock' as const,
      pageSize: 5,
    }),
    [branchId],
  );
  const lowStock = useBalances(service, businessId, lowStockQuery);

  const summaryData = summary.data;
  const balancesData = balances.data;
  const movementsData = movements.data;
  const lowStockData = lowStock.data;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('nav.productsStock')}</h1>
          <p className="page-header__sub">{t('productsInventory.unified.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Link to="/app/products-inventory/catalogue/import" className="button button--secondary">
            Import
          </Link>
          <Link to="/app/products-inventory/catalogue/new" className="button button--primary">
            Add Product
          </Link>
        </div>
      </header>

      {/* Inventory Summary KPIs */}
      <section className="inventory-summary-grid">
        <SummaryCard
          icon={<Package />}
          labelKey="inventory.summary.totalProducts"
          value={String(summaryData?.totalItems ?? 0)}
        />
        <SummaryCard
          icon={<Boxes />}
          labelKey="inventory.summary.totalUnits"
          value={String(summaryData?.totalUnits ?? 0)}
        />
        <SummaryCard
          icon={<PackageOpen />}
          labelKey="inventory.summary.availableUnits"
          value={String(summaryData?.availableUnits ?? 0)}
        />
        <SummaryCard
          icon={<AlertTriangle />}
          labelKey="inventory.summary.lowStock"
          value={String(summaryData?.lowStockItems ?? 0)}
        />
        <SummaryCard
          icon={<XCircle />}
          labelKey="inventory.summary.outOfStock"
          value={String(summaryData?.outOfStockItems ?? 0)}
        />
        {industry === 'pharmacy' && (
          <SummaryCard
            icon={<Clock />}
            labelKey="inventory.summary.expiringSoon"
            value={String(summaryData?.expiringSoonItems ?? 0)}
          />
        )}
      </section>

      {/* Quick Stock Actions */}
      <section className="inventory-quick-actions">
        <Link to="/app/products-inventory/receiving" className="quick-action-card">
          <div className="quick-action-card__icon">📥</div>
          <div className="quick-action-card__content">
            <h3>{t('inventory.receiveStock')}</h3>
            <p>{t('inventory.receiveStockDesc')}</p>
          </div>
        </Link>
        <Link to="/app/products-inventory/transfers" className="quick-action-card">
          <div className="quick-action-card__icon">🔄</div>
          <div className="quick-action-card__content">
            <h3>{t('inventory.transferStock')}</h3>
            <p>{t('inventory.transferStockDesc')}</p>
          </div>
        </Link>
        <Link to="/app/products-inventory/adjustments" className="quick-action-card">
          <div className="quick-action-card__icon">📝</div>
          <div className="quick-action-card__content">
            <h3>{t('inventory.adjustStock')}</h3>
            <p>{t('inventory.adjustStockDesc')}</p>
          </div>
        </Link>
        <Link to="/app/products-inventory/stocktakes" className="quick-action-card">
          <div className="quick-action-card__icon">🔢</div>
          <div className="quick-action-card__content">
            <h3>{t('inventory.countStock')}</h3>
            <p>{t('inventory.countStockDesc')}</p>
          </div>
        </Link>
        <Link to="/app/products-inventory/movements" className="quick-action-card">
          <div className="quick-action-card__icon">📜</div>
          <div className="quick-action-card__content">
            <h3>{t('inventory.viewMovements')}</h3>
            <p>{t('inventory.viewMovementsDesc')}</p>
          </div>
        </Link>
      </section>

      {/* Low Stock Alert */}
      {lowStockData && lowStockData.items.length > 0 && (
        <section className="inventory-alert-section">
          <h2 className="inventory-section__title">⚠️ Low Stock Alert</h2>
          <Card className="inventory-alert-card">
            <Table>
              <THead>
                <TR>
                  <TH>Product</TH>
                  <TH>SKU</TH>
                  <TH>Branch</TH>
                  <TH>Available</TH>
                  <TH>Status</TH>
                  <TH>Actions</TH>
                </TR>
              </THead>
              <TBody>
                {lowStockData.items.map((item) => (
                  <TR key={item.id}>
                    <TD>
                      <Link to={`/app/products-inventory/catalogue/${item.productId}`}>
                        {item.productName}
                      </Link>
                    </TD>
                    <TD>{item.productSku}</TD>
                    <TD>{item.branchId}</TD>
                    <TD>{item.onHand - item.reserved}</TD>
                    <TD>
                      <StockStatusBadge balance={item} />
                    </TD>
                    <TD>
                      <Link
                        className="btn btn--secondary btn--sm"
                        to={`/app/products-inventory/adjustments?productId=${item.productId}`}
                      >
                        Adjust
                      </Link>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </section>
      )}

      {/* Product Catalogue Preview */}
      <section className="inventory-catalogue-section">
        <div className="inventory-section-header">
          <h2 className="inventory-section__title">Product Catalogue</h2>
          <div className="inventory-filters">
            <input
              className="field__input"
              placeholder="Search products..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              className="field__input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StockStatusFilter)}
            >
              <option value="all">All Status</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>
        </div>
        <Card className="inventory-catalogue-card">
          {balances.status === 'loading' || balances.status === 'idle' ? (
            <Skeleton height="18rem" />
          ) : balances.status === 'error' ? (
            <EmptyState title="Failed to load data" />
          ) : !balancesData || balancesData.items.length === 0 ? (
            <EmptyState title="No products found" />
          ) : (
            <>
              <Table>
                <THead>
                  <TR>
                    <TH>Product</TH>
                    <TH>SKU</TH>
                    <TH>Category</TH>
                    <TH>Variant</TH>
                    <TH>Branch</TH>
                    <TH>On Hand</TH>
                    <TH>Available</TH>
                    <TH>Status</TH>
                    <TH>Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {balancesData.items.map((item) => (
                    <TR key={item.id}>
                      <TD>
                        <Link to={`/app/products-inventory/catalogue/${item.productId}`}>
                          {item.productName}
                        </Link>
                      </TD>
                      <TD>{item.productSku}</TD>
                      <TD>{item.categoryId || '—'}</TD>
                      <TD>{item.variantName || '—'}</TD>
                      <TD>{item.branchId}</TD>
                      <TD>{item.onHand}</TD>
                      <TD>{item.onHand - item.reserved}</TD>
                      <TD>
                        <StockStatusBadge balance={item} />
                      </TD>
                      <TD>
                        <div className="button-group">
                          <Link
                            className="btn btn--secondary btn--sm"
                            to={`/app/products-inventory/catalogue/${item.productId}`}
                          >
                            View
                          </Link>
                          <Link
                            className="btn btn--secondary btn--sm"
                            to={`/app/products-inventory/catalogue/${item.productId}/edit`}
                          >
                            Edit
                          </Link>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              <Pagination
                page={balancesData.page}
                pageCount={Math.max(1, Math.ceil(balancesData.total / balancesData.pageSize))}
                onPageChange={setPage}
              />
            </>
          )}
        </Card>
      </section>

      {/* Recent Movements */}
      {movementsData && movementsData.items.length > 0 && (
        <section className="inventory-movements-section">
          <h2 className="inventory-section__title">Recent Movements</h2>
          <Card className="inventory-movements-card">
            <Table>
              <THead>
                <TR>
                  <TH>Product</TH>
                  <TH>Type</TH>
                  <TH>Qty Change</TH>
                  <TH>Before</TH>
                  <TH>After</TH>
                  <TH>Performed By</TH>
                  <TH>Date</TH>
                </TR>
              </THead>
              <TBody>
                {movementsData.items.map((movement) => (
                  <TR key={movement.id}>
                    <TD>{movement.productName}</TD>
                    <TD>
                      <Badge tone="neutral">{movement.type}</Badge>
                    </TD>
                    <TD className={movement.qtyDelta >= 0 ? 'positive' : 'negative'}>
                      {movement.qtyDelta >= 0 ? '+' : ''}
                      {movement.qtyDelta}
                    </TD>
                    <TD>{movement.onHandBefore}</TD>
                    <TD>{movement.onHandAfter}</TD>
                    <TD>{movement.performedBy}</TD>
                    <TD>{new Date(movement.createdAt).toLocaleString()}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </section>
      )}
    </div>
  );
}
function StockStatusBadge({ balance }: { balance: StockBalance }) {
  const status = stockStatusOf(balance);
  const tone =
    status === 'in_stock'
      ? 'success'
      : status === 'low_stock'
        ? 'warning'
        : status === 'out_of_stock'
          ? 'danger'
          : 'neutral';
  return <Badge tone={tone}>{status.replace('_', ' ')}</Badge>;
}

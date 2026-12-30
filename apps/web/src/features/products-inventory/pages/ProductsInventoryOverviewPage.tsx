import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Button, Card, EmptyState, Skeleton } from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getCatalogService } from '../../../lib/service-factories';
import { useCatalog } from '../../catalog/hooks/use-catalog';
import {
  useBusinessProfile,
  useInventoryService,
  useInventorySummary,
  useMovements,
} from '../hooks/use-products-inventory';
import type { InventorySummary } from '../../inventory/api/inventory.types';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import { STOCK_METRIC_ORDER, type StockMetric } from '../../inventory/lib/stock-metric-order';
import { formatETB } from '../../dashboard/lib/format';

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: string;
}) {
  return (
    <Card className="pi-summary-card">
      <span className="pi-summary-card__value" data-tone={tone}>
        {value}
      </span>
      <span className="pi-summary-card__label">{label}</span>
    </Card>
  );
}

function StockMetrics({
  summary: s,
  industry,
}: {
  summary: InventorySummary;
  industry: IndustryId;
}) {
  const { t } = useTranslation();
  const values: Record<StockMetric, number> = {
    items: s.totalItems,
    units: s.totalUnits,
    available: s.availableUnits,
    lowStock: s.lowStockItems,
    outOfStock: s.outOfStockItems,
    quarantined: s.quarantinedUnits,
    pendingWork: s.pendingStocktakes + s.pendingTransfers + s.pendingReceiving,
    expiringSoon: s.expiringSoonItems,
  };
  const cards = (metrics: readonly StockMetric[]) =>
    metrics.map((metric) => (
      <SummaryCard
        key={metric}
        label={t(`inventory.summary.${metric}` as TranslationKey)}
        value={values[metric]}
        tone={
          values[metric] > 0 && metric === 'outOfStock'
            ? 'danger'
            : values[metric] > 0 && ['lowStock', 'quarantined', 'expiringSoon'].includes(metric)
              ? 'warning'
              : undefined
        }
      />
    ));
  const order = STOCK_METRIC_ORDER[industry];
  return (
    <>
      <div className="pi-summary-grid">{cards(order.slice(0, 4))}</div>
      <details className="ui-card">
        <summary>{t('inventory.summary.more')}</summary>
        <div className="pi-summary-grid">{cards(order.slice(4))}</div>
      </details>
    </>
  );
}

function PendingRow({ to, label, count }: { to: string; label: string; count: number }) {
  if (count === 0) return null;
  return (
    <Link to={to} className="pi-pending-row">
      <span>{label}</span>
      <Badge tone="warning">{count}</Badge>
    </Link>
  );
}

/**
 * Unified Products & Inventory overview — combines product catalog metrics
 * with inventory stock metrics for a complete at-a-glance view.
 */
export function ProductsInventoryOverviewPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const { service } = useInventoryService();
  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

  const profile = useBusinessProfile(businessId);
  const inventorySummary = useInventorySummary(service, businessId, branchId);
  const movements = useMovements(service, businessId, { page: 1, pageSize: 5 });

  // Catalog summary
  const catalogService = getCatalogService();
  const catalogQuery = { page: 1, pageSize: 1 };
  const catalog = useCatalog({ businessId, query: catalogQuery, service: catalogService });

  const branchName = branchId
    ? profile.data?.branches.find((b) => b.branchId === branchId)?.branchName
    : null;

  const s: InventorySummary | null = inventorySummary.data;
  const catalogSummary = catalog.summary;

  // Combined metrics
  const productMetrics = catalogSummary
    ? [
        { label: t('catalog.summary.total'), value: catalogSummary.totalProducts },
        { label: t('catalog.summary.active'), value: catalogSummary.activeProducts },
        { label: t('catalog.summary.lowStock'), value: catalogSummary.lowStockProducts },
        { label: t('catalog.summary.outOfStock'), value: catalogSummary.outOfStockProducts },
      ]
    : [];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('productsInventory.overview.title')}</h1>
          <p className="page-header__sub">
            {branchName
              ? t('productsInventory.overview.subtitleBranch', { branch: branchName })
              : t('productsInventory.overview.subtitleAll')}
          </p>
        </div>
        <div className="page-header__actions">
          <Button variant="secondary" onClick={() => navigate('/app/products-inventory/catalogue')}>
            {t('productsInventory.overview.manageProducts')}
          </Button>
          <Button variant="secondary" onClick={() => navigate('/app/products-inventory/stock')}>
            {t('productsInventory.overview.manageStock')}
          </Button>
          <Button
            variant="primary"
            onClick={() => navigate('/app/products-inventory/catalogue/new')}
          >
            {t('catalog.addProduct')}
          </Button>
        </div>
      </header>

      {/* Product Metrics */}
      {productMetrics.length > 0 ? (
        <div className="pi-summary-grid">
          {productMetrics.map((card) => (
            <SummaryCard key={card.label} label={card.label} value={card.value} />
          ))}
        </div>
      ) : null}

      {/* Inventory Metrics */}
      {inventorySummary.status === 'loading' || inventorySummary.status === 'idle' ? (
        <div className="pi-summary-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} height="5rem" />
          ))}
        </div>
      ) : inventorySummary.status === 'error' || !s ? (
        <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
      ) : (
        <StockMetrics summary={s} industry={profile.data?.industry ?? 'grocery'} />
      )}

      {/* Pending Work */}
      {s ? (
        <Card>
          <h2 className="pi-card-title">{t('productsInventory.overview.pendingWork')}</h2>
          <div className="pi-pending-list">
            <PendingRow
              to="/app/products-inventory/stocktakes"
              label={t('inventory.overview.pendingStocktakes')}
              count={s.pendingStocktakes}
            />
            <PendingRow
              to="/app/products-inventory/receiving"
              label={t('inventory.overview.pendingReceiving')}
              count={s.pendingReceiving}
            />
            {profile.data?.industry === 'pharmacy' ? (
              <PendingRow
                to="/app/products-inventory/expiry"
                label={t('inventory.overview.expiryReports')}
                count={s.expiringSoonItems}
              />
            ) : null}
            {s.pendingStocktakes + s.pendingReceiving === 0 &&
            (profile.data?.industry !== 'pharmacy' || s.expiringSoonItems === 0) ? (
              <p className="muted">{t('inventory.overview.allClear')}</p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* Recent Movements */}
      <Card>
        <h2 className="pi-card-title">{t('productsInventory.overview.recentMovements')}</h2>
        {movements.status === 'ready' && movements.data && movements.data.items.length > 0 ? (
          <ul className="pi-movement-list">
            {movements.data.items.map((m) => (
              <li key={m.id} className="pi-movement-item">
                <div>
                  <strong>{m.productName}</strong>
                  {m.variantName ? <span className="muted"> — {m.variantName}</span> : null}
                  <div className="muted pi-movement-meta">
                    {new Date(m.createdAt).toLocaleString()} · {m.performedBy}
                  </div>
                </div>
                <div className="pi-movement-qty">
                  <Badge tone={m.qtyDelta >= 0 ? 'success' : 'danger'}>
                    {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                  </Badge>
                  <span className="muted">
                    {t(`inventory.movement.type.${m.type}` as TranslationKey)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t('inventory.overview.noMovements')}</p>
        )}
        <Link to="/app/products-inventory/movements" className="pi-card-link">
          {t('productsInventory.overview.viewAllMovements')}
        </Link>
      </Card>
    </div>
  );
}

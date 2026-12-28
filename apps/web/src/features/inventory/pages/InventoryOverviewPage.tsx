import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Card, EmptyState, Skeleton } from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  useBusinessProfile,
  useInventoryService,
  useInventorySummary,
  useMovements,
} from '../hooks/use-inventory';
import type { InventorySummary } from '../api/inventory.types';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import { STOCK_METRIC_ORDER, type StockMetric } from '../lib/stock-metric-order';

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
    <Card className="inv-summary-card">
      <span className="inv-summary-card__value" data-tone={tone}>
        {value}
      </span>
      <span className="inv-summary-card__label">{label}</span>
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
      <div className="inv-summary-grid">{cards(order.slice(0, 4))}</div>
      <details className="ui-card">
        <summary>{t('inventory.summary.more')}</summary>
        <div className="inv-summary-grid">{cards(order.slice(4))}</div>
      </details>
    </>
  );
}

function PendingRow({ to, label, count }: { to: string; label: string; count: number }) {
  if (count === 0) return null;
  return (
    <Link to={to} className="inv-pending-row">
      <span>{label}</span>
      <Badge tone="warning">{count}</Badge>
    </Link>
  );
}

/**
 * Inventory overview â€” headline metrics for the active business/branch plus
 * pending workflow queues and the latest stock movements. All numbers come
 * from InventoryService.getSummary / listMovements â€” no hardcoded stats.
 */
export function InventoryOverviewPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { service } = useInventoryService();
  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

  const profile = useBusinessProfile(businessId);
  const summary = useInventorySummary(service, businessId, branchId);
  const movements = useMovements(service, businessId, { page: 1, pageSize: 8 });

  const branchName = branchId
    ? profile.data?.branches.find((b) => b.branchId === branchId)?.branchName
    : null;

  const s: InventorySummary | null = summary.data;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.overview.title')}</h1>
          <p className="page-header__sub">
            {branchName
              ? t('inventory.overview.subtitleBranch', { branch: branchName })
              : t('inventory.overview.subtitleAll')}
          </p>
        </div>
      </header>

      {summary.status === 'loading' || summary.status === 'idle' ? (
        <div className="inv-summary-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} height="5rem" />
          ))}
        </div>
      ) : summary.status === 'error' || !s ? (
        <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
      ) : (
        <>
          <StockMetrics summary={s} industry={profile.data?.industry ?? 'grocery'} />

          <div className="inv-overview-cols">
            <Card>
              <h2 className="inv-card-title">{t('inventory.overview.pending')}</h2>
              <div className="inv-pending-list">
                <PendingRow
                  to="/app/inventory/stocktakes"
                  label={t('inventory.overview.pendingStocktakes')}
                  count={s.pendingStocktakes}
                />
                <PendingRow
                  to="/app/inventory/transfers"
                  label={t('inventory.overview.pendingTransfers')}
                  count={s.pendingTransfers}
                />
                <PendingRow
                  to="/app/inventory/receiving"
                  label={t('inventory.overview.pendingReceiving')}
                  count={s.pendingReceiving}
                />
                {profile.data?.industry === 'pharmacy' ? (
                  <PendingRow
                    to="/app/inventory/expiry"
                    label={t('inventory.overview.expiryReports')}
                    count={s.expiringSoonItems}
                  />
                ) : null}
                {s.pendingStocktakes + s.pendingTransfers + s.pendingReceiving === 0 &&
                (profile.data?.industry !== 'pharmacy' || s.expiringSoonItems === 0) ? (
                  <p className="muted">{t('inventory.overview.allClear')}</p>
                ) : null}
              </div>
            </Card>

            <Card>
              <h2 className="inv-card-title">{t('inventory.overview.recentMovements')}</h2>
              {movements.status === 'ready' && movements.data && movements.data.items.length > 0 ? (
                <ul className="inv-movement-list">
                  {movements.data.items.map((m) => (
                    <li key={m.id} className="inv-movement-item">
                      <div>
                        <strong>{m.productName}</strong>
                        {m.variantName ? <span className="muted"> â€” {m.variantName}</span> : null}
                        <div className="muted inv-movement-meta">
                          {new Date(m.createdAt).toLocaleString()} Â· {m.performedBy}
                        </div>
                      </div>
                      <div className="inv-movement-qty">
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
              <Link to="/app/inventory/movements" className="inv-card-link">
                {t('inventory.overview.viewAll')}
              </Link>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

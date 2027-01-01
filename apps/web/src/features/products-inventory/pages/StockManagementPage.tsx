/**
 * Stock Operations unified workspace — provides operational access to
 * transfers, adjustments, stock counts, and movement history.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Badge, Card, Table, TBody, TD, TH, THead, TR } from '../../../components/ui';
import {
  useInventoryService,
  useTransfers,
  useStocktakes,
  useMovements,
} from '../../inventory/hooks/use-inventory';
import { useWorkspace } from '../../../app/contexts/workspace';
import type { StockTransfer, StockMovement } from '../../inventory/api/inventory.types';
import {
  ArrowRightLeft,
  Wrench,
  ClipboardList,
  Activity,
  CheckCircle,
  BarChart3,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import '../products-inventory.css';

function SummaryCard({
  label,
  value,
  icon: Icon,
  tone = 'default',
  to,
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  to?: string;
}) {
  const content = (
    <div className={`inventory-summary-card inventory-summary-card--${tone}`}>
      <div className="inventory-summary-card__icon">
        <Icon />
      </div>
      <div className="inventory-summary-card__content">
        <div className="inventory-summary-card__value">{value}</div>
        <div className="inventory-summary-card__label">{label}</div>
      </div>
    </div>
  );

  return to ? <Link to={to}>{content}</Link> : content;
}

export function StockManagementPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { service } = useInventoryService();
  const businessId = workspace.activeBusinessId;

  const transfers = useTransfers(service, businessId);
  const stocktakes = useStocktakes(service, businessId);
  const movements = useMovements(service, businessId, { page: 1, pageSize: 5 });

  const summary = useMemo(() => {
    const pendingTransfers = (transfers.data ?? []).filter(
      (t) => t.status === 'requested' || t.status === 'approved' || t.status === 'in_transit',
    ).length;
    const activeStocktakes = (stocktakes.data ?? []).filter(
      (s) => s.status === 'in_progress' || s.status === 'pending_review',
    ).length;
    const recentMovements = movements.data?.items.length ?? 0;

    return {
      totalTransfers: transfers.data?.length ?? 0,
      pendingTransfers,
      totalStocktakes: stocktakes.data?.length ?? 0,
      activeStocktakes,
      recentMovements,
    };
  }, [transfers.data, stocktakes.data, movements.data]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('nav.stockOperations')}</h1>
          <p className="page-header__sub">
            Manage stock transfers, adjustments, counts, and movement history
          </p>
        </div>
      </header>

      {/* Stock Operations Summary */}
      <section className="inventory-summary-grid">
        <SummaryCard
          label="Pending Transfers"
          value={summary.pendingTransfers}
          icon={ArrowRightLeft}
          tone={summary.pendingTransfers > 0 ? 'warning' : 'default'}
          to="/app/products-inventory/transfers"
        />
        <SummaryCard
          label="Active Stock Counts"
          value={summary.activeStocktakes}
          icon={ClipboardList}
          tone={summary.activeStocktakes > 0 ? 'warning' : 'default'}
          to="/app/products-inventory/stocktakes"
        />
        <SummaryCard
          label="Total Transfers"
          value={summary.totalTransfers}
          icon={Activity}
          to="/app/products-inventory/transfers"
        />
        <SummaryCard
          label="Total Stock Counts"
          value={summary.totalStocktakes}
          icon={CheckCircle}
          to="/app/products-inventory/stocktakes"
        />
      </section>

      {/* Primary Actions */}
      <section className="inventory-actions-section">
        <h2 className="inventory-section__title">Quick Actions</h2>
        <div className="inventory-actions-grid">
          <Link to="/app/products-inventory/transfers" className="inventory-action-card">
            <div className="inventory-action-card__icon">
              <ArrowRightLeft />
            </div>
            <div className="inventory-action-card__content">
              <h3>Stock Transfer</h3>
              <p>Move stock between branches</p>
            </div>
          </Link>
          <Link to="/app/products-inventory/adjustments" className="inventory-action-card">
            <div className="inventory-action-card__icon">
              <Wrench />
            </div>
            <div className="inventory-action-card__content">
              <h3>Stock Adjustment</h3>
              <p>Correct stock levels manually</p>
            </div>
          </Link>
          <Link to="/app/products-inventory/stocktakes" className="inventory-action-card">
            <div className="inventory-action-card__icon">
              <ClipboardList />
            </div>
            <div className="inventory-action-card__content">
              <h3>Stock Count</h3>
              <p>Perform physical inventory counts</p>
            </div>
          </Link>
          <Link to="/app/products-inventory/movements" className="inventory-action-card">
            <div className="inventory-action-card__icon">
              <BarChart3 />
            </div>
            <div className="inventory-action-card__content">
              <h3>Movement History</h3>
              <p>View all stock movements</p>
            </div>
          </Link>
        </div>
      </section>

      {/* Recent Movements */}
      {movements.data && movements.data.items.length > 0 && (
        <section className="inventory-movements-section">
          <h2 className="inventory-section__title">Recent Stock Movements</h2>
          <Card className="inventory-movements-card">
            <Table>
              <THead>
                <TR>
                  <TH>Product</TH>
                  <TH>Type</TH>
                  <TH>Qty Change</TH>
                  <TH>Branch</TH>
                  <TH>Date</TH>
                </TR>
              </THead>
              <TBody>
                {movements.data.items.map((movement: StockMovement) => (
                  <TR key={movement.id}>
                    <TD>{movement.productName}</TD>
                    <TD>
                      <Badge tone="neutral">{movement.type}</Badge>
                    </TD>
                    <TD className={movement.qtyDelta >= 0 ? 'positive' : 'negative'}>
                      {movement.qtyDelta >= 0 ? '+' : ''}
                      {movement.qtyDelta}
                    </TD>
                    <TD>{movement.branchId}</TD>
                    <TD>{new Date(movement.createdAt).toLocaleDateString()}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        </section>
      )}

      {/* Pending Transfers */}
      {transfers.data &&
        transfers.data.filter(
          (t) => t.status === 'requested' || t.status === 'approved' || t.status === 'in_transit',
        ).length > 0 && (
          <section className="inventory-movements-section">
            <h2 className="inventory-section__title">Pending Transfers</h2>
            <Card className="inventory-movements-card">
              <Table>
                <THead>
                  <TR>
                    <TH>ID</TH>
                    <TH>From Branch</TH>
                    <TH>To Branch</TH>
                    <TH>Status</TH>
                    <TH>Created</TH>
                  </TR>
                </THead>
                <TBody>
                  {transfers.data
                    .filter(
                      (t: StockTransfer) =>
                        t.status === 'requested' ||
                        t.status === 'approved' ||
                        t.status === 'in_transit',
                    )
                    .slice(0, 5)
                    .map((transfer: StockTransfer) => (
                      <TR key={transfer.id}>
                        <TD>{transfer.id}</TD>
                        <TD>{transfer.fromBranchId}</TD>
                        <TD>{transfer.toBranchId}</TD>
                        <TD>
                          <Badge tone="warning">{transfer.status}</Badge>
                        </TD>
                        <TD>{new Date(transfer.createdAt).toLocaleDateString()}</TD>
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

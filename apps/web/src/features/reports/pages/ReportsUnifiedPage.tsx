import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useReportsService, useInventoryReport, useSalesReport } from '../hooks/use-reports';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  Package,
  AlertTriangle,
  XCircle,
  ShoppingCart,
  DollarSign,
  TrendingUp,
  BarChart3,
  Brain,
  ClipboardList,
  Activity,
  Lightbulb,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import '../reports.css';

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
    <div className={`reports-summary-card reports-summary-card--${tone}`}>
      <div className="reports-summary-card__icon">
        <Icon />
      </div>
      <div className="reports-summary-card__content">
        <div className="reports-summary-card__value">{value}</div>
        <div className="reports-summary-card__label">{label}</div>
      </div>
    </div>
  );

  return to ? <Link to={to}>{content}</Link> : content;
}

function ActionCard({
  title,
  description,
  to,
  icon: Icon,
}: {
  title: string;
  description: string;
  to: string;
  icon: LucideIcon;
}) {
  return (
    <Link to={to} className="reports-action-card">
      <div className="reports-action-card__icon">
        <Icon />
      </div>
      <div className="reports-action-card__content">
        <h3 className="reports-action-card__title">{title}</h3>
        <p className="reports-action-card__description">{description}</p>
      </div>
    </Link>
  );
}

export function ReportsUnifiedPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { service, businessId } = useReportsService();

  const inventoryReport = useInventoryReport(service, businessId, {
    branchId: workspace.activeBranchId ?? undefined,
  });
  const salesReport = useSalesReport(service, businessId, {
    branchId: workspace.activeBranchId ?? undefined,
  });

  const summary = useMemo(() => {
    const invData = inventoryReport.data;
    const salesData = salesReport.data;

    return {
      totalProducts: invData?.trackedItems ?? 0,
      totalStockValue: invData?.valuation ?? 0,
      lowStockItems: invData?.lowStockItems ?? 0,
      outOfStockItems: invData?.outOfStockItems ?? 0,
      totalSales: salesData?.transactions ?? 0,
      totalRevenue: salesData?.netSales ?? 0,
    };
  }, [inventoryReport.data, salesReport.data]);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('reports.title')}</h1>
          <p className="page-header__sub">{t('reports.subtitle')}</p>
        </div>
      </header>

      {/* Reports Summary KPIs */}
      <section className="reports-summary-grid">
        <SummaryCard
          label="Total Products"
          value={summary.totalProducts}
          icon={Package}
          to="/app/reports/overview"
        />
        <SummaryCard
          label="Stock Value"
          value={summary.totalStockValue.toLocaleString()}
          icon={DollarSign}
          to="/app/reports/inventory"
        />
        <SummaryCard
          label="Low Stock Items"
          value={summary.lowStockItems}
          icon={AlertTriangle}
          tone={summary.lowStockItems > 0 ? 'warning' : 'default'}
          to="/app/reports/inventory"
        />
        <SummaryCard
          label="Out of Stock"
          value={summary.outOfStockItems}
          icon={XCircle}
          tone={summary.outOfStockItems > 0 ? 'danger' : 'default'}
          to="/app/reports/products"
        />
        <SummaryCard
          label="Total Sales"
          value={summary.totalSales}
          icon={ShoppingCart}
          to="/app/reports/sales"
        />
        <SummaryCard
          label="Total Revenue"
          value={summary.totalRevenue.toLocaleString()}
          icon={TrendingUp}
          tone="success"
          to="/app/reports/sales"
        />
      </section>

      {/* Inventory Reports */}
      <section className="reports-actions-section">
        <h2 className="reports-actions-section__title">Inventory Reports</h2>
        <div className="reports-actions-grid">
          <ActionCard
            title="Overview"
            description="Key inventory metrics and summaries"
            to="/app/reports/overview"
            icon={BarChart3}
          />
          <ActionCard
            title="Stock Reports"
            description="Stock valuation, movements, and counts"
            to="/app/reports/inventory"
            icon={Package}
          />
          <ActionCard
            title="Product Performance"
            description="Top products, slow movers, and out-of-stock"
            to="/app/reports/products"
            icon={TrendingUp}
          />
          <ActionCard
            title="Branch Comparison"
            description="Compare performance across branches"
            to="/app/reports/branches"
            icon={Activity}
          />
        </div>
      </section>

      {/* Sales Reports */}
      <section className="reports-actions-section">
        <h2 className="reports-actions-section__title">Sales Reports</h2>
        <div className="reports-actions-grid">
          <ActionCard
            title="Sales Overview"
            description="Sales trends and transaction history"
            to="/app/reports/sales"
            icon={DollarSign}
          />
          <ActionCard
            title="Activity Log"
            description="Recent inventory and sales activity"
            to="/app/reports/activity"
            icon={ClipboardList}
          />
        </div>
      </section>

      {/* AI Intelligence */}
      <section className="reports-actions-section">
        <h2 className="reports-actions-section__title">AI Intelligence</h2>
        <div className="reports-actions-grid">
          <ActionCard
            title="Forecasts"
            description="Demand forecasting and predictions"
            to="/app/reports/forecasts"
            icon={Lightbulb}
          />
          <ActionCard
            title="Recommendations"
            description="Stock replenishment and optimization tips"
            to="/app/reports/recommendations"
            icon={Brain}
          />
        </div>
      </section>
    </div>
  );
}

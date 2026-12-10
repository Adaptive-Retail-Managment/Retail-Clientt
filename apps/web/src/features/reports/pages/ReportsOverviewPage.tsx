import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Alert, Badge } from '../../../components/ui';
import {
  KpiCard,
  ReportSection,
  ReportState,
  ReportSkeleton,
  StatusPill,
  etb,
  num,
} from '../components/report-ui';
import { EMPTY_FILTERS, toQuery } from '../components/ReportFilters';
import {
  useActivityReport,
  useInventoryReport,
  usePurchasingReport,
  useReportsService,
  useSalesReport,
  type ReportState as ReportLoadState,
} from '../hooks/use-reports';
import { useReportFilterOptions } from '../hooks/use-report-options';
import { formatDateTime } from '../utils/report-utils';
import type { ActivityKind } from '../api/reports.types';
import type { TranslationKey } from '../../../lib/i18n/en';

const KIND_KEY: Record<ActivityKind, TranslationKey> = {
  sale: 'reports.activity.kind.sale',
  return: 'reports.activity.kind.return',
  movement: 'reports.activity.kind.movement',
  stocktake: 'reports.activity.kind.stocktake',
  transfer: 'reports.activity.kind.transfer',
  receiving: 'reports.activity.kind.receiving',
  purchase_order: 'reports.activity.kind.purchase_order',
  reconciliation: 'reports.activity.kind.reconciliation',
};

/** Reports landing: cross-domain KPIs computed from live service data. */
export function ReportsOverviewPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);

  const todayQuery = {
    ...toQuery({ ...EMPTY_FILTERS, preset: 'today' }),
    branchId: ctx.branchId ?? undefined,
  };
  const sales = useSalesReport(ctx.service, ctx.businessId, todayQuery);
  const inventory = useInventoryReport(ctx.service, ctx.businessId, {});
  const purchasing = usePurchasingReport(
    ctx.canViewPurchasing ? ctx.service : null,
    ctx.businessId,
    {},
  );
  const activity = useActivityReport(ctx.service, ctx.businessId, {});

  const busy = (s: ReportLoadState<unknown>) => s.status === 'loading' || s.status === 'idle';
  const anyLoading =
    busy(sales) || busy(inventory) || busy(activity) || (ctx.canViewPurchasing && busy(purchasing));
  const anyError = [sales, inventory, activity].some((r) => r.status === 'error');

  return (
    <div className="reports-page">
      {anyError ? <Alert tone="warning">{t('reports.overview.partialError')}</Alert> : null}
      {anyLoading ? <ReportSkeleton rows={3} /> : null}

      <div className="report-kpi-grid">
        <ReportState
          status={sales.status}
          isEmpty={!sales.data?.transactions}
          emptyKey="reports.sales.empty"
        >
          <KpiCard
            labelKey="reports.overview.todayNet"
            value={etb(sales.data?.netSales, locale)}
            hintKey="reports.overview.todayHint"
          />
        </ReportState>
        <ReportState status={sales.status}>
          <KpiCard
            labelKey="reports.overview.todayTransactions"
            value={num(sales.data?.transactions, locale)}
          />
        </ReportState>
        <ReportState status={inventory.status}>
          <KpiCard
            labelKey="reports.overview.lowStock"
            value={num(inventory.data?.lowStockItems, locale)}
            tone={(inventory.data?.lowStockItems ?? 0) > 0 ? 'warn' : 'default'}
          />
        </ReportState>
        <ReportState status={inventory.status}>
          <KpiCard
            labelKey="reports.overview.outOfStock"
            value={num(inventory.data?.outOfStockItems, locale)}
            tone={(inventory.data?.outOfStockItems ?? 0) > 0 ? 'bad' : 'default'}
          />
        </ReportState>
        {ctx.canViewPurchasing ? (
          <ReportState status={purchasing.status}>
            <KpiCard
              labelKey="reports.overview.pendingPOs"
              value={num(
                (purchasing.data?.pendingApprovalCount ?? 0) +
                  (purchasing.data?.orderedCount ?? 0) +
                  (purchasing.data?.partiallyReceivedCount ?? 0),
                locale,
              )}
              hintKey="reports.overview.pendingPOsHint"
            />
          </ReportState>
        ) : null}
        <ReportState status={activity.status}>
          <KpiCard
            labelKey="reports.overview.openExceptions"
            value={num(activity.data?.openExceptions, locale)}
            tone={(activity.data?.openExceptions ?? 0) > 0 ? 'warn' : 'default'}
          />
        </ReportState>
      </div>

      <div className="reports-grid-2">
        <ReportSection
          titleKey="reports.overview.activityTitle"
          subtitleKey="reports.overview.activitySub"
        >
          <ReportState
            status={activity.status}
            isEmpty={!activity.data?.entries.length}
            emptyKey="reports.activity.empty"
          >
            <ul className="report-activity">
              {activity.data?.entries.slice(0, 8).map((e) => (
                <li key={e.id}>
                  {e.href ? <Link to={e.href}>{e.label}</Link> : <span>{e.label}</span>}
                  <Badge tone="neutral">{t(KIND_KEY[e.kind])}</Badge>
                  <StatusPill status={e.status} />
                  <time>{formatDateTime(e.at, locale)}</time>
                </li>
              ))}
            </ul>
          </ReportState>
        </ReportSection>

        <ReportSection titleKey="reports.overview.quickTitle">
          <nav className="report-quicklinks">
            <Link to="/app/reports/sales">{t('reports.tabs.sales')}</Link>
            <Link to="/app/reports/inventory">{t('reports.tabs.inventory')}</Link>
            <Link to="/app/reports/products">{t('reports.tabs.products')}</Link>
            {ctx.canViewPurchasing ? (
              <Link to="/app/reports/purchasing">{t('reports.tabs.purchasing')}</Link>
            ) : null}
            <Link to="/app/reports/branches">{t('reports.tabs.branches')}</Link>
            <Link to="/app/reports/activity">{t('reports.tabs.activity')}</Link>
          </nav>
          {options.branches.length > 1 && !ctx.canViewBusiness ? (
            <p className="report-note">{t('reports.branchScope.note')}</p>
          ) : null}
        </ReportSection>
      </div>
    </div>
  );
}

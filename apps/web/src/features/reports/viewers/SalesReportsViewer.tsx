import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Table, THead, TBody, TR, TH, TD } from '../../../components/ui';
import { SalesChart } from '../../dashboard/components/SalesChart';
import {
  BarRow,
  CsvButton,
  KpiCard,
  ReportSection,
  ReportState,
  etb,
  num,
} from '../components/report-ui';
import {
  EMPTY_FILTERS,
  ReportFilters,
  toQuery,
  type ReportFilterState,
} from '../components/ReportFilters';
import { useReportFilterOptions } from '../hooks/use-report-options';
import {
  useBranchComparison,
  useProductReport,
  useReportsService,
  useSalesReport,
} from '../hooks/use-reports';
import { downloadCsv, toCsv } from '../utils/report-utils';
import type { ReportQuery, SalesDayPoint } from '../api/reports.types';
import { ReportViewerDialog } from './viewer-shell';

const SALES_STATUS_OPTIONS = [
  { value: 'completed', labelKey: 'reports.sales.status.completed' as TranslationKey },
  { value: 'voided', labelKey: 'reports.sales.status.voided' as TranslationKey },
  { value: 'all', labelKey: 'reports.sales.status.all' as TranslationKey },
];

/** The equal-length window immediately before [from, to]. */
function previousRange(q: ReportQuery): ReportQuery | null {
  if (!q.from || !q.to) return null;
  const fromMs = new Date(q.from).getTime();
  const toMs = new Date(q.to).getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return null;
  const span = toMs - fromMs;
  return {
    ...q,
    from: new Date(fromMs - span).toISOString(),
    to: new Date(fromMs).toISOString(),
  };
}

function isoWeekStart(dateIso: string): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

interface PeriodRow {
  key: string;
  label: string;
  gross: number;
  refunds: number;
  net: number;
  transactions: number;
}

function aggregateDays(days: SalesDayPoint[], grain: 'week' | 'month'): PeriodRow[] {
  const map = new Map<string, PeriodRow>();
  for (const p of days) {
    const key = grain === 'week' ? isoWeekStart(p.date) : p.date.slice(0, 7);
    const row =
      map.get(key) ??
      ({
        key,
        label: grain === 'week' ? key : key,
        gross: 0,
        refunds: 0,
        net: 0,
        transactions: 0,
      } satisfies PeriodRow);
    row.gross += p.gross;
    row.refunds += p.refunds;
    row.net += p.net;
    row.transactions += p.transactions;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

function DeltaBadge({ current, previous }: { current: number; previous: number }) {
  const { t } = useTranslation();
  if (previous === 0) {
    return <span className="report-note">{t('reports.sales.compare.na')}</span>;
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const cls = pct >= 0 ? 'ri-delta ri-delta--up' : 'ri-delta ri-delta--down';
  return (
    <span className={cls}>
      {pct >= 0 ? '+' : ''}
      {pct.toFixed(1)}%
    </span>
  );
}

/**
 * Sales Reports Action Viewer — overview KPIs, previous-period comparison,
 * daily/weekly/monthly summaries, product/category/branch analysis and
 * transaction-status transparency. Read-only: POS owns all sale operations.
 */
export function SalesReportsViewer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const prevQuery = useMemo(() => previousRange(query), [query]);

  const report = useSalesReport(open ? ctx.service : null, ctx.businessId, query);
  const prevReport = useSalesReport(
    open && prevQuery ? ctx.service : null,
    ctx.businessId,
    prevQuery ?? {},
  );
  const productReport = useProductReport(open ? ctx.service : null, ctx.businessId, query);
  const comparison = useBranchComparison(open ? ctx.service : null, ctx.businessId, query);
  const d = report.data;
  const prev = prevReport.data;
  const pd = productReport.data;
  const cd = comparison.data;

  const chartPoints = useMemo(
    () => (d?.byDay ?? []).map((p) => ({ date: p.date, total: p.net })),
    [d],
  );
  const weekly = useMemo(() => aggregateDays(d?.byDay ?? [], 'week'), [d]);
  const monthly = useMemo(() => aggregateDays(d?.byDay ?? [], 'month'), [d]);

  const branchName = (id: string) => options.branches.find((b) => b.id === id)?.label ?? id;
  const methodLabel = (m: string) =>
    t((m === 'card' ? 'reports.sales.method.card' : 'reports.sales.method.cash') as TranslationKey);

  const exportCsv = () => {
    if (!d) return;
    const headers = [
      t('reports.sales.csv.date'),
      t('reports.sales.csv.gross'),
      t('reports.sales.csv.discounts'),
      t('reports.sales.csv.refunds'),
      t('reports.sales.csv.net'),
      t('reports.sales.csv.transactions'),
    ];
    const rows = d.byDay.map((p) => [
      p.date,
      p.gross,
      p.discounts,
      p.refunds,
      p.net,
      p.transactions,
    ]);
    downloadCsv(`sales-report-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows));
  };

  const periodTable = (rows: PeriodRow[], grain: 'week' | 'month') =>
    rows.length === 0 ? (
      <p className="report-note">{t('reports.sales.empty')}</p>
    ) : (
      <div className="mm-scroll-table">
        <Table>
          <THead>
            <TR>
              <TH>{grain === 'week' ? t('reports.sales.periods.weekly') : t('reports.sales.periods.monthly')}</TH>
              <TH>{t('reports.sales.transactions')}</TH>
              <TH>{t('reports.sales.net')}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.key}>
                <TD>
                  {grain === 'week'
                    ? t('reports.sales.periods.week', { date: r.key })
                    : t('reports.sales.periods.month', { month: r.key })}
                </TD>
                <TD>{num(r.transactions, locale)}</TD>
                <TD>{etb(r.net, locale)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    );

  return (
    <ReportViewerDialog
      open={open}
      onClose={onClose}
      titleKey="reports.viewer.sales.title"
      descriptionKey="reports.viewer.sales.desc"
    >
      <div className="reports-page">
        <ReportFilters
          value={filters}
          onChange={setFilters}
          options={options}
          show={{ category: true, product: true, supplier: false, status: true }}
          statusOptions={SALES_STATUS_OPTIONS}
          onRefresh={report.refresh}
        />
        <ReportState
          status={report.status}
          isEmpty={!d || d.transactions === 0}
          emptyKey="reports.sales.empty"
        >
          {d ? (
            <>
              <div className="report-kpi-grid">
                <KpiCard labelKey="reports.sales.net" value={etb(d.netSales, locale)} tone="good" />
                <KpiCard
                  labelKey="reports.sales.transactions"
                  value={num(d.transactions, locale)}
                />
                <KpiCard
                  labelKey="reports.sales.avgTransaction"
                  value={etb(d.avgTransaction, locale)}
                />
                <KpiCard labelKey="reports.sales.gross" value={etb(d.grossSales, locale)} />
                <KpiCard labelKey="reports.sales.refunds" value={etb(d.refunds, locale)} />
                <KpiCard labelKey="reports.sales.discounts" value={etb(d.discounts, locale)} />
              </div>

              {prevQuery ? (
                <ReportSection titleKey="reports.sales.compare.title">
                  <div className="ri-compare-grid">
                    <div className="ri-compare">
                      <span className="ri-compare__label">
                        {t('reports.sales.compare.net')}
                      </span>
                      <strong>{etb(d.netSales, locale)}</strong>
                      <DeltaBadge current={d.netSales} previous={prev?.netSales ?? 0} />
                    </div>
                    <div className="ri-compare">
                      <span className="ri-compare__label">
                        {t('reports.sales.compare.txn')}
                      </span>
                      <strong>{num(d.transactions, locale)}</strong>
                      <DeltaBadge
                        current={d.transactions}
                        previous={prev?.transactions ?? 0}
                      />
                    </div>
                  </div>
                </ReportSection>
              ) : null}

              {d.pendingSyncCount > 0 || d.rejectedSyncCount > 0 || d.voidedCount > 0 ? (
                <p className="report-note">
                  {t('reports.sales.excludedNote', {
                    pending: d.pendingSyncCount,
                    rejected: d.rejectedSyncCount,
                    voided: d.voidedCount,
                  })}
                </p>
              ) : null}

              <ReportSection
                titleKey="reports.sales.trend"
                subtitleKey="reports.sales.trendSub"
                actions={<CsvButton onExport={exportCsv} />}
              >
                <SalesChart points={chartPoints} />
              </ReportSection>

              <ReportSection titleKey="reports.sales.periods.title">
                <div className="reports-grid-3">
                  <div>
                    <h3 className="ri-subhead">{t('reports.sales.periods.daily')}</h3>
                    <div className="mm-scroll-table">
                      <Table>
                        <THead>
                          <TR>
                            <TH>{t('reports.sales.periods.daily')}</TH>
                            <TH>{t('reports.sales.transactions')}</TH>
                            <TH>{t('reports.sales.net')}</TH>
                          </TR>
                        </THead>
                        <TBody>
                          {[...d.byDay]
                            .sort((a, b) => b.date.localeCompare(a.date))
                            .slice(0, 60)
                            .map((p) => (
                              <TR key={p.date}>
                                <TD>{p.date}</TD>
                                <TD>{num(p.transactions, locale)}</TD>
                                <TD>{etb(p.net, locale)}</TD>
                              </TR>
                            ))}
                        </TBody>
                      </Table>
                    </div>
                  </div>
                  <div>
                    <h3 className="ri-subhead">{t('reports.sales.periods.weekly')}</h3>
                    {periodTable(weekly, 'week')}
                  </div>
                  <div>
                    <h3 className="ri-subhead">{t('reports.sales.periods.monthly')}</h3>
                    {periodTable(monthly, 'month')}
                  </div>
                </div>
              </ReportSection>

              <div className="reports-grid-2">
                <ReportSection titleKey="reports.sales.byMethod">
                  {d.byPaymentMethod.length === 0 ? (
                    <p className="report-note">{t('reports.sales.noMethodData')}</p>
                  ) : (
                    <div className="report-bars">
                      {d.byPaymentMethod.map((m) => (
                        <BarRow
                          key={m.method}
                          label={methodLabel(m.method)}
                          value={m.total}
                          max={Math.max(...d.byPaymentMethod.map((x) => x.total), 1)}
                          display={etb(m.total, locale)}
                        />
                      ))}
                    </div>
                  )}
                </ReportSection>

                <ReportSection titleKey="reports.sales.byBranch">
                  {d.byBranch.length === 0 ? (
                    <p className="report-note">{t('reports.sales.noBranchData')}</p>
                  ) : (
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.sales.branchCol')}</TH>
                          <TH>{t('reports.sales.transactions')}</TH>
                          <TH>{t('reports.sales.net')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {d.byBranch.map((b) => (
                          <TR key={b.branchId}>
                            <TD>{branchName(b.branchId)}</TD>
                            <TD>{num(b.count, locale)}</TD>
                            <TD>{etb(b.total, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  )}
                </ReportSection>
              </div>

              {cd && cd.rows.length > 0 ? (
                <ReportSection titleKey="reports.sales.branchCompare">
                  {cd.scopedToAssignedBranches ? (
                    <p className="report-note">{t('reports.sales.branchScoped')}</p>
                  ) : null}
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.sales.branchCol')}</TH>
                          <TH>{t('reports.sales.net')}</TH>
                          <TH>{t('reports.sales.transactions')}</TH>
                          <TH>{t('reports.inventory.available')}</TH>
                          <TH>{t('reports.inventory.lowStock')}</TH>
                          <TH>{t('reports.inventory.outOfStock')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {cd.rows.map((b) => (
                          <TR key={b.branchId}>
                            <TD>
                              {options.branches.find((o) => o.id === b.branchId)?.label ?? b.name}
                            </TD>
                            <TD>{etb(b.salesTotal, locale)}</TD>
                            <TD>{num(b.transactions, locale)}</TD>
                            <TD>{num(b.availableUnits, locale)}</TD>
                            <TD>{num(b.lowStockItems, locale)}</TD>
                            <TD>{num(b.outOfStockItems, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                </ReportSection>
              ) : null}

              {d.byCashier.length > 0 ? (
                <ReportSection titleKey="reports.sales.byCashier">
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.sales.cashierCol')}</TH>
                        <TH>{t('reports.sales.transactions')}</TH>
                        <TH>{t('reports.sales.net')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {d.byCashier.map((c) => (
                        <TR key={c.cashierId}>
                          <TD>{c.name}</TD>
                          <TD>{num(c.count, locale)}</TD>
                          <TD>{etb(c.total, locale)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </ReportSection>
              ) : null}

              {pd && !pd.insufficientData ? (
                <>
                  <ReportSection titleKey="reports.sales.byProduct">
                    {pd.topSellers.length === 0 ? (
                      <p className="report-note">{t('reports.products.noSalesData')}</p>
                    ) : (
                      <div className="mm-scroll-table">
                        <Table>
                          <THead>
                            <TR>
                              <TH>{t('reports.products.nameCol')}</TH>
                              <TH>{t('reports.products.categoryCol')}</TH>
                              <TH>{t('reports.products.unitsCol')}</TH>
                              <TH>{t('reports.products.revenueCol')}</TH>
                            </TR>
                          </THead>
                          <TBody>
                            {pd.topSellers.slice(0, 25).map((r) => (
                              <TR key={`${r.productId}|${r.variantId ?? ''}`}>
                                <TD>
                                  {r.name}
                                  {r.variantId ? (
                                    <span className="report-note"> ({r.sku})</span>
                                  ) : null}
                                </TD>
                                <TD>{r.categoryName ?? '—'}</TD>
                                <TD>{num(r.unitsSold, locale)}</TD>
                                <TD>{etb(r.revenue, locale)}</TD>
                              </TR>
                            ))}
                          </TBody>
                        </Table>
                      </div>
                    )}
                  </ReportSection>

                  {pd.noSales.length > 0 ? (
                    <ReportSection titleKey="reports.sales.slowMovers">
                      <Table>
                        <THead>
                          <TR>
                            <TH>{t('reports.products.nameCol')}</TH>
                            <TH>{t('reports.products.skuCol')}</TH>
                            <TH>{t('reports.products.categoryCol')}</TH>
                          </TR>
                        </THead>
                        <TBody>
                          {pd.noSales.slice(0, 25).map((p) => (
                            <TR key={p.productId}>
                              <TD>{p.name}</TD>
                              <TD>{p.sku}</TD>
                              <TD>
                                {options.categories.find((c) => c.id === p.categoryId)?.label ??
                                  '—'}
                              </TD>
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </ReportSection>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </ReportState>
      </div>
    </ReportViewerDialog>
  );
}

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
import { useReportsService, useSalesReport } from '../hooks/use-reports';
import { downloadCsv, toCsv } from '../utils/report-utils';

/** Sales analytics: revenue KPIs, daily trend, method/branch/cashier splits. */
export function SalesReportPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const report = useSalesReport(ctx.service, ctx.businessId, query);
  const d = report.data;

  const chartPoints = useMemo(
    () =>
      (d?.byDay ?? []).map((p) => ({
        date: p.date,
        total: p.net,
      })),
    [d],
  );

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

  const branchName = (id: string) => options.branches.find((b) => b.id === id)?.label ?? id;
  const methodLabel = (m: string) =>
    t((m === 'card' ? 'reports.sales.method.card' : 'reports.sales.method.cash') as TranslationKey);

  return (
    <div className="reports-page">
      <ReportFilters
        value={filters}
        onChange={setFilters}
        options={options}
        show={{ category: false, product: false, supplier: false }}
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
              <KpiCard labelKey="reports.sales.gross" value={etb(d.grossSales, locale)} />
              <KpiCard labelKey="reports.sales.discounts" value={etb(d.discounts, locale)} />
              <KpiCard
                labelKey="reports.sales.tax"
                value={etb(d.tax, locale)}
                hintKey="reports.sales.taxHint"
              />
              <KpiCard
                labelKey="reports.sales.refunds"
                value={etb(d.refunds, locale)}
                hintKey="reports.sales.refundsHint"
              />
              <KpiCard labelKey="reports.sales.net" value={etb(d.netSales, locale)} tone="good" />
              <KpiCard labelKey="reports.sales.transactions" value={num(d.transactions, locale)} />
              <KpiCard
                labelKey="reports.sales.avgTransaction"
                value={etb(d.avgTransaction, locale)}
              />
            </div>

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
          </>
        ) : null}
      </ReportState>
    </div>
  );
}

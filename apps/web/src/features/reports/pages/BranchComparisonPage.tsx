import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Alert } from '../../../components/ui';
import { Table, THead, TBody, TR, TH, TD } from '../../../components/ui';
import { CsvButton, ReportSection, ReportState, etb, num } from '../components/report-ui';
import {
  EMPTY_FILTERS,
  ReportFilters,
  toQuery,
  type ReportFilterState,
} from '../components/ReportFilters';
import { useBranchComparison, useReportsService } from '../hooks/use-reports';
import { useReportFilterOptions } from '../hooks/use-report-options';
import { downloadCsv, toCsv } from '../utils/report-utils';

/** Branch comparison — only branches inside the actor's authorized scope. */
export function BranchComparisonPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>({
    ...EMPTY_FILTERS,
    branchId: undefined,
  });
  const query = useMemo(() => {
    const q = toQuery(filters);
    // Branch filter is meaningless for a comparison — strip it.
    delete q.branchId;
    return q;
  }, [filters]);
  const report = useBranchComparison(ctx.service, ctx.businessId, query);
  const d = report.data;

  const branchName = (id: string) => options.branches.find((b) => b.id === id)?.label ?? id;

  const exportCsv = () => {
    if (!d) return;
    const headers = [
      t('reports.branches.csv.branch'),
      t('reports.branches.csv.sales'),
      t('reports.branches.csv.transactions'),
      t('reports.branches.csv.available'),
      t('reports.branches.csv.lowStock'),
      t('reports.branches.csv.outOfStock'),
      t('reports.branches.csv.purchaseOrders'),
      t('reports.branches.csv.purchaseValue'),
    ];
    const rows = d.rows.map((r) => [
      branchName(r.branchId),
      r.salesTotal,
      r.transactions,
      r.availableUnits,
      r.lowStockItems,
      r.outOfStockItems,
      r.purchaseOrders,
      r.purchaseValue,
    ]);
    downloadCsv(
      `branch-comparison-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(headers, rows),
    );
  };

  return (
    <div className="reports-page">
      <ReportFilters
        value={filters}
        onChange={setFilters}
        options={options}
        show={{ branch: false, category: false, product: false, supplier: false }}
        onRefresh={report.refresh}
      />
      {d?.scopedToAssignedBranches ? (
        <Alert tone="info">{t('reports.branches.scopedNote')}</Alert>
      ) : null}
      <ReportState
        status={report.status}
        isEmpty={!d || d.rows.length === 0}
        emptyKey="reports.branches.empty"
      >
        {d ? (
          <ReportSection
            titleKey="reports.branches.title"
            subtitleKey="reports.branches.subtitle"
            actions={<CsvButton onExport={exportCsv} />}
          >
            <Table>
              <THead>
                <TR>
                  <TH>{t('reports.branches.branchCol')}</TH>
                  <TH>{t('reports.branches.salesCol')}</TH>
                  <TH>{t('reports.branches.txnCol')}</TH>
                  <TH>{t('reports.branches.availableCol')}</TH>
                  <TH>{t('reports.branches.lowCol')}</TH>
                  <TH>{t('reports.branches.outCol')}</TH>
                  <TH>{t('reports.branches.poCol')}</TH>
                  <TH>{t('reports.branches.poValueCol')}</TH>
                </TR>
              </THead>
              <TBody>
                {d.rows.map((r) => (
                  <TR key={r.branchId}>
                    <TD>{branchName(r.branchId)}</TD>
                    <TD>{etb(r.salesTotal, locale)}</TD>
                    <TD>{num(r.transactions, locale)}</TD>
                    <TD>{num(r.availableUnits, locale)}</TD>
                    <TD>{num(r.lowStockItems, locale)}</TD>
                    <TD>{num(r.outOfStockItems, locale)}</TD>
                    <TD>{num(r.purchaseOrders, locale)}</TD>
                    <TD>{etb(r.purchaseValue, locale)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </ReportSection>
        ) : null}
      </ReportState>
    </div>
  );
}

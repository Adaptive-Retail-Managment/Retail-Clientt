import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Button, Table, THead, TBody, TR, TH, TD } from '../../../components/ui';
import { useBusinessProfile } from '../../inventory/hooks/use-inventory';
import { CsvButton, KpiCard, ReportSection, ReportState, etb, num } from '../components/report-ui';
import {
  EMPTY_FILTERS,
  ReportFilters,
  toQuery,
  type ReportFilterState,
} from '../components/ReportFilters';
import { useReportFilterOptions } from '../hooks/use-report-options';
import { useProductReport, useReportsService } from '../hooks/use-reports';
import { downloadCsv, toCsv } from '../utils/report-utils';

/** Product performance: best/slow sellers, category rollups — real sale lines only. */
export function ProductReportPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const profile = useBusinessProfile(ctx.businessId);
  const compactRanking =
    profile.data?.industry === 'fashion' ||
    profile.data?.industry === 'cosmetics' ||
    profile.data?.industry === 'pharmacy' ||
    profile.data?.industry === 'grocery';
  const [ranking, setRanking] = useState<'revenue' | 'units'>('revenue');
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const report = useProductReport(ctx.service, ctx.businessId, query);
  const d = report.data;

  const exportCsv = () => {
    if (!d) return;
    const headers = [
      t('reports.products.csv.name'),
      t('reports.products.csv.sku'),
      t('reports.products.csv.category'),
      t('reports.products.csv.units'),
      t('reports.products.csv.revenue'),
      t('reports.products.csv.returned'),
      t('reports.products.csv.transactions'),
    ];
    const rows = (compactRanking && ranking === 'units' ? d.topByUnits : d.topSellers).map((r) => [
      r.name,
      r.sku,
      r.categoryName ?? '',
      r.unitsSold,
      r.revenue,
      r.returnedUnits,
      r.transactions,
    ]);
    downloadCsv(
      `product-performance-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(headers, rows),
    );
  };

  const sellerTable = (rows: NonNullable<typeof d>['topSellers']) =>
    rows.length === 0 ? (
      <p className="report-note">{t('reports.products.noSalesData')}</p>
    ) : (
      <Table>
        <THead>
          <TR>
            <TH>{t('reports.products.nameCol')}</TH>
            <TH>{t('reports.products.categoryCol')}</TH>
            <TH>{t('reports.products.unitsCol')}</TH>
            <TH>{t('reports.products.revenueCol')}</TH>
            <TH>{t('reports.products.returnedCol')}</TH>
            <TH>{t('reports.products.txnCol')}</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={`${r.productId}|${r.variantId ?? ''}`}>
              <TD>
                {r.name}
                {r.variantId ? <span className="report-note"> ({r.sku})</span> : null}
              </TD>
              <TD>{r.categoryName ?? '—'}</TD>
              <TD>{num(r.unitsSold, locale)}</TD>
              <TD>{etb(r.revenue, locale)}</TD>
              <TD>{num(r.returnedUnits, locale)}</TD>
              <TD>{num(r.transactions, locale)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    );

  return (
    <div className="reports-page">
      <ReportFilters
        value={filters}
        onChange={setFilters}
        options={options}
        show={{ category: true, product: true, supplier: false }}
        onRefresh={report.refresh}
      />
      <ReportState status={report.status} isEmpty={!d} emptyKey="reports.products.empty">
        {d ? (
          <>
            {d.insufficientData ? (
              <p className="report-note">{t('reports.products.insufficientData')}</p>
            ) : null}
            <div className="report-kpi-grid">
              <KpiCard
                labelKey="reports.products.topSellerCount"
                value={num(d.topSellers.length, locale)}
              />
              <KpiCard
                labelKey="reports.products.noSalesCount"
                value={num(d.noSales.length, locale)}
              />
              <KpiCard
                labelKey="reports.products.categories"
                value={num(d.byCategory.length, locale)}
              />
            </div>

            <ReportSection
              titleKey={
                compactRanking && ranking === 'units'
                  ? 'reports.products.topByUnits'
                  : 'reports.products.topSellers'
              }
              subtitleKey="reports.products.topSellersSub"
              actions={
                <>
                  {compactRanking ? (
                    <div className="dashboard-actions">
                      <Button
                        variant={ranking === 'revenue' ? 'primary' : 'secondary'}
                        onClick={() => setRanking('revenue')}
                      >
                        {t('reports.products.topSellers')}
                      </Button>
                      <Button
                        variant={ranking === 'units' ? 'primary' : 'secondary'}
                        onClick={() => setRanking('units')}
                      >
                        {t('reports.products.topByUnits')}
                      </Button>
                    </div>
                  ) : null}
                  <CsvButton onExport={exportCsv} />
                </>
              }
            >
              {sellerTable(compactRanking && ranking === 'units' ? d.topByUnits : d.topSellers)}
            </ReportSection>

            <div className="reports-grid-2">
              {!compactRanking ? (
                <ReportSection titleKey="reports.products.topByUnits">
                  {sellerTable(d.topByUnits)}
                </ReportSection>
              ) : null}
              <ReportSection titleKey="reports.products.byCategory">
                {d.byCategory.length === 0 ? (
                  <p className="report-note">{t('reports.products.noCategoryData')}</p>
                ) : (
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.products.categoryCol')}</TH>
                        <TH>{t('reports.products.productsCol')}</TH>
                        <TH>{t('reports.products.unitsCol')}</TH>
                        <TH>{t('reports.products.revenueCol')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {d.byCategory.map((c) => (
                        <TR key={c.categoryId}>
                          <TD>{c.name}</TD>
                          <TD>{num(c.products, locale)}</TD>
                          <TD>{num(c.unitsSold, locale)}</TD>
                          <TD>{etb(c.revenue, locale)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
              </ReportSection>
            </div>

            {d.noSales.length > 0 ? (
              <ReportSection
                titleKey="reports.products.noSales"
                subtitleKey="reports.products.noSalesSub"
              >
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.products.nameCol')}</TH>
                      <TH>{t('reports.products.skuCol')}</TH>
                      <TH>{t('reports.products.categoryCol')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {d.noSales.map((p) => (
                      <TR key={p.productId}>
                        <TD>{p.name}</TD>
                        <TD>{p.sku}</TD>
                        <TD>
                          {options.categories.find((c) => c.id === p.categoryId)?.label ?? '—'}
                        </TD>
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

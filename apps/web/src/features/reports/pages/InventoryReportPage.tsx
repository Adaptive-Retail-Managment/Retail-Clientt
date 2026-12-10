import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Table, THead, TBody, TR, TH, TD } from '../../../components/ui';
import {
  CsvButton,
  KpiCard,
  ReportSection,
  ReportState,
  StatusPill,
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
import { useInventoryReport, useReportsService } from '../hooks/use-reports';
import { downloadCsv, toCsv } from '../utils/report-utils';
import type { StockMovementType } from '../../inventory/api/inventory.types';

const MOVEMENT_TYPES: StockMovementType[] = [
  'initial',
  'receiving',
  'sale',
  'adjustment',
  'stocktake',
  'transfer_out',
  'transfer_in',
  'return',
  'quarantine',
  'release',
];

/** Inventory analytics: stock positions, valuation (permission-gated), movements. */
export function InventoryReportPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const report = useInventoryReport(ctx.service, ctx.businessId, query);
  const d = report.data;

  const movementOptions = MOVEMENT_TYPES.map((m) => ({
    value: m,
    labelKey: `reports.inventory.movement.${m}` as TranslationKey,
  }));

  const exportCsv = () => {
    if (!d) return;
    const headers = [
      t('reports.inventory.csv.type'),
      t('reports.inventory.csv.count'),
      t('reports.inventory.csv.qtyDelta'),
    ];
    const rows = d.movements.map((m) => [m.type, m.count, m.qtyDelta]);
    downloadCsv(
      `inventory-movements-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(headers, rows),
    );
  };

  const statusRows = (rows: { status: string; count: number }[]) =>
    rows.length === 0 ? (
      <p className="report-note">{t('reports.inventory.noRecords')}</p>
    ) : (
      <Table>
        <THead>
          <TR>
            <TH>{t('reports.inventory.statusCol')}</TH>
            <TH>{t('reports.inventory.countCol')}</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((r) => (
            <TR key={r.status}>
              <TD>
                <StatusPill status={r.status} />
              </TD>
              <TD>{num(r.count, locale)}</TD>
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
        show={{ category: true, product: false, supplier: false, movement: true }}
        movementOptions={movementOptions}
        onRefresh={report.refresh}
      />
      <ReportState
        status={report.status}
        isEmpty={!d || d.trackedItems === 0}
        emptyKey="reports.inventory.empty"
      >
        {d ? (
          <>
            <div className="report-kpi-grid">
              <KpiCard
                labelKey="reports.inventory.trackedItems"
                value={num(d.trackedItems, locale)}
              />
              <KpiCard labelKey="reports.inventory.totalUnits" value={num(d.totalUnits, locale)} />
              <KpiCard labelKey="reports.inventory.onHand" value={num(d.onHandUnits, locale)} />
              <KpiCard
                labelKey="reports.inventory.available"
                value={num(d.availableUnits, locale)}
                hintKey="reports.inventory.availableHint"
              />
              <KpiCard labelKey="reports.inventory.reserved" value={num(d.reservedUnits, locale)} />
              <KpiCard
                labelKey="reports.inventory.quarantined"
                value={num(d.quarantinedUnits, locale)}
                tone={d.quarantinedUnits > 0 ? 'warn' : 'default'}
              />
              <KpiCard
                labelKey="reports.inventory.lowStock"
                value={num(d.lowStockItems, locale)}
                tone={d.lowStockItems > 0 ? 'warn' : 'default'}
              />
              <KpiCard
                labelKey="reports.inventory.outOfStock"
                value={num(d.outOfStockItems, locale)}
                tone={d.outOfStockItems > 0 ? 'bad' : 'default'}
              />
              {ctx.canViewCost ? (
                <KpiCard
                  labelKey="reports.inventory.valuation"
                  value={d.valuation === null ? '—' : etb(d.valuation, locale)}
                  hintKey="reports.inventory.valuationHint"
                />
              ) : null}
            </div>
            {!ctx.canViewCost ? (
              <p className="report-note">{t('reports.inventory.valuationHidden')}</p>
            ) : null}

            <ReportSection
              titleKey="reports.inventory.movements"
              subtitleKey="reports.inventory.movementsSub"
              actions={<CsvButton onExport={exportCsv} />}
            >
              {d.movements.length === 0 ? (
                <p className="report-note">{t('reports.inventory.noMovements')}</p>
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.inventory.movementCol')}</TH>
                      <TH>{t('reports.inventory.countCol')}</TH>
                      <TH>{t('reports.inventory.qtyDeltaCol')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {d.movements.map((m) => (
                      <TR key={m.type}>
                        <TD>{t(`reports.inventory.movement.${m.type}` as TranslationKey)}</TD>
                        <TD>{num(m.count, locale)}</TD>
                        <TD>{num(m.qtyDelta, locale)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </ReportSection>

            <div className="reports-grid-3">
              <ReportSection titleKey="reports.inventory.stocktakes">
                {statusRows(d.stocktakes)}
                <p className="report-note">
                  {t('reports.inventory.pendingNote', { count: d.pendingCounts.stocktakes })}
                </p>
              </ReportSection>
              <ReportSection titleKey="reports.inventory.transfers">
                {statusRows(d.transfers)}
                <p className="report-note">
                  {t('reports.inventory.pendingNote', { count: d.pendingCounts.transfers })}
                </p>
              </ReportSection>
              <ReportSection titleKey="reports.inventory.receiving">
                {d.receiving.length === 0 ? (
                  <p className="report-note">{t('reports.inventory.noRecords')}</p>
                ) : (
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.inventory.statusCol')}</TH>
                        <TH>{t('reports.inventory.deliveredCol')}</TH>
                        <TH>{t('reports.inventory.acceptedCol')}</TH>
                        <TH>{t('reports.inventory.rejectedCol')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {d.receiving.map((r) => (
                        <TR key={r.status}>
                          <TD>
                            <StatusPill status={r.status} />
                          </TD>
                          <TD>{num(r.deliveredQty, locale)}</TD>
                          <TD>{num(r.acceptedQty, locale)}</TD>
                          <TD>{num(r.rejectedQty, locale)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
                <p className="report-note">
                  {t('reports.inventory.pendingNote', { count: d.pendingCounts.receiving })}
                </p>
              </ReportSection>
            </div>
          </>
        ) : null}
      </ReportState>
    </div>
  );
}

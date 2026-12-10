import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Table, THead, TBody, TR, TH, TD } from '../../../components/ui';
import {
  BarRow,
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
import { usePurchasingReport, useReportsService } from '../hooks/use-reports';
import { downloadCsv, formatDateTime, toCsv } from '../utils/report-utils';
import type { PurchaseOrderStatus } from '../../purchasing/api/purchasing.types';

const PO_STATUSES: PurchaseOrderStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'ordered',
  'partially_received',
  'received',
  'cancelled',
];

/** Purchasing analytics: order pipeline, spend by supplier/month, events. */
export function PurchasingReportPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const report = usePurchasingReport(
    ctx.canViewPurchasing ? ctx.service : null,
    ctx.businessId,
    query,
  );
  const d = report.data;

  const statusOptions = PO_STATUSES.map((s) => ({
    value: s,
    labelKey: `reports.status.${s}` as TranslationKey,
  }));

  const exportCsv = () => {
    if (!d) return;
    const headers = [
      t('reports.purchasing.csv.supplier'),
      t('reports.purchasing.csv.orders'),
      t('reports.purchasing.csv.value'),
      t('reports.purchasing.csv.received'),
      t('reports.purchasing.csv.outstanding'),
    ];
    const rows = d.bySupplier.map((s) => [
      s.name,
      s.orderCount,
      s.value,
      s.receivedOrders,
      s.outstandingUnits,
    ]);
    downloadCsv(
      `purchasing-report-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(headers, rows),
    );
  };

  const maxMonth = Math.max(...(d?.byMonth.map((m) => m.value) ?? [0]), 1);

  return (
    <div className="reports-page">
      {!ctx.canViewPurchasing ? (
        <p className="report-note">{t('reports.purchasing.noAccess')}</p>
      ) : (
        <>
          <ReportFilters
            value={filters}
            onChange={setFilters}
            options={options}
            show={{ category: false, product: false, supplier: true, status: true }}
            statusOptions={statusOptions}
            onRefresh={report.refresh}
          />
          <ReportState
            status={report.status}
            isEmpty={!d || d.orderCount === 0}
            emptyKey="reports.purchasing.empty"
          >
            {d ? (
              <>
                <div className="report-kpi-grid">
                  <KpiCard
                    labelKey="reports.purchasing.orderCount"
                    value={num(d.orderCount, locale)}
                  />
                  <KpiCard
                    labelKey="reports.purchasing.orderedValue"
                    value={etb(d.orderedValue, locale)}
                    hintKey="reports.purchasing.orderedValueHint"
                  />
                  <KpiCard
                    labelKey="reports.purchasing.acceptedValue"
                    value={etb(d.acceptedValue, locale)}
                    hintKey="reports.purchasing.acceptedValueHint"
                  />
                  <KpiCard
                    labelKey="reports.purchasing.outstandingUnits"
                    value={num(d.outstandingUnits, locale)}
                  />
                  <KpiCard
                    labelKey="reports.purchasing.receivedUnits"
                    value={num(d.receivedUnits, locale)}
                  />
                </div>

                <div className="reports-grid-2">
                  <ReportSection titleKey="reports.purchasing.byStatus">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.inventory.statusCol')}</TH>
                          <TH>{t('reports.inventory.countCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {PO_STATUSES.map((s) => {
                          const count =
                            s === 'draft'
                              ? d.draftCount
                              : s === 'pending_approval'
                                ? d.pendingApprovalCount
                                : s === 'approved'
                                  ? d.approvedCount
                                  : s === 'ordered'
                                    ? d.orderedCount
                                    : s === 'partially_received'
                                      ? d.partiallyReceivedCount
                                      : s === 'received'
                                        ? d.receivedCount
                                        : d.cancelledCount;
                          return (
                            <TR key={s}>
                              <TD>
                                <StatusPill status={s} />
                              </TD>
                              <TD>{num(count, locale)}</TD>
                            </TR>
                          );
                        })}
                      </TBody>
                    </Table>
                  </ReportSection>

                  <ReportSection titleKey="reports.purchasing.byMonth">
                    {d.byMonth.length === 0 ? (
                      <p className="report-note">{t('reports.purchasing.noMonthData')}</p>
                    ) : (
                      <div className="report-bars">
                        {d.byMonth.map((m) => (
                          <BarRow
                            key={m.month}
                            label={m.month}
                            value={m.value}
                            max={maxMonth}
                            display={`${etb(m.value, locale)} · ${num(m.orders, locale)}`}
                          />
                        ))}
                      </div>
                    )}
                  </ReportSection>
                </div>

                <ReportSection
                  titleKey="reports.purchasing.bySupplier"
                  subtitleKey="reports.purchasing.bySupplierSub"
                  actions={<CsvButton onExport={exportCsv} />}
                >
                  {d.bySupplier.length === 0 ? (
                    <p className="report-note">{t('reports.purchasing.noSupplierData')}</p>
                  ) : (
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.purchasing.supplierCol')}</TH>
                          <TH>{t('reports.inventory.countCol')}</TH>
                          <TH>{t('reports.purchasing.valueCol')}</TH>
                          <TH>{t('reports.purchasing.receivedCol')}</TH>
                          <TH>{t('reports.purchasing.outstandingCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {d.bySupplier.map((s) => (
                          <TR key={s.supplierId}>
                            <TD>{s.name}</TD>
                            <TD>{num(s.orderCount, locale)}</TD>
                            <TD>{etb(s.value, locale)}</TD>
                            <TD>{num(s.receivedOrders, locale)}</TD>
                            <TD>{num(s.outstandingUnits, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  )}
                </ReportSection>

                {d.recentEvents.length > 0 ? (
                  <ReportSection titleKey="reports.purchasing.recentEvents">
                    <ul className="report-activity">
                      {d.recentEvents.map((e) => (
                        <li key={e.id}>
                          <span>{e.action}</span>
                          <span className="report-note">{e.actorName}</span>
                          <time>{formatDateTime(e.at, locale)}</time>
                        </li>
                      ))}
                    </ul>
                  </ReportSection>
                ) : null}
              </>
            ) : null}
          </ReportState>
        </>
      )}
    </div>
  );
}

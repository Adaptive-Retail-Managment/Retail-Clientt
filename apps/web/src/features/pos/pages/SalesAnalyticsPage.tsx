import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Skeleton,
  Table,
  Tabs,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import type { OfflineTransaction } from '../../../lib/offline';
import type { ReconciliationException } from '../api/sales.types';
import { useExceptions, usePendingTransactions, useSalesService } from '../hooks/use-sales';
import { SalesChart } from '../../dashboard/components/SalesChart';
import { SalesReportPage } from '../../reports/pages/SalesReportPage';
import {
  BarRow,
  KpiCard,
  ReportSection,
  ReportState,
  etb,
  num,
} from '../../reports/components/report-ui';
import {
  EMPTY_FILTERS,
  ReportFilters,
  toQuery,
  type ReportFilterState,
} from '../../reports/components/ReportFilters';
import { useReportFilterOptions } from '../../reports/hooks/use-report-options';
import {
  useProductReport,
  useReportsService,
  useSalesReport,
} from '../../reports/hooks/use-reports';
import '../../reports/reports.css';
import '../pos.css';
import '../../inventory/inventory.css';

/**
 * Sales analytics & reports — ONE module section grouping four internal
 * views: Analytics (trends and breakdowns), Reports (detailed sales report
 * with export), Pending sync (offline queue) and Exceptions (reconciliation
 * issues). Internal tabs only — these never appear as separate sidebar or
 * module entries. All figures come from the real reports/sales services.
 */
export function SalesAnalyticsPage() {
  const { t } = useTranslation();
  const ctx = useSalesService();
  const reports = useReportsService();
  const canReports = reports.canViewBusiness || reports.canViewBranch;
  const [tab, setTab] = useState('analytics');

  const tabs = [
    { id: 'analytics', label: t('sales.analytics.tab.analytics') },
    { id: 'reports', label: t('sales.analytics.tab.reports') },
    { id: 'pending', label: t('sales.tab.pending') },
    { id: 'exceptions', label: t('sales.tab.exceptions') },
  ];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('sales.analytics.title')}</h1>
          <p className="page-header__sub">{t('sales.analytics.subtitle')}</p>
        </div>
      </header>

      <Tabs tabs={tabs} active={tab} onChange={setTab} ariaLabel={t('sales.analytics.title')} />

      {tab === 'analytics' ? (
        canReports ? (
          <SalesAnalyticsPanel />
        ) : (
          <EmptyState title={t('sales.analytics.noAccess')} />
        )
      ) : null}
      {tab === 'reports' ? (
        canReports ? (
          <SalesReportPage />
        ) : (
          <EmptyState title={t('sales.analytics.noAccess')} />
        )
      ) : null}
      {tab === 'pending' ? (
        <PendingSyncPanel service={ctx.service} businessId={ctx.businessId} />
      ) : null}
      {tab === 'exceptions' ? (
        <ExceptionsPanel
          service={ctx.service}
          businessId={ctx.businessId}
          canResolve={ctx.canPhysical}
        />
      ) : null}
    </div>
  );
}

// -- Analytics -----------------------------------------------------------------

/**
 * Chart-first sales analytics: revenue KPIs, daily trend, payment-method /
 * branch / cashier splits and product-category performance — all aggregated
 * from recorded sales by the reports service (read-only, same definitions
 * as the Reports module).
 */
function SalesAnalyticsPanel() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const sales = useSalesReport(ctx.service, ctx.businessId, query);
  const products = useProductReport(ctx.service, ctx.businessId, query);
  const d = sales.data;
  const p = products.data;

  const chartPoints = useMemo(
    () =>
      (d?.byDay ?? []).map((point) => ({
        date: point.date,
        total: point.net,
      })),
    [d],
  );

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
        onRefresh={sales.refresh}
      />
      <ReportState
        status={sales.status}
        isEmpty={!d || d.transactions === 0}
        emptyKey="reports.sales.empty"
      >
        {d ? (
          <>
            <div className="report-kpi-grid">
              <KpiCard labelKey="reports.sales.net" value={etb(d.netSales, locale)} tone="good" />
              <KpiCard labelKey="reports.sales.transactions" value={num(d.transactions, locale)} />
              <KpiCard
                labelKey="reports.sales.avgTransaction"
                value={etb(d.avgTransaction, locale)}
              />
              <KpiCard labelKey="reports.sales.refunds" value={etb(d.refunds, locale)} />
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

            <ReportSection titleKey="reports.sales.trend" subtitleKey="reports.sales.trendSub">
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

      <ReportState status={products.status} isEmpty={!p} emptyKey="reports.products.empty">
        {p ? (
          <>
            {p.insufficientData ? (
              <p className="report-note">{t('reports.products.insufficientData')}</p>
            ) : null}
            <div className="reports-grid-2">
              <ReportSection titleKey="reports.products.topSellers">
                {p.topSellers.length === 0 ? (
                  <p className="report-note">{t('reports.products.noSalesData')}</p>
                ) : (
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
                      {p.topSellers.slice(0, 10).map((r) => (
                        <TR key={`${r.productId}|${r.variantId ?? ''}`}>
                          <TD>
                            {r.name}
                            {r.variantId ? <span className="report-note"> ({r.sku})</span> : null}
                          </TD>
                          <TD>{r.categoryName ?? '—'}</TD>
                          <TD>{num(r.unitsSold, locale)}</TD>
                          <TD>{etb(r.revenue, locale)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
              </ReportSection>

              <ReportSection titleKey="reports.products.byCategory">
                {p.byCategory.length === 0 ? (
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
                      {p.byCategory.map((c) => (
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
          </>
        ) : null}
      </ReportState>
    </div>
  );
}

// -- Pending offline transactions -------------------------------------------------------

function PendingSyncPanel({
  service,
  businessId,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const pending = usePendingTransactions(service, businessId);
  const [busy, setBusy] = useState(false);

  const sync = async () => {
    setBusy(true);
    try {
      const r = await service.syncPending();
      pending.refresh();
      push(
        t('pos.syncDone', { synced: r.synced, rejected: r.rejected, remaining: r.remaining }),
        r.rejected > 0 ? 'info' : 'success',
      );
    } catch (e) {
      push(e instanceof Error ? e.message : t('pos.syncFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const retry = async (tx: OfflineTransaction) => {
    setBusy(true);
    try {
      await service.retryTransaction(tx.clientTransactionId);
      pending.refresh();
      push(t('pos.retryDone'), 'success');
    } catch (e) {
      push(e instanceof Error ? e.message : t('pos.retryFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (pending.status === 'loading' || pending.status === 'idle') return <Skeleton height="14rem" />;
  if (pending.status === 'error') return <EmptyState title={t('sales.loadError')} />;
  const items = pending.data ?? [];
  if (items.length === 0) return <EmptyState title={t('sales.noPending')} />;

  return (
    <section className="ui-card">
      <div className="inv-toolbar">
        <p className="muted">{t('sales.pendingHint')}</p>
        <Button onClick={() => void sync()} loading={busy}>
          {t('pos.syncNow')}
        </Button>
      </div>
      <Table>
        <THead>
          <TR>
            <TH>{t('sales.txId')}</TH>
            <TH>{t('sales.branch')}</TH>
            <TH>{t('sales.created')}</TH>
            <TH>{t('sales.attempts')}</TH>
            <TH>{t('sales.state')}</TH>
            <TH>{t('sales.lastError')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {items.map((tx) => (
            <TR key={tx.clientTransactionId}>
              <TD>
                <code>{tx.clientTransactionId.slice(0, 18)}…</code>
              </TD>
              <TD>{tx.branchId}</TD>
              <TD>{new Date(tx.createdAt).toLocaleString()}</TD>
              <TD>{tx.attempts}</TD>
              <TD>
                <Badge
                  tone={
                    tx.state === 'synced'
                      ? 'success'
                      : tx.state === 'pending' || tx.state === 'syncing'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {tx.state}
                </Badge>
              </TD>
              <TD>{tx.lastError ?? '—'}</TD>
              <TD>
                {tx.state === 'rejected' || tx.state === 'conflict' ? (
                  <Button variant="secondary" onClick={() => void retry(tx)} loading={busy}>
                    {t('pos.retry')}
                  </Button>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </section>
  );
}

// -- Reconciliation exceptions --------------------------------------------------------------

function ExceptionsPanel({
  service,
  businessId,
  canResolve,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  canResolve: boolean;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const exceptions = useExceptions(service, businessId);
  const [resolveTarget, setResolveTarget] = useState<ReconciliationException | null>(null);
  const [resolution, setResolution] = useState<'written_off' | 'stock_replenished'>('written_off');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const doResolve = async () => {
    if (!businessId || !resolveTarget) return;
    setBusy(true);
    try {
      await service.resolveException(businessId, resolveTarget.id, { resolution, notes });
      setResolveTarget(null);
      setNotes('');
      exceptions.refresh();
      push(t('sales.exceptionResolved'), 'success');
    } catch (e) {
      push(e instanceof Error ? e.message : t('sales.resolveFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (exceptions.status === 'loading' || exceptions.status === 'idle')
    return <Skeleton height="14rem" />;
  if (exceptions.status === 'error') return <EmptyState title={t('sales.loadError')} />;
  const items = exceptions.data ?? [];
  if (items.length === 0) return <EmptyState title={t('sales.noExceptions')} />;

  return (
    <section className="ui-card">
      <p className="muted inv-toolbar__hint">{t('sales.exceptionsHint')}</p>
      <Table>
        <THead>
          <TR>
            <TH>{t('sales.txId')}</TH>
            <TH>{t('sales.cashier')}</TH>
            <TH>{t('sales.summary')}</TH>
            <TH>{t('sales.requested')}</TH>
            <TH>{t('sales.availableNow')}</TH>
            <TH>{t('sales.reason')}</TH>
            <TH>{t('sales.status')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {items.map((ex) => (
            <TR key={ex.id}>
              <TD>
                <code>{ex.clientTransactionId.slice(0, 14)}…</code>
              </TD>
              <TD>{ex.cashierName}</TD>
              <TD>{ex.summary}</TD>
              <TD>{ex.requestedQty}</TD>
              <TD>{ex.availableQty}</TD>
              <TD>{ex.reason}</TD>
              <TD>
                <Badge tone={ex.status === 'open' ? 'danger' : 'success'}>
                  {t(`sales.excStatus.${ex.status}` as never)}
                </Badge>
              </TD>
              <TD>
                {ex.status === 'open' && canResolve ? (
                  <Button variant="secondary" onClick={() => setResolveTarget(ex)}>
                    {t('sales.resolve')}
                  </Button>
                ) : ex.status === 'resolved' ? (
                  <span className="muted">
                    {ex.resolvedByName} · {ex.resolution}
                  </span>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>

      <Dialog
        open={resolveTarget !== null}
        onClose={() => setResolveTarget(null)}
        title={t('sales.resolveTitle')}
      >
        {resolveTarget ? (
          <div className="inv-form">
            <p>
              <strong>{resolveTarget.summary}</strong> — {resolveTarget.clientTransactionId}
            </p>
            <p className="muted">{resolveTarget.reason}</p>
            <label className="field">
              <span className="field__label">{t('sales.resolution')}</span>
              <select
                className="field__input"
                value={resolution}
                onChange={(e) =>
                  setResolution(e.target.value as 'written_off' | 'stock_replenished')
                }
              >
                <option value="written_off">{t('sales.resWrittenOff')}</option>
                <option value="stock_replenished">{t('sales.resReplenished')}</option>
              </select>
            </label>
            <label className="field">
              <span className="field__label">{t('sales.resolutionNotes')}</span>
              <input
                className="field__input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className="dialog__actions">
              <Button variant="secondary" onClick={() => setResolveTarget(null)} disabled={busy}>
                {t('inventory.common.cancel')}
              </Button>
              <Button onClick={() => void doResolve()} loading={busy}>
                {t('sales.resolve')}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}

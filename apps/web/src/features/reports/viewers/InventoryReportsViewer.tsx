import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Table, THead, TBody, TR, TH, TD } from '../../../components/ui';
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
import {
  useBranchComparison,
  useInventoryReport,
  useProductReport,
  useReportsService,
} from '../hooks/use-reports';
import {
  useBusinessProfile,
  useExpiryReports,
  useInventoryService,
} from '../../inventory/hooks/use-inventory';
import { stockStatusOf } from '../../inventory/api/inventory.types';
import type {
  BalanceQuery,
  MovementQuery,
  StockBalance,
  StockMovement,
  StockMovementType,
} from '../../inventory/api/inventory.types';
import { formatDateTime, toCsv, downloadCsv } from '../utils/report-utils';
import { ReportViewerDialog } from './viewer-shell';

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

const MOVEMENT_OPTIONS = MOVEMENT_TYPES.map((v) => ({
  value: v,
  labelKey: `reports.inventory.movement.${v}` as TranslationKey,
}));

const STOCK_TONE: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  in_stock: 'success',
  low_stock: 'warning',
  out_of_stock: 'danger',
  quarantined: 'info',
};

const MAX_TABLE_ROWS = 300;

const STOCK_STATUS_KEY: Record<string, TranslationKey> = {
  in_stock: 'reports.invviewer.stockIn',
  low_stock: 'reports.invviewer.stockLow',
  out_of_stock: 'reports.invviewer.stockOut',
  quarantined: 'reports.invviewer.stockQuarantined',
};

const EXPIRY_STATUS_KEY: Record<string, TranslationKey> = {
  reported: 'reports.status.reported',
  verified: 'reports.status.verified',
  quarantined: 'reports.status.quarantined',
  released: 'reports.status.released',
  disposed: 'reports.status.disposed',
};

function movementLabel(t: (k: TranslationKey) => string, type: string): string {
  const key = `reports.inventory.movement.${type}` as TranslationKey;
  const label = t(key);
  return label === key ? type.replace(/_/g, ' ') : label;
}

function daysUntil(iso: string | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(`${iso.slice(0, 10)}T00:00:00Z`).getTime() - Date.now();
  return Math.ceil(ms / 86_400_000);
}

/**
 * Inventory Reports Action Viewer — stock overview KPIs, per-branch stock
 * distribution, valuation (cost-permission only), movement summaries and
 * detail, stocktake/transfer/receiving rollups, fast & slow movers, and
 * industry-aware batch/expiry + variant detail. Read-only.
 */
export function InventoryReportsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const inv = useInventoryService();
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const options = useReportFilterOptions(open ? ctx.businessId : null, ctx.actor);

  const service = open ? ctx.service : null;
  const report = useInventoryReport(service, ctx.businessId, query);
  const comparison = useBranchComparison(service, ctx.businessId, query);
  const productReport = useProductReport(service, ctx.businessId, query);
  const profile = useBusinessProfile(open ? ctx.businessId : null);
  const industry = profile.data?.industry;
  const showBatchExpiry =
    industry === 'grocery' || industry === 'pharmacy' || industry === 'cosmetics';

  const invService = open ? inv.service : null;
  const balanceQuery = useMemo<BalanceQuery>(
    () => ({ branchId: filters.branchId, pageSize: 100, sort: '-qty' }),
    [filters.branchId],
  );
  const movementQuery = useMemo<MovementQuery>(
    () => ({
      branchId: filters.branchId,
      from: query.from,
      to: query.to,
      type: (filters.movementType as StockMovementType | undefined) ?? 'all',
      pageSize: 100,
    }),
    [filters.branchId, filters.movementType, query.from, query.to],
  );
  const balances = useAllBalances(invService, ctx.businessId, balanceQuery);
  const movements = useAllMovements(invService, ctx.businessId, movementQuery);
  const expiryReports = useExpiryReports(invService, ctx.businessId);

  const d = report.data;
  const cd = comparison.data;
  const pd = productReport.data;

  const balanceRows = useMemo(() => {
    const items = balances.items ?? [];
    return [...items].sort((a, b) => {
      const sa = stockStatusOf(a);
      const sb = stockStatusOf(b);
      const rank = (s: string) => (s === 'out_of_stock' ? 0 : s === 'low_stock' ? 1 : 2);
      return rank(sa) - rank(sb) || b.onHand - a.onHand;
    });
  }, [balances.items]);
  const hasVariants = balanceRows.some((b) => b.variantId);

  const scopedExpiry = useMemo(() => {
    const rows = expiryReports.data ?? [];
    const allowed = ctx.actor?.branchIds ?? [];
    return rows.filter((r) => {
      if (filters.branchId && r.branchId !== filters.branchId) return false;
      if (allowed.length > 0 && r.branchId && !allowed.includes(r.branchId)) return false;
      return true;
    });
  }, [expiryReports.data, ctx.actor, filters.branchId]);

  const branchName = (id: string) => options.branches.find((b) => b.id === id)?.label ?? id;
  const numFmt = (n: number) => num(n, locale);

  const movementTotal = d?.movements.reduce((a, m) => a + m.count, 0) ?? 0;

  const exportMovementsCsv = () => {
    const rows = (movements.items ?? []).map((m) => [
      formatDateTime(m.createdAt, locale),
      movementLabel(t, m.type),
      m.productName,
      m.variantName ?? '',
      branchName(m.branchId),
      m.qtyDelta,
      m.performedBy,
      m.notes ?? '',
    ]);
    downloadCsv(
      `inventory-movements-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(
        [
          t('reports.fin.date'),
          t('reports.inventory.movementCol'),
          t('reports.products.nameCol'),
          t('reports.invviewer.variant'),
          t('reports.fin.branch'),
          t('reports.inventory.qtyDeltaCol'),
          'By',
          t('reports.fin.description'),
        ],
        rows,
      ),
    );
  };

  return (
    <ReportViewerDialog
      open={open}
      onClose={onClose}
      titleKey="reports.viewer.inventory.title"
      descriptionKey="reports.viewer.inventory.desc"
    >
      <div className="reports-page">
        <ReportFilters
          value={filters}
          onChange={setFilters}
          options={options}
          show={{ category: false, product: false, supplier: false, status: false, movement: true }}
          movementOptions={MOVEMENT_OPTIONS}
          onRefresh={report.refresh}
        />
        {balances.status === 'error' || movements.status === 'error' ? (
          <p className="report-note">{t('reports.state.error')}</p>
        ) : null}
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
                <KpiCard labelKey="reports.inventory.onHand" value={num(d.onHandUnits, locale)} />
                <KpiCard
                  labelKey="reports.inventory.available"
                  value={num(d.availableUnits, locale)}
                  hintKey="reports.inventory.availableHint"
                />
                <KpiCard
                  labelKey="reports.inventory.reserved"
                  value={num(d.reservedUnits, locale)}
                />
                <KpiCard
                  labelKey="reports.inventory.lowStock"
                  value={num(d.lowStockItems, locale)}
                  tone={d.lowStockItems > 0 ? 'warn' : 'default'}
                />
                <KpiCard
                  labelKey="reports.inventory.outOfStock"
                  value={num(d.outOfStockItems, locale)}
                  tone={d.outOfStockItems > 0 ? 'bad' : 'good'}
                />
                {d.quarantinedItems > 0 ? (
                  <KpiCard
                    labelKey="reports.inventory.quarantined"
                    value={num(d.quarantinedItems, locale)}
                  />
                ) : null}
                {d.valuation !== null ? (
                  <KpiCard
                    labelKey="reports.inventory.valuation"
                    value={etb(d.valuation, locale)}
                  />
                ) : (
                  <KpiCard
                    labelKey="reports.inventory.valuation"
                    value="—"
                    hintKey="reports.inventory.valuationHidden"
                  />
                )}
                <KpiCard
                  labelKey="reports.inventory.movements"
                  value={num(movementTotal, locale)}
                />
              </div>

              {cd && cd.rows.length > 0 ? (
                <ReportSection titleKey="reports.invviewer.stockByBranch">
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.sales.branchCol')}</TH>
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

              {balanceRows.length > 0 ? (
                <ReportSection
                  titleKey={
                    hasVariants ? 'reports.invviewer.variantStock' : 'reports.inventory.stockLevels'
                  }
                >
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.products.nameCol')}</TH>
                          <TH>{t('reports.products.skuCol')}</TH>
                          {hasVariants ? <TH>{t('reports.invviewer.variant')}</TH> : null}
                          <TH>{t('reports.inventory.onHand')}</TH>
                          <TH>{t('reports.inventory.reserved')}</TH>
                          <TH>{t('reports.inventory.quarantined')}</TH>
                          <TH>{t('reports.invviewer.status')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {balanceRows.slice(0, MAX_TABLE_ROWS).map((b: StockBalance) => {
                          const st = stockStatusOf(b);
                          return (
                            <TR key={b.id}>
                              <TD>{b.productName}</TD>
                              <TD>{b.productSku}</TD>
                              {hasVariants ? <TD>{b.variantName ?? '—'}</TD> : null}
                              <TD>{numFmt(b.onHand)}</TD>
                              <TD>{numFmt(b.reserved)}</TD>
                              <TD>{numFmt(b.quarantined)}</TD>
                              <TD>
                                <Badge tone={STOCK_TONE[st] ?? 'neutral'}>
                                  {t(STOCK_STATUS_KEY[st] ?? 'reports.invviewer.stockIn')}
                                </Badge>
                              </TD>
                            </TR>
                          );
                        })}
                      </TBody>
                    </Table>
                  </div>
                  {balanceRows.length > MAX_TABLE_ROWS ? (
                    <p className="report-note">
                      {t('reports.invviewer.showingFirst', {
                        shown: MAX_TABLE_ROWS,
                        total: balanceRows.length,
                      })}
                    </p>
                  ) : null}
                </ReportSection>
              ) : null}

              {showBatchExpiry && scopedExpiry.length > 0 ? (
                <ReportSection
                  titleKey="reports.invviewer.batchExpiry"
                  subtitleKey="reports.inventory.expiryHint"
                >
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.products.nameCol')}</TH>
                          <TH>{t('reports.invviewer.batch')}</TH>
                          <TH>{t('reports.invviewer.expiry')}</TH>
                          <TH>{t('reports.invviewer.qty')}</TH>
                          <TH>{t('reports.fin.branch')}</TH>
                          <TH>{t('reports.invviewer.status')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {scopedExpiry.map((r) => {
                          const dLeft = daysUntil(r.expiryDate);
                          return (
                            <TR key={r.id}>
                              <TD>{r.productName}</TD>
                              <TD>{r.batchLabel ?? '—'}</TD>
                              <TD>{r.expiryDate ? r.expiryDate.slice(0, 10) : '—'}</TD>
                              <TD>{numFmt(r.reportedQty)}</TD>
                              <TD>{branchName(r.branchId)}</TD>
                              <TD>
                                <Badge
                                  tone={
                                    dLeft !== null && dLeft < 0
                                      ? 'danger'
                                      : dLeft !== null && dLeft <= 30
                                        ? 'warning'
                                        : 'neutral'
                                  }
                                >
                                  {t(EXPIRY_STATUS_KEY[r.status] ?? 'reports.status.pending')}
                                  {dLeft !== null ? ` · ${dLeft}d` : ''}
                                </Badge>
                              </TD>
                            </TR>
                          );
                        })}
                      </TBody>
                    </Table>
                  </div>
                </ReportSection>
              ) : null}

              {d.movements.length > 0 ? (
                <ReportSection
                  titleKey="reports.inventory.movements"
                  subtitleKey="reports.inventory.movementsSub"
                >
                  <div className="mm-scroll-table">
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
                            <TD>{movementLabel(t, m.type)}</TD>
                            <TD>{num(m.count, locale)}</TD>
                            <TD>
                              {m.qtyDelta > 0 ? `+${numFmt(m.qtyDelta)}` : numFmt(m.qtyDelta)}
                            </TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                </ReportSection>
              ) : null}

              {(movements.items.length ?? 0) > 0 ? (
                <ReportSection
                  titleKey="reports.invviewer.movementDetail"
                  subtitleKey="reports.invviewer.movementDetailSub"
                  actions={<CsvButton onExport={exportMovementsCsv} />}
                >
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.fin.date')}</TH>
                          <TH>{t('reports.inventory.movementCol')}</TH>
                          <TH>{t('reports.products.nameCol')}</TH>
                          {hasVariants ? <TH>{t('reports.invviewer.variant')}</TH> : null}
                          <TH>{t('reports.fin.branch')}</TH>
                          <TH>{t('reports.inventory.qtyDeltaCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {movements.items.slice(0, MAX_TABLE_ROWS).map((m) => (
                          <TR key={m.id}>
                            <TD>{formatDateTime(m.createdAt, locale)}</TD>
                            <TD>{movementLabel(t, m.type)}</TD>
                            <TD>{m.productName}</TD>
                            {hasVariants ? <TD>{m.variantName ?? '—'}</TD> : null}
                            <TD>{branchName(m.branchId)}</TD>
                            <TD>{m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                  {movements.items.length > MAX_TABLE_ROWS ? (
                    <p className="report-note">
                      {t('reports.invviewer.showingFirst', {
                        shown: MAX_TABLE_ROWS,
                        total: movements.items.length,
                      })}
                    </p>
                  ) : null}
                </ReportSection>
              ) : null}

              <div className="reports-grid-3">
                {d.stocktakes.length > 0 ? (
                  <ReportSection titleKey="reports.inventory.stocktakes">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.inventory.statusCol')}</TH>
                          <TH>{t('reports.inventory.countCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {d.stocktakes.map((s) => (
                          <TR key={s.status}>
                            <TD>
                              <StatusPill status={s.status} />
                            </TD>
                            <TD>{num(s.count, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                    {d.pendingCounts.stocktakes > 0 ? (
                      <p className="report-note">
                        {t('reports.inventory.pendingNote', { count: d.pendingCounts.stocktakes })}
                      </p>
                    ) : null}
                  </ReportSection>
                ) : null}
                {d.transfers.length > 0 ? (
                  <ReportSection titleKey="reports.inventory.transfers">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.inventory.statusCol')}</TH>
                          <TH>{t('reports.inventory.countCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {d.transfers.map((s) => (
                          <TR key={s.status}>
                            <TD>
                              <StatusPill status={s.status} />
                            </TD>
                            <TD>{num(s.count, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                    {d.pendingCounts.transfers > 0 ? (
                      <p className="report-note">
                        {t('reports.inventory.pendingNote', { count: d.pendingCounts.transfers })}
                      </p>
                    ) : null}
                  </ReportSection>
                ) : null}
                {d.receiving.length > 0 ? (
                  <ReportSection titleKey="reports.inventory.receiving">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.inventory.statusCol')}</TH>
                          <TH>{t('reports.inventory.countCol')}</TH>
                          <TH>{t('reports.inventory.deliveredCol')}</TH>
                          <TH>{t('reports.inventory.acceptedCol')}</TH>
                          <TH>{t('reports.inventory.rejectedCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {d.receiving.map((s) => (
                          <TR key={s.status}>
                            <TD>
                              <StatusPill status={s.status} />
                            </TD>
                            <TD>{num(s.count, locale)}</TD>
                            <TD>{num(s.deliveredQty, locale)}</TD>
                            <TD>{num(s.acceptedQty, locale)}</TD>
                            <TD>{num(s.rejectedQty, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                    {d.pendingCounts.receiving > 0 ? (
                      <p className="report-note">
                        {t('reports.inventory.pendingNote', { count: d.pendingCounts.receiving })}
                      </p>
                    ) : null}
                  </ReportSection>
                ) : null}
              </div>

              {pd && (pd.topByUnits.length > 0 || pd.noSales.length > 0) ? (
                <ReportSection
                  titleKey="reports.invviewer.fastSlow"
                  subtitleKey="reports.invviewer.moversNote"
                >
                  <div className="reports-grid-2">
                    {pd.topByUnits.length > 0 ? (
                      <div>
                        <h3 className="ri-subhead">{t('reports.products.topByUnits')}</h3>
                        <div className="report-bars">
                          {pd.topByUnits.slice(0, 10).map((p) => (
                            <BarRow
                              key={`${p.productId}|${p.variantId ?? ''}`}
                              label={p.name}
                              value={p.unitsSold}
                              max={pd.topByUnits[0]?.unitsSold ?? 1}
                              display={num(p.unitsSold, locale)}
                            />
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {pd.noSales.length > 0 ? (
                      <div>
                        <h3 className="ri-subhead">{t('reports.products.noSales')}</h3>
                        <ul className="report-list">
                          {pd.noSales.slice(0, 15).map((p) => (
                            <li key={p.productId}>
                              {p.name} <span className="report-note">({p.sku})</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </ReportSection>
              ) : null}
            </>
          ) : null}
        </ReportState>
      </div>
    </ReportViewerDialog>
  );
}

// -- Paged read helpers -------------------------------------------------------
// Reports need the FULL filtered set, not just page 1. Both helpers page
// through the existing services (page/pageSize/total contract) with a hard
// cap so a pathological dataset can't loop forever.

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

interface PagedState<T> {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: T[];
  total: number;
}

function usePagedAll<T>(
  service: ReturnType<typeof useInventoryService>['service'] | null,
  businessId: string | null,
  queryKey: string,
  fetchPage: (
    svc: NonNullable<typeof service>,
    biz: string,
    page: number,
  ) => Promise<{ items: T[]; total: number }>,
): PagedState<T> {
  const [state, setState] = useState<PagedState<T>>({ status: 'idle', items: [], total: 0 });

  useEffect(() => {
    if (!service || !businessId) {
      setState({ status: 'idle', items: [], total: 0 });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading', items: [], total: 0 });
    (async () => {
      const all: T[] = [];
      let page = 1;
      let total = Infinity;
      while (all.length < total && page <= MAX_PAGES) {
        const result = await fetchPage(service, businessId, page);
        all.push(...result.items);
        total = result.total;
        if (result.items.length === 0) break;
        page += 1;
      }
      if (!cancelled) setState({ status: 'ready', items: all, total });
    })().catch(() => {
      if (!cancelled) setState({ status: 'error', items: [], total: 0 });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, businessId, queryKey]);

  return state;
}

function useAllBalances(
  service: ReturnType<typeof useInventoryService>['service'] | null,
  businessId: string | null,
  query: BalanceQuery,
): PagedState<StockBalance> {
  const queryKey = JSON.stringify(query);
  return usePagedAll(service, businessId, queryKey, (svc, biz, page) =>
    svc.listBalances(biz, { ...query, page, pageSize: PAGE_SIZE }),
  );
}

function useAllMovements(
  service: ReturnType<typeof useInventoryService>['service'] | null,
  businessId: string | null,
  query: MovementQuery,
): PagedState<StockMovement> {
  const queryKey = JSON.stringify(query);
  return usePagedAll(service, businessId, queryKey, (svc, biz, page) =>
    svc.listMovements(biz, { ...query, page, pageSize: PAGE_SIZE }),
  );
}

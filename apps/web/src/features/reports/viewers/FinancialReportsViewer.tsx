import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import { useReportsService } from '../hooks/use-reports';
import { useFinanceAccess } from '../../finance/hooks/use-finance';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  FINANCIAL_ACTIVITY_TYPES,
} from '../../finance/api/finance.types';
import type {
  CashEntryPage,
  ExpensePage,
  ExpenseBreakdown,
  FinancialActivityPage,
  SupplierBalancesReport,
} from '../../finance/api/finance.types';
import { formatDateTime, toCsv, downloadCsv } from '../utils/report-utils';
import { ReportViewerDialog } from './viewer-shell';

const RECORD_TYPES = ['all', ...FINANCIAL_ACTIVITY_TYPES] as const;

interface FinData {
  breakdown: ExpenseBreakdown;
  expenses: ExpensePage;
  suppliers: SupplierBalancesReport;
  cash: CashEntryPage;
  activity: FinancialActivityPage;
}

function categoryKey(c: string): TranslationKey {
  return `expenses.category.${c.toLowerCase()}` as TranslationKey;
}
function methodKey(m: string | undefined): TranslationKey {
  return `expenses.method.${(m ?? 'none').toLowerCase()}` as TranslationKey;
}
function recordKindKey(k: string): TranslationKey {
  return `money.records.kind.${k}` as TranslationKey;
}

/**
 * Financial Reports Action Viewer — expense analysis, supplier payment
 * positions, cash in/out and the unified recorded-activity feed, all built
 * from Money Management records. Read-only management reporting — no GL,
 * tax, reconciliation or payment processing.
 */
export function FinancialReportsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const fin = useFinanceAccess();
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const [category, setCategory] = useState<string>('all');
  const [method, setMethod] = useState<string>('all');
  const [recordType, setRecordType] = useState<string>('all');
  const query = useMemo(() => toQuery(filters), [filters]);
  const options = useReportFilterOptions(open ? ctx.businessId : null, ctx.actor);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [data, setData] = useState<FinData | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = () => setReloadToken((n) => n + 1);

  const loadKey = JSON.stringify({ q: query, category, method, recordType });
  useEffect(() => {
    if (!open || !fin.businessId || !fin.canView) {
      setStatus('idle');
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    const range = { branchId: query.branchId, from: query.from, to: query.to };
    const svc = fin.service;
    const biz = fin.businessId;
    Promise.all([
      svc.getExpenseBreakdown(biz, range),
      svc.listExpenses(biz, {
        ...range,
        category: category === 'all' ? 'all' : (category as never),
        pageSize: 100,
      }),
      svc.getSupplierBalances(biz, range),
      svc.listCashEntries(biz, { ...range, pageSize: 100 }),
      svc.getFinancialActivity(biz, {
        branchId: query.branchId,
        from: query.from,
        to: query.to,
        type: recordType === 'all' ? 'all' : (recordType as never),
        pageSize: 50,
      }),
    ])
      .then(([breakdown, expenses, suppliers, cash, activity]) => {
        if (seq.current !== current) return;
        setData({ breakdown, expenses, suppliers, cash, activity });
        setStatus('ready');
      })
      .catch(() => {
        if (seq.current !== current) setStatus('error');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fin.businessId, fin.canView, fin.service, reloadToken, loadKey]);

  const expenseItems = useMemo(() => {
    const items = data?.expenses.items ?? [];
    if (method === 'all') return items;
    return items.filter((e) => (e.paymentMethod ?? 'NONE').toLowerCase() === method.toLowerCase());
  }, [data, method]);

  const branchName = (id?: string | null) =>
    id ? (options.branches.find((b) => b.id === id)?.label ?? id) : '—';

  const exportActivityCsv = () => {
    const rows = (data?.activity.items ?? []).map((a) => [
      formatDateTime(a.at, locale),
      t(recordKindKey(a.kind)),
      a.label,
      a.reference ?? '',
      a.amount,
      branchName(a.branchId),
      a.status,
    ]);
    downloadCsv(
      `financial-activity-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(
        [
          t('reports.fin.date'),
          t('reports.fin.type'),
          t('reports.fin.description'),
          t('money.records.reference'),
          t('reports.fin.amount'),
          t('reports.fin.branch'),
          t('reports.fin.status'),
        ],
        rows,
      ),
    );
  };

  const selectCls = 'field__input field__select';
  const field = (label: string, node: ReactNode) => (
    <label className="report-filters__field field">
      <span className="field__label">{label}</span>
      {node}
    </label>
  );

  return (
    <ReportViewerDialog
      open={open}
      onClose={onClose}
      titleKey="reports.viewer.financial.title"
      descriptionKey="reports.viewer.financial.desc"
    >
      <div className="reports-page">
        <ReportFilters
          value={filters}
          onChange={setFilters}
          options={options}
          show={{ category: false, product: false, supplier: false, status: false }}
          onRefresh={refresh}
        />
        <div className="report-filters" role="search" aria-label={t('reports.filters.label')}>
          {field(
            t('reports.fin.categoryFilter'),
            <select
              className={selectCls}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="all">{t('expenses.category.all')}</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(categoryKey(c))}
                </option>
              ))}
            </select>,
          )}
          {field(
            t('reports.fin.method'),
            <select
              className={selectCls}
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="all">{t('reports.filters.allStatuses')}</option>
              {EXPENSE_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(methodKey(m))}
                </option>
              ))}
            </select>,
          )}
          {field(
            t('reports.fin.type'),
            <select
              className={selectCls}
              value={recordType}
              onChange={(e) => setRecordType(e.target.value)}
            >
              {RECORD_TYPES.map((r) => (
                <option key={r} value={r}>
                  {r === 'all' ? t('reports.filters.allStatuses') : t(recordKindKey(r))}
                </option>
              ))}
            </select>,
          )}
        </div>
        <ReportState status={status} isEmpty={false}>
          {data ? (
            <>
              <p className="report-note">{t('reports.fin.note')}</p>
              <ReportSection titleKey="reports.fin.overview">
                <div className="report-kpi-grid">
                  <KpiCard
                    labelKey="reports.fin.totalExpenses"
                    value={etb(data.breakdown.total, locale)}
                  />
                  <KpiCard
                    labelKey="reports.fin.expenseRecords"
                    value={num(data.expenses.total, locale)}
                  />
                  <KpiCard
                    labelKey="reports.fin.totalPaid"
                    value={etb(
                      data.suppliers.items.reduce((a, s) => a + s.paid, 0),
                      locale,
                    )}
                  />
                  <KpiCard
                    labelKey="reports.fin.outstanding"
                    value={etb(data.suppliers.totalOutstanding, locale)}
                    tone={data.suppliers.totalOutstanding > 0 ? 'warn' : 'default'}
                  />
                  <KpiCard
                    labelKey="reports.fin.cashIn"
                    value={etb(data.cash.totalIn, locale)}
                    tone="good"
                  />
                  <KpiCard
                    labelKey="reports.fin.cashOut"
                    value={etb(data.cash.totalOut, locale)}
                    tone="bad"
                  />
                  <KpiCard
                    labelKey="reports.fin.netCash"
                    value={etb(data.cash.net, locale)}
                    tone={data.cash.net >= 0 ? 'good' : 'bad'}
                  />
                </div>
              </ReportSection>

              <div className="reports-grid-2">
                <ReportSection
                  titleKey="reports.fin.expenses"
                  subtitleKey="reports.fin.expensesSub"
                >
                  {data.breakdown.items.length === 0 ? (
                    <p className="report-note">{t('reports.fin.noExpenses')}</p>
                  ) : (
                    <div className="report-bars">
                      {data.breakdown.items.map((b) => (
                        <BarRow
                          key={b.category}
                          label={t(categoryKey(String(b.category)))}
                          value={b.total}
                          max={Math.max(...data.breakdown.items.map((x) => x.total), 1)}
                          display={etb(b.total, locale)}
                        />
                      ))}
                    </div>
                  )}
                </ReportSection>

                <ReportSection titleKey="reports.fin.byCategory">
                  {data.breakdown.items.length === 0 ? (
                    <p className="report-note">{t('reports.fin.noExpenses')}</p>
                  ) : (
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.fin.categoryFilter')}</TH>
                          <TH>{t('reports.fin.amount')}</TH>
                          <TH>{t('reports.inventory.countCol')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {data.breakdown.items.map((b) => (
                          <TR key={b.category}>
                            <TD>{t(categoryKey(String(b.category)))}</TD>
                            <TD>{etb(b.total, locale)}</TD>
                            <TD>{num(b.count, locale)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  )}
                </ReportSection>
              </div>

              {expenseItems.length > 0 ? (
                <ReportSection titleKey="reports.fin.expenses">
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.fin.date')}</TH>
                          <TH>{t('reports.fin.description')}</TH>
                          <TH>{t('reports.fin.categoryFilter')}</TH>
                          <TH>{t('reports.fin.method')}</TH>
                          <TH>{t('reports.fin.branch')}</TH>
                          <TH>{t('reports.fin.amount')}</TH>
                          <TH>{t('reports.fin.status')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {expenseItems.slice(0, 50).map((e) => (
                          <TR key={e.id}>
                            <TD>{e.expenseDate}</TD>
                            <TD>{e.title}</TD>
                            <TD>{t(categoryKey(e.category))}</TD>
                            <TD>{e.paymentMethod ? t(methodKey(e.paymentMethod)) : '—'}</TD>
                            <TD>{branchName(e.branchId)}</TD>
                            <TD>{etb(e.amount, locale)}</TD>
                            <TD>
                              <StatusPill status={e.status === 'ACTIVE' ? 'completed' : 'voided'} />
                            </TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                </ReportSection>
              ) : null}

              <ReportSection
                titleKey="reports.fin.suppliers"
                subtitleKey="reports.fin.suppliersSub"
              >
                {data.suppliers.items.length === 0 ? (
                  <p className="report-note">{t('reports.fin.noPayments')}</p>
                ) : (
                  <>
                    <div className="mm-scroll-table">
                      <Table>
                        <THead>
                          <TR>
                            <TH>{t('reports.fin.supplier')}</TH>
                            <TH>{t('reports.fin.po')}</TH>
                            <TH>{t('reports.fin.amount')}</TH>
                            <TH>{t('reports.fin.paid')}</TH>
                            <TH>{t('reports.fin.balance')}</TH>
                            <TH>{t('reports.fin.status')}</TH>
                          </TR>
                        </THead>
                        <TBody>
                          {data.suppliers.items.slice(0, 50).map((s) => (
                            <TR key={s.purchaseOrderId}>
                              <TD>{s.supplierName}</TD>
                              <TD>{s.poNumber}</TD>
                              <TD>{etb(s.total, locale)}</TD>
                              <TD>{etb(s.paid, locale)}</TD>
                              <TD>{etb(s.balance, locale)}</TD>
                              <TD>
                                <StatusPill
                                  status={
                                    s.paymentStatus === 'PAID'
                                      ? 'completed'
                                      : s.paymentStatus === 'PARTIAL'
                                        ? 'pending_approval'
                                        : 'open'
                                  }
                                />
                              </TD>
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </div>
                    {(() => {
                      const payments = data.suppliers.items
                        .flatMap((s) =>
                          s.payments.map((p) => ({
                            ...p,
                            supplierName: s.supplierName,
                            poNumber: s.poNumber,
                          })),
                        )
                        .sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
                        .slice(0, 25);
                      return payments.length > 0 ? (
                        <>
                          <h3 className="ri-subhead">{t('reports.fin.paymentHistory')}</h3>
                          <div className="mm-scroll-table">
                            <Table>
                              <THead>
                                <TR>
                                  <TH>{t('reports.fin.date')}</TH>
                                  <TH>{t('reports.fin.supplier')}</TH>
                                  <TH>{t('reports.fin.po')}</TH>
                                  <TH>{t('reports.fin.amount')}</TH>
                                  <TH>{t('reports.fin.method')}</TH>
                                </TR>
                              </THead>
                              <TBody>
                                {payments.map((p, i) => (
                                  <TR key={i}>
                                    <TD>{p.paidAt ? formatDateTime(p.paidAt, locale) : '—'}</TD>
                                    <TD>{p.supplierName}</TD>
                                    <TD>{p.poNumber}</TD>
                                    <TD>{etb(p.amount, locale)}</TD>
                                    <TD>{p.method ? t(methodKey(p.method)) : '—'}</TD>
                                  </TR>
                                ))}
                              </TBody>
                            </Table>
                          </div>
                        </>
                      ) : null;
                    })()}
                  </>
                )}
              </ReportSection>

              <ReportSection titleKey="reports.fin.cash" subtitleKey="reports.fin.cashSub">
                {data.cash.items.length === 0 ? (
                  <p className="report-note">{t('reports.fin.noPayments')}</p>
                ) : (
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.fin.date')}</TH>
                          <TH>{t('reports.fin.branch')}</TH>
                          <TH>{t('reports.fin.type')}</TH>
                          <TH>{t('reports.fin.amount')}</TH>
                          <TH>{t('reports.fin.description')}</TH>
                          <TH>{t('money.records.reference')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {data.cash.items.slice(0, 50).map((c) => (
                          <TR key={c.id}>
                            <TD>{formatDateTime(c.occurredAt, locale)}</TD>
                            <TD>{branchName(c.branchId)}</TD>
                            <TD>
                              {c.direction === 'IN'
                                ? t('money.records.kind.cash_in')
                                : t('money.records.kind.cash_out')}
                            </TD>
                            <TD>{etb(c.amount, locale)}</TD>
                            <TD>{c.reason}</TD>
                            <TD>{c.reference}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                )}
              </ReportSection>

              <ReportSection
                titleKey="reports.fin.records"
                subtitleKey="reports.fin.recordsSub"
                actions={<CsvButton onExport={exportActivityCsv} />}
              >
                {data.activity.items.length === 0 ? (
                  <p className="report-note">{t('reports.inventory.noRecords')}</p>
                ) : (
                  <div className="mm-scroll-table">
                    <Table>
                      <THead>
                        <TR>
                          <TH>{t('reports.fin.date')}</TH>
                          <TH>{t('reports.fin.type')}</TH>
                          <TH>{t('reports.fin.description')}</TH>
                          <TH>{t('reports.fin.amount')}</TH>
                          <TH>{t('reports.fin.branch')}</TH>
                          <TH>{t('reports.fin.status')}</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {data.activity.items.map((a) => (
                          <TR key={a.id}>
                            <TD>{formatDateTime(a.at, locale)}</TD>
                            <TD>{t(recordKindKey(a.kind))}</TD>
                            <TD>{a.label}</TD>
                            <TD>{etb(a.amount, locale)}</TD>
                            <TD>{branchName(a.branchId)}</TD>
                            <TD>
                              <StatusPill status={a.status} />
                            </TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                )}
              </ReportSection>
            </>
          ) : null}
        </ReportState>
      </div>
    </ReportViewerDialog>
  );
}

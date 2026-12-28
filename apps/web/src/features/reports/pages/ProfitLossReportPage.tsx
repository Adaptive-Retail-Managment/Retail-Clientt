import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  SelectField,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TextField,
} from '../../../components/ui';
import { formatETB } from '../../../lib/format';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessBranch } from '../../dashboard/api/business-context.service';
import { useFinanceAccess } from '../../finance/hooks/use-finance';
import type {
  BranchProfitabilityReport,
  ExpenseBreakdown,
  FinanceDateRange,
  FinanceOverview,
  SalaryReport,
  SupplierBalancesReport,
} from '../../finance/api/finance.types';
import '../reports.css';
import '../../finance/finance.css';

function Row({
  label,
  value,
  strong,
  negative,
}: {
  label: string;
  value: number;
  strong?: boolean;
  negative?: boolean;
}) {
  return (
    <tr>
      <td>{label}</td>
      <td style={{ textAlign: 'right', fontWeight: strong ? 700 : 400 }}>
        <span className={negative && value < 0 ? 'finance-stat__value--negative' : undefined}>
          {formatETB(value)}
        </span>
      </td>
    </tr>
  );
}

/**
 * Profit & loss report — revenue, COGS, gross profit, operating expenses
 * (incl. salary) and net operating profit, plus expense breakdown, salary,
 * supplier outstanding and branch profitability. Same aggregation as the
 * dashboard financial overview.
 */
export function ProfitLossReportPage() {
  const { t } = useTranslation();
  const { service, businessId, canView, businessWide, branchIds } = useFinanceAccess();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [branchId, setBranchId] = useState('');
  const [branches, setBranches] = useState<BusinessBranch[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  const range = useMemo<FinanceDateRange | undefined>(() => {
    const r: FinanceDateRange = {};
    if (from) r.from = from;
    if (to) r.to = to;
    if (branchId) r.branchId = branchId;
    return Object.keys(r).length ? r : undefined;
  }, [from, to, branchId]);

  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error' | 'forbidden'>('idle');
  const [pnl, setPnl] = useState<FinanceOverview | null>(null);
  const [expenses, setExpenses] = useState<ExpenseBreakdown | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierBalancesReport | null>(null);
  const [branchReport, setBranchReport] = useState<BranchProfitabilityReport | null>(null);
  const [salary, setSalary] = useState<SalaryReport | null>(null);

  useEffect(() => {
    if (!businessId) return;
    void getBusinessContextService()
      .getContext(businessId)
      .then((p) => setBranches(p.branches));
  }, [businessId]);

  const allowedBranchIds = businessWide ? branches.map((b) => b.branchId) : branchIds;
  const branchOptions = useMemo(
    () => [
      { value: '', label: t('reports.finance.allBranches') },
      ...allowedBranchIds
        .map((id) => branches.find((b) => b.branchId === id))
        .filter((b): b is BusinessBranch => !!b)
        .map((b) => ({ value: b.branchId, label: b.branchName })),
    ],
    [allowedBranchIds, branches, t],
  );

  useEffect(() => {
    if (!businessId || !canView) {
      setState(canView ? 'idle' : 'forbidden');
      return;
    }
    let alive = true;
    setState('loading');
    Promise.all([
      service.getProfitLoss(businessId, range),
      service.getExpenseBreakdown(businessId, range),
      service.getSupplierBalances(businessId, range),
      service.getBranchProfitability(businessId, range),
      businessWide
        ? service.getSalaryReport(businessId, range).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([p, e, s, b, sal]) => {
        if (!alive) return;
        setPnl(p);
        setExpenses(e);
        setSuppliers(s);
        setBranchReport(b);
        setSalary(sal);
        setState('ready');
      })
      .catch(() => {
        if (alive) setState('error');
      });
    return () => {
      alive = false;
    };
  }, [service, businessId, canView, businessWide, range, reloadToken]);

  const branchName = useCallback(
    (id: string) => branches.find((b) => b.branchId === id)?.branchName ?? id,
    [branches],
  );

  if (!canView) {
    return (
      <EmptyState
        title={t('reports.finance.forbidden.title')}
        description={t('reports.finance.forbidden.sub')}
      />
    );
  }

  return (
    <div className="finance-report-page">
      <div className="finance-filters">
        <TextField
          label={t('reports.finance.from')}
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <TextField
          label={t('reports.finance.to')}
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        {branchOptions.length > 1 ? (
          <SelectField
            label={t('reports.finance.branch')}
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            options={branchOptions}
          />
        ) : null}
        <Button variant="ghost" onClick={refresh}>
          {t('reports.filters.refresh')}
        </Button>
      </div>

      {state === 'loading' || state === 'idle' ? (
        <Skeleton height="24rem" />
      ) : state === 'error' ? (
        <Alert tone="danger">{t('reports.finance.error')}</Alert>
      ) : pnl ? (
        <>
          <Card>
            <h2 className="inv-card-title">{t('reports.finance.pnl.title')}</h2>
            <Table>
              <TBody>
                <Row label={t('reports.finance.pnl.revenue')} value={pnl.totalRevenue} />
                <Row label={t('reports.finance.pnl.refunds')} value={-pnl.refunds} />
                <Row label={t('reports.finance.pnl.cogs')} value={-pnl.cogs} />
                <Row label={t('reports.finance.pnl.grossProfit')} value={pnl.grossProfit} strong />
                <Row label={t('reports.finance.pnl.expenses')} value={-pnl.expenses} />
                <Row label={t('reports.finance.pnl.salary')} value={-pnl.salaryExpense} />
                <Row
                  label={t('reports.finance.pnl.netProfit')}
                  value={pnl.netOperatingProfit}
                  strong
                  negative
                />
              </TBody>
            </Table>
            <p className="muted">{t('reports.finance.pnl.note')}</p>
          </Card>

          <Card>
            <h2 className="inv-card-title">{t('reports.finance.expenses.title')}</h2>
            {!expenses || expenses.items.length === 0 ? (
              <p className="muted">{t('reports.finance.expenses.empty')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('reports.finance.expenses.category')}</TH>
                    <TH>{t('reports.finance.expenses.count')}</TH>
                    <TH>{t('reports.finance.expenses.total')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {expenses.items.map((r) => (
                    <TR key={r.category}>
                      <TD>
                        {t(
                          `expenses.category.${String(r.category).toLowerCase()}` as TranslationKey,
                        )}
                      </TD>
                      <TD>{r.count}</TD>
                      <TD>{formatETB(r.total)}</TD>
                    </TR>
                  ))}
                  <TR>
                    <TD>
                      <strong>{t('reports.finance.expenses.grandTotal')}</strong>
                    </TD>
                    <TD />
                    <TD>
                      <strong>{formatETB(expenses.total)}</strong>
                    </TD>
                  </TR>
                </TBody>
              </Table>
            )}
          </Card>

          {businessWide && salary ? (
            <Card>
              <h2 className="inv-card-title">{t('reports.finance.salary.title')}</h2>
              <Table>
                <TBody>
                  <Row label={t('reports.finance.salary.due')} value={salary.summary.amountDue} />
                  <Row label={t('reports.finance.salary.paid')} value={salary.summary.amountPaid} />
                  <Row
                    label={t('reports.finance.salary.outstanding')}
                    value={salary.summary.outstanding}
                    strong
                  />
                </TBody>
              </Table>
            </Card>
          ) : null}

          <Card>
            <h2 className="inv-card-title">{t('reports.finance.suppliers.title')}</h2>
            {!suppliers || suppliers.items.length === 0 ? (
              <p className="muted">{t('reports.finance.suppliers.empty')}</p>
            ) : (
              <>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.finance.suppliers.po')}</TH>
                      <TH>{t('reports.finance.suppliers.supplier')}</TH>
                      <TH>{t('reports.finance.suppliers.branch')}</TH>
                      <TH>{t('reports.finance.suppliers.total')}</TH>
                      <TH>{t('reports.finance.suppliers.paid')}</TH>
                      <TH>{t('reports.finance.suppliers.balance')}</TH>
                      <TH>{t('reports.finance.suppliers.status')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {suppliers.items.map((i) => (
                      <TR key={i.purchaseOrderId}>
                        <TD>{i.poNumber}</TD>
                        <TD>{i.supplierName}</TD>
                        <TD>{i.branchName ?? branchName(i.branchId)}</TD>
                        <TD>{formatETB(i.total)}</TD>
                        <TD>{formatETB(i.paid)}</TD>
                        <TD>
                          <strong>{formatETB(i.balance)}</strong>
                        </TD>
                        <TD>
                          <Badge
                            tone={
                              i.paymentStatus === 'PAID'
                                ? 'success'
                                : i.paymentStatus === 'PARTIAL'
                                  ? 'info'
                                  : 'warning'
                            }
                          >
                            {t(
                              `supplierPayments.status.${i.paymentStatus.toLowerCase()}` as TranslationKey,
                            )}
                          </Badge>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                <p className="muted">
                  {t('reports.finance.suppliers.grand', {
                    amount: formatETB(suppliers.totalOutstanding),
                  })}
                </p>
              </>
            )}
          </Card>

          <Card>
            <h2 className="inv-card-title">{t('reports.finance.branches.title')}</h2>
            {!branchReport || branchReport.items.length === 0 ? (
              <p className="muted">{t('reports.finance.branches.empty')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('reports.finance.branches.branch')}</TH>
                    <TH>{t('reports.finance.branches.revenue')}</TH>
                    <TH>{t('reports.finance.branches.cogs')}</TH>
                    <TH>{t('reports.finance.branches.gross')}</TH>
                    <TH>{t('reports.finance.branches.expenses')}</TH>
                    <TH>{t('reports.finance.branches.net')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {branchReport.items.map((b) => (
                    <TR key={b.branchId}>
                      <TD>{b.branchName}</TD>
                      <TD>{formatETB(b.revenue)}</TD>
                      <TD>{formatETB(b.cogs)}</TD>
                      <TD>{formatETB(b.grossProfit)}</TD>
                      <TD>{formatETB(b.operatingExpenses)}</TD>
                      <TD>
                        <strong
                          className={b.netProfit < 0 ? 'finance-stat__value--negative' : undefined}
                        >
                          {formatETB(b.netProfit)}
                        </strong>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

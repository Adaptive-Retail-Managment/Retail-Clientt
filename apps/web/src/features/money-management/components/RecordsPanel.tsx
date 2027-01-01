/**
 * Financial Records panel — read-only unified viewer over the existing
 * financial activity feed: sales, refunds, expenses, salary payments,
 * supplier payments (PO-tied and standalone) and non-POS cash in/out.
 *
 * This is a projection of records owned by their modules — it never
 * creates or mutates transactions. Requires reports.view/reports.branch.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  SelectField,
  Spinner,
  Table,
  TBody,
  TD,
  TextField,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { formatDateTime, formatETB } from '../../../lib/format';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessBranch } from '../../dashboard/api/business-context.service';
import { useFinanceAccess } from '../../finance/hooks/use-finance';
import {
  FINANCIAL_ACTIVITY_TYPES,
  type FinancialActivityEntry,
  type FinancialActivityPage,
  type FinancialActivityQuery,
  type FinancialActivityType,
} from '../../finance/api/finance.types';
import '../../finance/finance.css';
import '../money-management.css';

const PAGE_SIZE = 50;

function kindLabel(t: (k: TranslationKey) => string, kind: string): string {
  const key = `money.records.kind.${kind}` as TranslationKey;
  const label = t(key);
  return label === key ? kind.replace(/_/g, ' ') : label;
}

function kindTone(kind: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (kind === 'sale' || kind === 'cash_in') return 'success';
  if (kind === 'refund' || kind === 'cash_out') return 'warning';
  if (kind === 'expense' || kind === 'salary_payment' || kind === 'supplier_payment')
    return 'danger';
  return 'info';
}

export function RecordsPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { service, businessId, canView, businessWide, branchIds } = useFinanceAccess();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<FinancialActivityType | 'all'>('all');
  const [branchFilter, setBranchFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [data, setData] = useState<FinancialActivityPage | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [detail, setDetail] = useState<FinancialActivityEntry | null>(null);

  const [branches, setBranches] = useState<BusinessBranch[]>([]);
  useEffect(() => {
    if (!businessId) return;
    let alive = true;
    void getBusinessContextService()
      .getContext(businessId)
      .then((p) => {
        if (alive) setBranches(p.branches);
      });
    return () => {
      alive = false;
    };
  }, [businessId]);

  const allowedBranchIds = useMemo(
    () => (businessWide ? branches.map((b) => b.branchId) : branchIds),
    [businessWide, branches, branchIds],
  );

  const branchName = useCallback(
    (id?: string | null, name?: string) => {
      if (name) return name;
      if (!id) return '—';
      return branches.find((b) => b.branchId === id)?.branchName ?? id;
    },
    [branches],
  );

  const query = useMemo<FinancialActivityQuery>(
    () => ({
      q: search || undefined,
      type: typeFilter,
      branchId: branchFilter || undefined,
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [search, typeFilter, branchFilter, from, to, page],
  );

  useEffect(() => {
    if (!open || !businessId || !canView) {
      setStatus('idle');
      return;
    }
    let alive = true;
    setStatus('loading');
    service
      .getFinancialActivity(businessId, query)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [service, businessId, canView, query, reloadToken, open]);

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <Dialog
        open={open}
        size="workspace"
        onClose={onClose}
        title={t('money.records.title')}
      >
        {!canView ? (
          <EmptyState
            title={t('money.noPermission')}
            description={t('money.noPermissionBody')}
          />
        ) : status === 'loading' || status === 'idle' ? (
          <div className="expenses-state" aria-busy="true">
            <Spinner label={t('money.loading')} />
          </div>
        ) : status === 'error' || !data ? (
          <EmptyState title={t('money.errors.generic')} />
        ) : (
          <>
            <div className="mm-panel-toolbar">
              <div className="expenses-filters" role="search" style={{ flex: 1 }}>
                <TextField
                  label={t('money.filters.search')}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t('money.records.searchPlaceholder')}
                />
                <SelectField
                  label={t('money.filters.type')}
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value as FinancialActivityType | 'all');
                    setPage(1);
                  }}
                  options={[
                    { value: 'all', label: t('money.filters.all') },
                    ...FINANCIAL_ACTIVITY_TYPES.map((k) => ({
                      value: k,
                      label: kindLabel(t, k),
                    })),
                  ]}
                />
                <SelectField
                  label={t('money.filters.branch')}
                  value={branchFilter}
                  onChange={(e) => {
                    setBranchFilter(e.target.value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: t('money.filters.all') },
                    ...allowedBranchIds
                      .map((id) => branches.find((b) => b.branchId === id))
                      .filter((b): b is BusinessBranch => !!b)
                      .map((b) => ({ value: b.branchId, label: b.branchName })),
                  ]}
                />
                <TextField
                  label={t('money.filters.from')}
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                />
                <TextField
                  label={t('money.filters.to')}
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Button variant="ghost" onClick={refresh}>
                {t('reports.filters.refresh')}
              </Button>
            </div>

            {data.items.length === 0 ? (
              <EmptyState
                title={t('money.records.emptyTitle')}
                description={t('money.records.emptySub')}
              />
            ) : (
              <div className="ui-card mm-scroll-table">
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('money.records.colDate')}</TH>
                      <TH>{t('money.filters.type')}</TH>
                      <TH>{t('money.records.colDescription')}</TH>
                      <TH>{t('money.records.colBranch')}</TH>
                      <TH>{t('money.expenses.colAmount')}</TH>
                      <TH>{t('money.records.reference')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {data.items.map((e) => (
                      <TR key={e.id}>
                        <TD>{formatDateTime(e.at)}</TD>
                        <TD>
                          <Badge tone={kindTone(e.kind)}>{kindLabel(t, e.kind)}</Badge>
                        </TD>
                        <TD>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setDetail(e)}
                          >
                            {e.label}
                          </button>
                        </TD>
                        <TD>{branchName(e.branchId, e.branchName)}</TD>
                        <TD>
                          <span className={e.amount >= 0 ? 'mm-amount--in' : 'mm-amount--out'}>
                            {e.amount >= 0 ? '+' : '−'}
                            {formatETB(Math.abs(e.amount))}
                          </span>
                        </TD>
                        <TD>{e.reference ?? '—'}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}

            {totalPages > 1 ? (
              <div className="expenses-pager">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  {t('ui.pagination.prev')}
                </Button>
                <span>{t('ui.pagination.page', { page, total: totalPages })}</span>
                <Button
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('ui.pagination.next')}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Dialog>

      <Dialog
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail?.label ?? ''}
        size="sm"
      >
        {detail ? (
          <>
            <dl className="mm-record-detail">
              <div>
                <dt>{t('money.filters.type')}</dt>
                <dd>{kindLabel(t, detail.kind)}</dd>
              </div>
              <div>
                <dt>{t('money.expenses.formAmount')}</dt>
                <dd>
                  <span className={detail.amount >= 0 ? 'mm-amount--in' : 'mm-amount--out'}>
                    {detail.amount >= 0 ? '+' : '−'}
                    {formatETB(Math.abs(detail.amount))}
                  </span>{' '}
                  {detail.currency}
                </dd>
              </div>
              <div>
                <dt>{t('money.records.colDate')}</dt>
                <dd>{formatDateTime(detail.at)}</dd>
              </div>
              <div>
                <dt>{t('money.records.colBranch')}</dt>
                <dd>{branchName(detail.branchId, detail.branchName)}</dd>
              </div>
              <div>
                <dt>{t('money.records.reference')}</dt>
                <dd>{detail.reference ?? '—'}</dd>
              </div>
              <div>
                <dt>{t('money.records.colStatus')}</dt>
                <dd>{detail.status}</dd>
              </div>
            </dl>
            <div className="mm-dialog-actions">
              <Button variant="secondary" onClick={() => setDetail(null)}>
                {t('ui.dialog.close')}
              </Button>
            </div>
          </>
        ) : null}
      </Dialog>
    </>
  );
}

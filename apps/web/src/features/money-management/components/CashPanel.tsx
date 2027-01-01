/**
 * Cash Management panel — Action Form (record cash received / paid out
 * outside POS) + Action Viewer (history with in/out/net totals) inside one
 * workspace dialog.
 *
 * These are operational money records only: POS sales and register sessions
 * stay owned by POS and are never duplicated here. References are generated
 * by the backend/demo service (CASH-…). Owner-only (`expenses.manage`).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Form,
  FormGrid,
  FormSection,
  SelectField,
  Spinner,
  Table,
  TBody,
  TD,
  TextAreaField,
  TextField,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { formatDateTime, formatETB } from '../../../lib/format';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessBranch } from '../../dashboard/api/business-context.service';
import { useFinanceAccess } from '../../finance/hooks/use-finance';
import { DemoFinanceError } from '../../finance/api/demo-finance.service';
import type {
  CashEntryDirection,
  CashEntryInput,
  CashEntryPage,
  CashEntryQuery,
  CashEntryRecord,
} from '../../finance/api/finance.types';
import '../../finance/finance.css';
import '../money-management.css';

const IN_REASONS = ['owner_deposit', 'other_income', 'transfer_in', 'reimbursement'] as const;
const OUT_REASONS = [
  'petty_cash',
  'supplier_payment',
  'expense_payment',
  'owner_withdrawal',
  'other_expense',
] as const;

interface FormState {
  direction: CashEntryDirection;
  branchId: string;
  amount: string;
  reason: string;
  occurredAt: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  direction: 'IN',
  branchId: '',
  amount: '',
  reason: IN_REASONS[0],
  occurredAt: new Date().toISOString().slice(0, 10),
  notes: '',
};

const PAGE_SIZE = 25;

function errorMessage(err: unknown, t: (k: TranslationKey) => string): string {
  if (err instanceof DemoFinanceError) {
    if (err.code === 'FORBIDDEN') return t('money.errors.forbidden');
    if (err.code === 'NOT_FOUND') return t('money.errors.notFound');
    if (err.code === 'VALIDATION') return t('money.errors.validation');
    return t('money.errors.conflict');
  }
  return t('money.errors.generic');
}

function reasonLabel(t: (k: TranslationKey) => string, reason: string): string {
  const key = `money.cash.reason.${reason}` as TranslationKey;
  const label = t(key);
  return label === key ? reason : label;
}

export function CashPanel({
  open,
  onClose,
  initialView = 'list',
}: {
  open: boolean;
  onClose: () => void;
  initialView?: 'form' | 'list';
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const { service, businessId, canManageExpenses, businessWide, branchIds } = useFinanceAccess();

  const [view, setView] = useState<'list' | 'form'>(initialView);
  const [directionFilter, setDirectionFilter] = useState<CashEntryDirection | 'all'>('all');
  const [branchFilter, setBranchFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [data, setData] = useState<CashEntryPage | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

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
    (id?: string | null) => {
      if (!id) return '—';
      return branches.find((b) => b.branchId === id)?.branchName ?? id;
    },
    [branches],
  );

  const query = useMemo<CashEntryQuery>(
    () => ({
      branchId: branchFilter || undefined,
      direction: directionFilter,
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [directionFilter, branchFilter, from, to, page],
  );

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!open || !businessId || !canManageExpenses) {
      setStatus('idle');
      return;
    }
    let alive = true;
    setStatus('loading');
    service
      .listCashEntries(businessId, query)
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
  }, [service, businessId, canManageExpenses, query, reloadToken, open]);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<CashEntryRecord | null>(null);

  const openCreate = useCallback(() => {
    setForm({ ...EMPTY_FORM, branchId: allowedBranchIds[0] ?? '' });
    setFormError(null);
    setView('form');
  }, [allowedBranchIds]);

  const reasons = form.direction === 'IN' ? IN_REASONS : OUT_REASONS;

  // Branch list resolves asynchronously — prefill the first allowed branch
  // once it arrives so the required field is never silently empty.
  useEffect(() => {
    if (view === 'form' && !form.branchId && allowedBranchIds.length > 0) {
      setForm((f) => ({ ...f, branchId: allowedBranchIds[0] ?? '' }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, allowedBranchIds]);

  const submitForm = async () => {
    if (!businessId) return;
    const amount = Number(form.amount);
    if (!form.branchId || !(amount > 0) || !form.reason || !form.occurredAt) {
      setFormError(t('money.errors.validation'));
      return;
    }
    setBusy(true);
    try {
      const input: CashEntryInput = {
        branchId: form.branchId,
        direction: form.direction,
        amount,
        reason: form.reason,
        occurredAt: form.occurredAt,
        notes: form.notes.trim() || undefined,
      };
      const created = await service.createCashEntry(businessId, input);
      push(t('money.cash.toastCreated', { reference: created.reference }), 'success');
      setView('list');
      refresh();
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <Dialog
        open={open && view === 'list'}
        size="workspace"
        onClose={onClose}
        title={t('money.cash.title')}
      >
        {!canManageExpenses ? (
          <EmptyState title={t('money.noPermission')} description={t('money.noPermissionBody')} />
        ) : status === 'loading' || status === 'idle' ? (
          <div className="expenses-state" aria-busy="true">
            <Spinner label={t('money.loading')} />
          </div>
        ) : status === 'error' || !data ? (
          <EmptyState title={t('money.errors.generic')} />
        ) : (
          <>
            <div className="mm-stats">
              <div className="mm-stat">
                <div className="mm-stat__label">{t('money.cash.cashIn')}</div>
                <div className="mm-stat__value mm-stat__value--in">{formatETB(data.totalIn)}</div>
              </div>
              <div className="mm-stat">
                <div className="mm-stat__label">{t('money.cash.cashOut')}</div>
                <div className="mm-stat__value mm-stat__value--out">{formatETB(data.totalOut)}</div>
              </div>
              <div className="mm-stat">
                <div className="mm-stat__label">{t('money.cash.netMovement')}</div>
                <div className="mm-stat__value">{formatETB(data.net)}</div>
              </div>
            </div>

            <div className="mm-panel-toolbar">
              <div className="expenses-filters" role="search" style={{ flex: 1 }}>
                <SelectField
                  label={t('money.filters.direction')}
                  value={directionFilter}
                  onChange={(e) => {
                    setDirectionFilter(e.target.value as CashEntryDirection | 'all');
                    setPage(1);
                  }}
                  options={[
                    { value: 'all', label: t('money.filters.all') },
                    { value: 'IN', label: t('money.cash.directionIn') },
                    { value: 'OUT', label: t('money.cash.directionOut') },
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
              <Button onClick={openCreate}>{t('money.new')}</Button>
            </div>

            {data.items.length === 0 ? (
              <EmptyState
                title={t('money.cash.emptyTitle')}
                description={t('money.cash.emptySub')}
              />
            ) : (
              <div className="ui-card mm-scroll-table">
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('money.records.colDate')}</TH>
                      <TH>{t('money.cash.colDirection')}</TH>
                      <TH>{t('money.cash.colReason')}</TH>
                      <TH>{t('money.cash.colBranch')}</TH>
                      <TH>{t('money.expenses.colAmount')}</TH>
                      <TH>{t('money.records.reference')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {data.items.map((c) => (
                      <TR key={c.id}>
                        <TD>{formatDateTime(c.occurredAt)}</TD>
                        <TD>
                          <Badge tone={c.direction === 'IN' ? 'success' : 'warning'}>
                            {c.direction === 'IN'
                              ? t('money.cash.directionIn')
                              : t('money.cash.directionOut')}
                          </Badge>
                        </TD>
                        <TD>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setDetail(c)}
                          >
                            {reasonLabel(t, c.reason)}
                          </button>
                        </TD>
                        <TD>{branchName(c.branchId)}</TD>
                        <TD>
                          <span
                            className={c.direction === 'IN' ? 'mm-amount--in' : 'mm-amount--out'}
                          >
                            {c.direction === 'IN' ? '+' : '−'}
                            {formatETB(c.amount)}
                          </span>
                        </TD>
                        <TD>{c.reference}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}

            {totalPages > 1 ? (
              <div className="expenses-pager">
                <Button
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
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
        open={open && view === 'form'}
        size="workspace"
        onClose={() => setView('list')}
        title={t('money.cash.formTitle')}
      >
        <Form
          data-tour="cash-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void submitForm();
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <FormSection>
            <FormGrid columns={2}>
              <SelectField
                label={t('money.cash.formDirection')}
                value={form.direction}
                onChange={(e) => {
                  const direction = e.target.value as CashEntryDirection;
                  const nextReasons = direction === 'IN' ? IN_REASONS : OUT_REASONS;
                  setForm((f) => ({
                    ...f,
                    direction,
                    reason: nextReasons.includes(f.reason as never) ? f.reason : nextReasons[0],
                  }));
                }}
                options={[
                  { value: 'IN', label: t('money.cash.directionIn') },
                  { value: 'OUT', label: t('money.cash.directionOut') },
                ]}
              />
              <SelectField
                label={t('money.cash.formBranch')}
                value={form.branchId}
                onChange={(e) => setForm((f) => ({ ...f, branchId: e.target.value }))}
                options={allowedBranchIds
                  .map((id) => branches.find((b) => b.branchId === id))
                  .filter((b): b is BusinessBranch => !!b)
                  .map((b) => ({ value: b.branchId, label: b.branchName }))}
              />
            </FormGrid>
            <FormGrid columns={2}>
              <TextField
                label={t('money.expenses.formAmount')}
                type="number"
                min="0.01"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                required
              />
              <SelectField
                label={t('money.cash.formReason')}
                value={form.reason}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                options={reasons.map((r) => ({
                  value: r,
                  label: reasonLabel(t, r),
                }))}
              />
            </FormGrid>
            <TextField
              label={t('money.cash.formDate')}
              type="date"
              value={form.occurredAt}
              onChange={(e) => setForm((f) => ({ ...f, occurredAt: e.target.value }))}
              required
            />
            <TextAreaField
              label={t('money.expenses.formNotes')}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </FormSection>
          <div className="mm-dialog-actions">
            <Button variant="secondary" onClick={() => setView('list')} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button type="submit" loading={busy} disabled={busy}>
              {busy ? t('money.saving') : t('money.save')}
            </Button>
          </div>
        </Form>
      </Dialog>

      <Dialog
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? reasonLabel(t, detail.reason) : ''}
        size="sm"
      >
        {detail ? (
          <>
            <dl className="mm-record-detail">
              <div>
                <dt>{t('money.cash.colDirection')}</dt>
                <dd>
                  {detail.direction === 'IN'
                    ? t('money.cash.directionIn')
                    : t('money.cash.directionOut')}
                </dd>
              </div>
              <div>
                <dt>{t('money.expenses.formAmount')}</dt>
                <dd>{formatETB(detail.amount)}</dd>
              </div>
              <div>
                <dt>{t('money.cash.colBranch')}</dt>
                <dd>{branchName(detail.branchId)}</dd>
              </div>
              <div>
                <dt>{t('money.records.colDate')}</dt>
                <dd>{formatDateTime(detail.occurredAt)}</dd>
              </div>
              <div>
                <dt>{t('money.records.reference')}</dt>
                <dd>{detail.reference}</dd>
              </div>
              <div>
                <dt>{t('money.expenses.colRecordedBy')}</dt>
                <dd>{detail.recordedBy ?? '—'}</dd>
              </div>
              {detail.notes ? (
                <div style={{ gridColumn: '1 / -1' }}>
                  <dt>{t('money.expenses.formNotes')}</dt>
                  <dd>{detail.notes}</dd>
                </div>
              ) : null}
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

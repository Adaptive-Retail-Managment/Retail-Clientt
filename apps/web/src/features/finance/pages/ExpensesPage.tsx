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
  TH,
  THead,
  TR,
  TextAreaField,
  TextField,
  useToast,
} from '../../../components/ui';
import { formatDate, formatETB } from '../../../lib/format';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessBranch } from '../../dashboard/api/business-context.service';
import { useFinanceAccess } from '../hooks/use-finance';
import { DemoFinanceError } from '../api/demo-finance.service';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  type ExpenseCategory,
  type ExpenseInput,
  type ExpensePaymentMethod,
  type ExpenseQuery,
  type ExpenseRecord,
  type ExpenseStatus,
} from '../api/finance.types';
import '../finance.css';

interface FormState {
  title: string;
  category: ExpenseCategory;
  amount: string;
  expenseDate: string;
  paymentMethod: ExpensePaymentMethod | '';
  branchId: string; // '' = business-wide
  description: string;
}

const EMPTY_FORM: FormState = {
  title: '',
  category: 'OTHER',
  amount: '',
  expenseDate: new Date().toISOString().slice(0, 10),
  paymentMethod: '',
  branchId: '',
  description: '',
};

const PAGE_SIZE = 25;

function errorMessage(err: unknown, t: (k: TranslationKey) => string): string {
  if (err instanceof DemoFinanceError) {
    if (err.code === 'FORBIDDEN') return t('expenses.error.forbidden');
    if (err.code === 'NOT_FOUND') return t('expenses.error.notFound');
    if (err.code === 'VALIDATION') return t('expenses.error.validation');
    return t('expenses.error.conflict');
  }
  return t('expenses.error.generic');
}

function toInput(f: FormState): ExpenseInput {
  return {
    title: f.title.trim(),
    category: f.category,
    amount: Number(f.amount),
    expenseDate: f.expenseDate,
    paymentMethod: f.paymentMethod || undefined,
    branchId: f.branchId || null,
    description: f.description.trim() || undefined,
  };
}

/**
 * Expenses — operating-expense management (rent, utilities, marketing…).
 * Owner-only (`expenses.manage`); managers and cashiers see the forbidden
 * state. Voided expenses stay for audit but drop out of totals.
 */
export function ExpensesPage() {
  const { t } = useTranslation();
  const { push } = useToast();
  const { service, businessId, canView, canManageExpenses, businessWide, branchIds } =
    useFinanceAccess();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus | 'all'>('ACTIVE');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'forbidden'>(
    'idle',
  );
  const [items, setItems] = useState<ExpenseRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);

  const query = useMemo<ExpenseQuery>(
    () => ({
      q: search || undefined,
      category: categoryFilter,
      status: statusFilter,
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [search, categoryFilter, statusFilter, from, to, page],
  );

  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId || !canView) {
      setStatus(canView ? 'idle' : 'forbidden');
      setItems([]);
      return;
    }
    let alive = true;
    setStatus('loading');
    service
      .listExpenses(businessId, query)
      .then((res) => {
        if (!alive) return;
        setItems(res.items);
        setTotal(res.total);
        setTotalAmount(res.totalAmount);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [service, businessId, canView, query, reloadToken]);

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

  const branchName = useCallback(
    (id?: string | null) => {
      if (!id) return t('expenses.branch.businessWide');
      return branches.find((b) => b.branchId === id)?.branchName ?? id;
    },
    [branches, t],
  );

  const allowedBranchIds = useMemo(
    () => (businessWide ? branches.map((b) => b.branchId) : branchIds),
    [businessWide, branches, branchIds],
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmVoid, setConfirmVoid] = useState<ExpenseRecord | null>(null);

  const openCreate = useCallback(() => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, branchId: allowedBranchIds[0] ?? '' });
    setFormError(null);
    setFormOpen(true);
  }, [allowedBranchIds]);

  const openEdit = useCallback((e: ExpenseRecord) => {
    setEditing(e);
    setForm({
      title: e.title,
      category: e.category,
      amount: String(e.amount),
      expenseDate: e.expenseDate,
      paymentMethod: e.paymentMethod ?? '',
      branchId: e.branchId ?? '',
      description: e.description ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  }, []);

  const submitForm = async () => {
    if (!businessId) return;
    const input = toInput(form);
    if (!input.title || !(input.amount > 0) || !input.expenseDate) {
      setFormError(t('expenses.error.validation'));
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await service.updateExpense(businessId, editing.id, input);
        push(t('expenses.toast.updated'), 'success');
      } else {
        await service.createExpense(businessId, input);
        push(t('expenses.toast.created'), 'success');
      }
      setFormOpen(false);
      refresh();
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const confirmVoidExpense = async () => {
    if (!businessId || !confirmVoid) return;
    setBusy(true);
    try {
      await service.voidExpense(businessId, confirmVoid.id);
      push(t('expenses.toast.voided'), 'success');
      setConfirmVoid(null);
      refresh();
    } catch (err) {
      push(errorMessage(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="expenses-page">
      <header className="page-header">
        <div>
          <h1>{t('expenses.title')}</h1>
          <p className="page-header__sub">{t('expenses.subtitle')}</p>
        </div>
        {canManageExpenses ? (
          <div className="page-header__actions">
            <Button onClick={openCreate}>{t('expenses.actions.add')}</Button>
          </div>
        ) : null}
      </header>

      <div className="expenses-filters" role="search">
        <TextField
          label={t('expenses.filters.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder={t('expenses.filters.searchPlaceholder')}
        />
        <SelectField
          label={t('expenses.filters.category')}
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as ExpenseCategory | 'all');
            setPage(1);
          }}
          options={[
            { value: 'all', label: t('expenses.category.all') },
            ...EXPENSE_CATEGORIES.map((c) => ({
              value: c,
              label: t(`expenses.category.${c.toLowerCase()}` as TranslationKey),
            })),
          ]}
        />
        <SelectField
          label={t('expenses.filters.status')}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as ExpenseStatus | 'all');
            setPage(1);
          }}
          options={[
            { value: 'ACTIVE', label: t('expenses.status.active') },
            { value: 'VOIDED', label: t('expenses.status.voided') },
            { value: 'all', label: t('expenses.status.all') },
          ]}
        />
        <TextField
          label={t('expenses.filters.from')}
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
        />
        <TextField
          label={t('expenses.filters.to')}
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
        />
        <Button variant="ghost" onClick={refresh}>
          {t('reports.filters.refresh')}
        </Button>
      </div>

      {status === 'ready' ? (
        <p className="expenses-total">
          {t('expenses.totalLabel', { amount: formatETB(totalAmount) })}
        </p>
      ) : null}

      {status === 'idle' || status === 'loading' ? (
        <div className="expenses-state" aria-busy="true">
          <Spinner label={t('expenses.loading')} />
        </div>
      ) : status === 'forbidden' ? (
        <EmptyState
          title={t('expenses.forbidden.title')}
          description={t('expenses.forbidden.sub')}
        />
      ) : status === 'error' ? (
        <EmptyState title={t('expenses.error.generic')} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t('expenses.empty.title')}
          description={t('expenses.empty.sub')}
          action={
            canManageExpenses ? (
              <Button onClick={openCreate}>{t('expenses.actions.add')}</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="ui-card expenses-table-wrap">
          <Table>
            <THead>
              <TR>
                <TH>{t('expenses.col.date')}</TH>
                <TH>{t('expenses.col.title')}</TH>
                <TH>{t('expenses.col.category')}</TH>
                <TH>{t('expenses.col.branch')}</TH>
                <TH>{t('expenses.col.method')}</TH>
                <TH>{t('expenses.col.amount')}</TH>
                <TH>{t('expenses.col.status')}</TH>
                {canManageExpenses ? <TH>{t('expenses.col.actions')}</TH> : null}
              </TR>
            </THead>
            <TBody>
              {items.map((e) => (
                <TR key={e.id}>
                  <TD>{formatDate(e.expenseDate)}</TD>
                  <TD>
                    <strong>{e.title}</strong>
                    {e.description ? <span className="expenses-sub">{e.description}</span> : null}
                  </TD>
                  <TD>{t(`expenses.category.${e.category.toLowerCase()}` as TranslationKey)}</TD>
                  <TD>{branchName(e.branchId)}</TD>
                  <TD>
                    {e.paymentMethod
                      ? t(`expenses.method.${e.paymentMethod.toLowerCase()}` as TranslationKey)
                      : '—'}
                  </TD>
                  <TD>
                    <strong>{formatETB(e.amount)}</strong>
                  </TD>
                  <TD>
                    <Badge tone={e.status === 'ACTIVE' ? 'success' : 'danger'}>
                      {t(
                        `expenses.status.${e.status === 'ACTIVE' ? 'active' : 'voided'}` as TranslationKey,
                      )}
                    </Badge>
                  </TD>
                  {canManageExpenses ? (
                    <TD>
                      <div className="expenses-row-actions">
                        {e.status === 'ACTIVE' ? (
                          <>
                            <Button variant="ghost" onClick={() => openEdit(e)}>
                              {t('expenses.actions.edit')}
                            </Button>
                            <Button variant="ghost" onClick={() => setConfirmVoid(e)}>
                              {t('expenses.actions.void')}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TD>
                  ) : null}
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

      <Dialog
        open={formOpen}
        size="md"
        onClose={() => setFormOpen(false)}
        title={t(editing ? 'expenses.dialog.editTitle' : 'expenses.dialog.addTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button onClick={() => void submitForm()} loading={busy} disabled={busy}>
              {busy ? t('expenses.saving') : t('expenses.save')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void submitForm();
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <FormSection>
            <TextField
              label={t('expenses.form.title')}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              required
            />
            <FormGrid columns={2}>
              <SelectField
                label={t('expenses.form.category')}
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value as ExpenseCategory }))
                }
                options={EXPENSE_CATEGORIES.map((c) => ({
                  value: c,
                  label: t(`expenses.category.${c.toLowerCase()}` as TranslationKey),
                }))}
              />
              <TextField
                label={t('expenses.form.amount')}
                type="number"
                min="0.01"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                required
              />
            </FormGrid>
            <FormGrid columns={2}>
              <TextField
                label={t('expenses.form.date')}
                type="date"
                value={form.expenseDate}
                onChange={(e) => setForm((f) => ({ ...f, expenseDate: e.target.value }))}
                required
              />
              <SelectField
                label={t('expenses.form.method')}
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    paymentMethod: e.target.value as ExpensePaymentMethod | '',
                  }))
                }
                options={[
                  { value: '', label: t('expenses.method.none') },
                  ...EXPENSE_PAYMENT_METHODS.map((m) => ({
                    value: m,
                    label: t(`expenses.method.${m.toLowerCase()}` as TranslationKey),
                  })),
                ]}
              />
            </FormGrid>
            {branches.length > 0 || businessWide ? (
              <SelectField
                label={t('expenses.form.branch')}
                value={form.branchId}
                onChange={(e) => setForm((f) => ({ ...f, branchId: e.target.value }))}
                options={[
                  ...(businessWide
                    ? [{ value: '', label: t('expenses.branch.businessWide') }]
                    : []),
                  ...allowedBranchIds
                    .map((id) => branches.find((b) => b.branchId === id))
                    .filter((b): b is BusinessBranch => !!b)
                    .map((b) => ({ value: b.branchId, label: b.branchName })),
                ]}
              />
            ) : null}
            <TextAreaField
              label={t('expenses.form.description')}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </FormSection>
        </Form>
      </Dialog>

      <Dialog
        open={confirmVoid !== null}
        onClose={() => setConfirmVoid(null)}
        title={t('expenses.void.title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmVoid(null)} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button variant="danger" onClick={() => void confirmVoidExpense()} disabled={busy}>
              {t('expenses.actions.void')}
            </Button>
          </>
        }
      >
        <p>{t('expenses.void.body', { title: confirmVoid?.title ?? '' })}</p>
      </Dialog>
    </main>
  );
}

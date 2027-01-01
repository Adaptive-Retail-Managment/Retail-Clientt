import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  TH,
  THead,
  TR,
  TextField,
  useToast,
} from '../../../components/ui';
import { formatDateTime, formatETB } from '../../../lib/format';
import { useFinanceAccess } from '../../finance/hooks/use-finance';
import { DemoFinanceError } from '../../finance/api/demo-finance.service';
import type {
  SalaryPaymentMethod,
  SalaryPeriodType,
  SalaryRecord,
  SalaryRecordQuery,
  SalaryStatus,
} from '../../finance/api/finance.types';
import { useEmployees } from '../hooks/use-employees';
import '../employees.css';
import '../../finance/finance.css';

const PAGE_SIZE = 25;
const SALARY_METHODS: SalaryPaymentMethod[] = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY'];

const STATUS_TONE: Record<SalaryStatus, 'success' | 'info' | 'danger'> = {
  PAID: 'success',
  PARTIAL: 'info',
  UNPAID: 'danger',
};

function errorMessage(err: unknown, t: (k: TranslationKey) => string): string {
  if (err instanceof DemoFinanceError) {
    if (err.code === 'FORBIDDEN') return t('salary.error.forbidden');
    if (err.code === 'NOT_FOUND') return t('salary.error.notFound');
    if (err.code === 'VALIDATION') return t('salary.error.validation');
    if (err.code === 'CONFLICT') return t('salary.error.conflict');
  }
  return t('salary.error.generic');
}

/**
 * Salary tracking — monthly/daily obligations with full & partial payments.
 * Each employee+period is ONE obligation; payments reduce the balance and
 * never create a second salary expense.
 */
export function SalaryPage() {
  const { t } = useTranslation();
  const { push } = useToast();
  const navigate = useNavigate();
  const { service, businessId, canView, canManageSalary } = useFinanceAccess();
  const { items: employees, canManage } = useEmployees({ status: 'active' });

  const [statusFilter, setStatusFilter] = useState<SalaryStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<SalaryPeriodType | 'all'>('all');
  const [page, setPage] = useState(1);

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'forbidden'>(
    'idle',
  );
  const [items, setItems] = useState<SalaryRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  const query = useMemo<SalaryRecordQuery>(
    () => ({
      status: statusFilter,
      periodType: typeFilter,
      page,
      pageSize: PAGE_SIZE,
    }),
    [statusFilter, typeFilter, page],
  );

  useEffect(() => {
    if (!businessId || !canView || !canManage) {
      setStatus(!canManage ? 'forbidden' : canView ? 'idle' : 'forbidden');
      setItems([]);
      return;
    }
    let alive = true;
    setStatus('loading');
    service
      .listSalaryRecords(businessId, query)
      .then((res) => {
        if (!alive) return;
        setItems(res.items);
        setTotal(res.total);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [service, businessId, canView, canManage, query, reloadToken]);

  // -- Dialogs ---------------------------------------------------------------

  const [payTarget, setPayTarget] = useState<SalaryRecord | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paidAt: new Date().toISOString().slice(0, 10),
    method: 'CASH' as SalaryPaymentMethod,
    reference: '',
    notes: '',
  });
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordForm, setRecordForm] = useState({
    employeeId: '',
    periodType: 'MONTHLY' as SalaryPeriodType,
    periodKey: new Date().toISOString().slice(0, 7),
    amountDue: '',
  });
  const [termsOpen, setTermsOpen] = useState(false);
  const [termsForm, setTermsForm] = useState({
    employeeId: '',
    salaryType: '' as '' | SalaryPeriodType,
    salaryAmount: '',
  });
  const [viewTarget, setViewTarget] = useState<SalaryRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const openPay = (r: SalaryRecord) => {
    setPayTarget(r);
    setPayForm({
      amount: String(r.remaining),
      paidAt: new Date().toISOString().slice(0, 10),
      method: 'CASH',
      reference: '',
      notes: '',
    });
    setFormError(null);
  };

  const submitPayment = async () => {
    if (!businessId || !payTarget) return;
    const amount = Number(payForm.amount);
    if (!(amount > 0)) {
      setFormError(t('salary.error.validation'));
      return;
    }
    setBusy(true);
    try {
      await service.recordSalaryPayment(businessId, payTarget.id, {
        amount,
        paidAt: payForm.paidAt || undefined,
        method: payForm.method,
        reference: payForm.reference.trim() || undefined,
        notes: payForm.notes.trim() || undefined,
      });
      push(t('salary.toast.paid'), 'success');
      setPayTarget(null);
      refresh();
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const submitRecord = async () => {
    if (!businessId) return;
    setBusy(true);
    try {
      await service.upsertSalaryRecord(businessId, recordForm.employeeId, {
        periodType: recordForm.periodType,
        periodKey: recordForm.periodKey,
        amountDue: recordForm.amountDue ? Number(recordForm.amountDue) : undefined,
      });
      push(t('salary.toast.recorded'), 'success');
      setRecordOpen(false);
      refresh();
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const submitTerms = async () => {
    if (!businessId || !termsForm.employeeId) return;
    setBusy(true);
    try {
      await service.setSalaryTerms(businessId, termsForm.employeeId, {
        salaryType: termsForm.salaryType || null,
        salaryAmount: termsForm.salaryAmount ? Number(termsForm.salaryAmount) : null,
      });
      push(t('salary.toast.termsSaved'), 'success');
      setTermsOpen(false);
      refresh();
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const employeeOptions = useMemo(
    () =>
      employees
        .filter((e) => e.status !== 'deactivated')
        .map((e) => ({ value: e.id, label: `${e.fullName} (${e.employeeCode})` })),
    [employees],
  );

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const outstanding = items.reduce((a, r) => a + r.remaining, 0);

  return (
    <main className="salary-page">
      <header className="page-header">
        <div>
          <h1>{t('salary.title')}</h1>
          <p className="page-header__sub">{t('salary.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Button variant="secondary" onClick={() => navigate('/app/employees')}>
            {t('salary.backToEmployees')}
          </Button>
          {canManageSalary ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setFormError(null);
                  setTermsOpen(true);
                }}
              >
                {t('salary.actions.terms')}
              </Button>
              <Button
                onClick={() => {
                  setFormError(null);
                  setRecordOpen(true);
                }}
              >
                {t('salary.actions.addRecord')}
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <div className="salary-filters" role="search">
        <SelectField
          label={t('salary.filters.status')}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as SalaryStatus | 'all');
            setPage(1);
          }}
          options={[
            { value: 'all', label: t('salary.status.all') },
            { value: 'UNPAID', label: t('salary.status.unpaid') },
            { value: 'PARTIAL', label: t('salary.status.partial') },
            { value: 'PAID', label: t('salary.status.paid') },
          ]}
        />
        <SelectField
          label={t('salary.filters.type')}
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as SalaryPeriodType | 'all');
            setPage(1);
          }}
          options={[
            { value: 'all', label: t('salary.type.all') },
            { value: 'MONTHLY', label: t('salary.type.monthly') },
            { value: 'DAILY', label: t('salary.type.daily') },
          ]}
        />
        <Button variant="ghost" onClick={refresh}>
          {t('reports.filters.refresh')}
        </Button>
        {status === 'ready' ? (
          <span className="salary-total">
            {t('salary.outstanding', { amount: formatETB(outstanding) })}
          </span>
        ) : null}
      </div>

      {status === 'idle' || status === 'loading' ? (
        <div className="salary-state" aria-busy="true">
          <Spinner label={t('salary.loading')} />
        </div>
      ) : status === 'forbidden' ? (
        <EmptyState title={t('salary.forbidden.title')} description={t('salary.forbidden.sub')} />
      ) : status === 'error' ? (
        <EmptyState title={t('salary.error.generic')} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t('salary.empty.title')}
          description={t('salary.empty.sub')}
          action={
            canManageSalary ? (
              <Button
                onClick={() => {
                  setFormError(null);
                  setRecordOpen(true);
                }}
              >
                {t('salary.actions.addRecord')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="ui-card salary-table-wrap">
          <Table>
            <THead>
              <TR>
                <TH>{t('salary.col.employee')}</TH>
                <TH>{t('salary.col.period')}</TH>
                <TH>{t('salary.col.due')}</TH>
                <TH>{t('salary.col.paid')}</TH>
                <TH>{t('salary.col.remaining')}</TH>
                <TH>{t('salary.col.status')}</TH>
                <TH>{t('salary.col.payments')}</TH>
                {canManageSalary ? <TH>{t('salary.col.actions')}</TH> : null}
              </TR>
            </THead>
            <TBody>
              {items.map((r) => (
                <TR key={r.id}>
                  <TD>
                    <strong>{r.employeeName}</strong>
                    {r.employeeCode ? <span className="salary-sub">{r.employeeCode}</span> : null}
                  </TD>
                  <TD>
                    {r.periodType === 'MONTHLY'
                      ? t('salary.period.monthly', { key: r.periodKey })
                      : t('salary.period.daily', { key: r.periodKey })}
                  </TD>
                  <TD>{formatETB(r.amountDue)}</TD>
                  <TD>{formatETB(r.amountPaid)}</TD>
                  <TD>
                    <strong>{formatETB(r.remaining)}</strong>
                  </TD>
                  <TD>
                    <Badge tone={STATUS_TONE[r.status]}>
                      {t(`salary.status.${r.status.toLowerCase()}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>
                    <Button variant="ghost" onClick={() => setViewTarget(r)}>
                      {t('salary.actions.history', { count: r.payments.length })}
                    </Button>
                  </TD>
                  {canManageSalary ? (
                    <TD>
                      {r.status !== 'PAID' ? (
                        <Button variant="ghost" onClick={() => openPay(r)}>
                          {t('salary.actions.pay')}
                        </Button>
                      ) : null}
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}

      {totalPages > 1 ? (
        <div className="salary-pager">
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

      {/* Record payment */}
      <Dialog
        open={payTarget !== null}
        size="lg"
        onClose={() => setPayTarget(null)}
        title={t('salary.pay.title', { name: payTarget?.employeeName ?? '' })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayTarget(null)} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button onClick={() => void submitPayment()} loading={busy} disabled={busy}>
              {busy ? t('salary.saving') : t('salary.pay.submit')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void submitPayment();
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <FormSection>
            {payTarget ? (
              <p className="field__hint">
                {t('salary.pay.summary', {
                  due: formatETB(payTarget.amountDue),
                  paid: formatETB(payTarget.amountPaid),
                  remaining: formatETB(payTarget.remaining),
                })}
              </p>
            ) : null}
            <FormGrid columns={2}>
              <TextField
                label={t('salary.pay.amount')}
                type="number"
                min="0.01"
                step="0.01"
                value={payForm.amount}
                onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                required
              />
              <TextField
                label={t('salary.pay.date')}
                type="date"
                value={payForm.paidAt}
                onChange={(e) => setPayForm((f) => ({ ...f, paidAt: e.target.value }))}
                required
              />
            </FormGrid>
            <SelectField
              label={t('salary.pay.method')}
              value={payForm.method}
              onChange={(e) =>
                setPayForm((f) => ({ ...f, method: e.target.value as SalaryPaymentMethod }))
              }
              options={SALARY_METHODS.map((m) => ({
                value: m,
                label: t(`expenses.method.${m.toLowerCase()}` as TranslationKey),
              }))}
            />
            <TextField
              label={t('salary.pay.reference')}
              value={payForm.reference}
              onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))}
            />
            <TextAreaField
              label={t('salary.pay.notes')}
              value={payForm.notes}
              onChange={(e) => setPayForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </FormSection>
        </Form>
      </Dialog>

      {/* New period record */}
      <Dialog
        open={recordOpen}
        size="lg"
        onClose={() => setRecordOpen(false)}
        title={t('salary.record.title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRecordOpen(false)} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void submitRecord()}
              loading={busy}
              disabled={busy || !recordForm.employeeId || !recordForm.periodKey}
            >
              {busy ? t('salary.saving') : t('salary.record.submit')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && recordForm.employeeId) void submitRecord();
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <FormSection>
            <SelectField
              label={t('salary.record.employee')}
              value={recordForm.employeeId}
              onChange={(e) => setRecordForm((f) => ({ ...f, employeeId: e.target.value }))}
              options={[
                { value: '', label: t('salary.record.selectEmployee') },
                ...employeeOptions,
              ]}
              required
            />
            <FormGrid columns={2}>
              <SelectField
                label={t('salary.record.periodType')}
                value={recordForm.periodType}
                onChange={(e) =>
                  setRecordForm((f) => ({
                    ...f,
                    periodType: e.target.value as SalaryPeriodType,
                    periodKey:
                      e.target.value === 'MONTHLY'
                        ? new Date().toISOString().slice(0, 7)
                        : new Date().toISOString().slice(0, 10),
                  }))
                }
                options={[
                  { value: 'MONTHLY', label: t('salary.type.monthly') },
                  { value: 'DAILY', label: t('salary.type.daily') },
                ]}
              />
              <TextField
                label={
                  recordForm.periodType === 'MONTHLY'
                    ? t('salary.record.month')
                    : t('salary.record.day')
                }
                type={recordForm.periodType === 'MONTHLY' ? 'month' : 'date'}
                value={recordForm.periodKey}
                onChange={(e) => setRecordForm((f) => ({ ...f, periodKey: e.target.value }))}
                required
              />
            </FormGrid>
            <TextField
              label={t('salary.record.amountDue')}
              type="number"
              min="0.01"
              step="0.01"
              value={recordForm.amountDue}
              onChange={(e) => setRecordForm((f) => ({ ...f, amountDue: e.target.value }))}
              hint={t('salary.record.amountHint')}
            />
          </FormSection>
        </Form>
      </Dialog>

      {/* Salary terms */}
      <Dialog
        open={termsOpen}
        size="lg"
        onClose={() => setTermsOpen(false)}
        title={t('salary.terms.title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setTermsOpen(false)} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void submitTerms()}
              loading={busy}
              disabled={busy || !termsForm.employeeId}
            >
              {busy ? t('salary.saving') : t('salary.terms.save')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && termsForm.employeeId) void submitTerms();
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <FormSection>
            <SelectField
              label={t('salary.terms.employee')}
              value={termsForm.employeeId}
              onChange={(e) => setTermsForm((f) => ({ ...f, employeeId: e.target.value }))}
              options={[
                { value: '', label: t('salary.record.selectEmployee') },
                ...employeeOptions,
              ]}
              required
            />
            <FormGrid columns={2}>
              <SelectField
                label={t('salary.terms.type')}
                value={termsForm.salaryType}
                onChange={(e) =>
                  setTermsForm((f) => ({
                    ...f,
                    salaryType: e.target.value as '' | SalaryPeriodType,
                  }))
                }
                options={[
                  { value: '', label: t('salary.terms.none') },
                  { value: 'MONTHLY', label: t('salary.type.monthly') },
                  { value: 'DAILY', label: t('salary.type.daily') },
                ]}
              />
              <TextField
                label={t('salary.terms.amount')}
                type="number"
                min="0"
                step="0.01"
                value={termsForm.salaryAmount}
                onChange={(e) => setTermsForm((f) => ({ ...f, salaryAmount: e.target.value }))}
              />
            </FormGrid>
          </FormSection>
        </Form>
      </Dialog>

      {/* Payment history */}
      <Dialog
        open={viewTarget !== null}
        size="workspace"
        onClose={() => setViewTarget(null)}
        title={t('salary.history.title', { name: viewTarget?.employeeName ?? '' })}
        footer={
          <Button variant="secondary" onClick={() => setViewTarget(null)}>
            {t('ui.dialog.close')}
          </Button>
        }
      >
        {viewTarget && viewTarget.payments.length === 0 ? (
          <p className="field__hint">{t('salary.history.empty')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('salary.history.date')}</TH>
                <TH>{t('salary.history.amount')}</TH>
                <TH>{t('salary.history.method')}</TH>
                <TH>{t('salary.history.reference')}</TH>
              </TR>
            </THead>
            <TBody>
              {(viewTarget?.payments ?? []).map((p) => (
                <TR key={p.id}>
                  <TD>{formatDateTime(p.paidAt)}</TD>
                  <TD>{formatETB(p.amount)}</TD>
                  <TD>
                    {p.method
                      ? t(`expenses.method.${p.method.toLowerCase()}` as TranslationKey)
                      : '—'}
                  </TD>
                  <TD>{p.reference ?? '—'}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Dialog>
    </main>
  );
}

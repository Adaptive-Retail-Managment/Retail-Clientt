import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  CheckboxField,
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
  TextField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessBranch } from '../../dashboard/api/business-context.service';
import { useEmployees } from '../hooks/use-employees';
import type {
  EmployeeAccountRole,
  EmployeeInput,
  EmployeeListFilter,
  EmployeeRecord,
  EmployeeStatus,
  EmployeeUpdate,
} from '../api/employees.types';
import { DemoEmployeesError } from '../api/demo-employees.service';
import { ContextualHelp } from '../../help/components/ContextualHelp';
import { validateEmail, validatePhone, validateRequiredString } from '../../../lib/validation';
import '../employees.css';

const ROLE_OPTIONS: (EmployeeAccountRole | 'seller')[] = ['manager', 'cashier', 'seller'];
const STATUS_OPTIONS: (EmployeeStatus | 'all')[] = ['all', 'active', 'invited', 'deactivated'];

const STATUS_TONE: Record<EmployeeStatus, 'success' | 'info' | 'danger'> = {
  active: 'success',
  invited: 'info',
  deactivated: 'danger',
};

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  role: EmployeeAccountRole | 'seller';
  hiredAt: string;
  branchIds: string[];
}

const EMPTY_FORM: FormState = {
  fullName: '',
  email: '',
  phone: '',
  role: 'cashier',
  hiredAt: '',
  branchIds: [],
};

function toInput(f: FormState): EmployeeInput & { email?: string } {
  return {
    fullName: f.fullName,
    email: f.email.trim() || undefined,
    phone: f.phone.trim() || undefined,
    role: f.role === 'seller' ? undefined : f.role,
    branchIds: f.branchIds,
    hiredAt: f.hiredAt || undefined,
  };
}

function errorMessage(err: unknown, t: (k: TranslationKey) => string): string {
  if (err instanceof DemoEmployeesError) {
    if (err.code === 'FORBIDDEN') return t('employees.error.forbidden');
    if (err.code === 'CONFLICT') return t('employees.error.conflict');
    if (err.code === 'VALIDATION') return t('employees.error.validation');
    return t('employees.error.notFound');
  }
  return t('employees.error.generic');
}

/**
 * Employees module — staff directory with search/filters, add/edit,
 * branch assignment, role management and invite/deactivate flows.
 * Requires `employees.manage` (owner / business admin).
 */
export function EmployeesPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const navigate = useNavigate();
  const businessId = workspace.activeBusinessId;
  const { push } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus | 'all'>('all');
  const [roleFilter, setRoleFilter] = useState<EmployeeAccountRole | 'seller' | 'all'>('all');

  const appliedFilter = useMemo<EmployeeListFilter>(
    () => ({
      search: search || undefined,
      status: statusFilter,
      role: roleFilter,
    }),
    [search, statusFilter, roleFilter],
  );
  const { status, items, canManage, refresh, create, invite, update, setStatus } =
    useEmployees(appliedFilter);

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

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRecord | null>(null);
  const [inviting, setInviting] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState<EmployeeRecord | null>(null);

  const openCreate = useCallback(() => {
    setEditing(null);
    setInviting(false);
    setForm({ ...EMPTY_FORM, branchIds: branches.map((b) => b.branchId) });
    setFormError(null);
    setFormOpen(true);
  }, [branches]);

  const openEdit = useCallback((e: EmployeeRecord) => {
    setEditing(e);
    setInviting(false);
    setForm({
      fullName: e.fullName,
      email: e.email ?? '',
      phone: e.phone ?? '',
      role: e.role ?? 'seller',
      hiredAt: e.hiredAt ?? '',
      branchIds: [...e.branchIds],
    });
    setFormError(null);
    setFormOpen(true);
  }, []);

  const openInvite = useCallback(() => {
    setEditing(null);
    setInviting(true);
    setForm({ ...EMPTY_FORM, branchIds: branches.map((b) => b.branchId) });
    setFormError(null);
    setFormOpen(true);
  }, [branches]);

  const toggleBranch = (id: string) => {
    setForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(id)
        ? f.branchIds.filter((b) => b !== id)
        : [...f.branchIds, id],
    }));
  };

  const submitForm = async () => {
    // Validate form fields
    const errors: Record<string, string> = {};
    
    // Validate full name
    const nameError = validateRequiredString(form.fullName, 2, 100);
    if (nameError) errors.fullName = t(nameError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    
    // Validate email if inviting or if provided
    if (inviting || form.email.trim()) {
      const emailError = validateEmail(form.email);
      if (emailError) errors.email = t(emailError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    }
    
    // Validate phone if provided
    if (form.phone.trim()) {
      const phoneError = validatePhone(form.phone);
      if (phoneError) errors.phone = t(phoneError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    }
    
    // Validate branch selection
    if (form.branchIds.length === 0) {
      errors.branchIds = t('validation.error.atLeastOne');
    }
    
    if (Object.keys(errors).length > 0) {
      setFormError(Object.values(errors).join(', '));
      return;
    }
    
    setFormError(null);
    setBusy(true);
    try {
      const input = toInput(form);
      if (inviting) {
        await invite({ ...input, email: input.email! });
        push(t('employees.toast.invited'), 'success');
      } else if (editing) {
        const patch: EmployeeUpdate = {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          role: input.role ?? null,
          branchIds: input.branchIds,
          hiredAt: input.hiredAt,
        };
        await update(editing.id, patch);
        push(t('employees.toast.updated'), 'success');
      } else {
        await create(input);
        push(t('employees.toast.created'), 'success');
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!confirmOff) return;
    setBusy(true);
    try {
      await setStatus(confirmOff.id, 'deactivated');
      push(t('employees.toast.deactivated'), 'success');
      setConfirmOff(null);
    } catch (err) {
      push(errorMessage(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reactivate = async (e: EmployeeRecord) => {
    try {
      await setStatus(e.id, 'active');
      push(t('employees.toast.activated'), 'success');
    } catch (err) {
      push(errorMessage(err, t), 'error');
    }
  };

  const branchName = (id: string) => branches.find((b) => b.branchId === id)?.branchName ?? id;

  return (
    <main className="employees-page">
      <header className="page-header" data-tour="employees-header">
        <div>
          <h1>{t('employees.title')}</h1>
          <p className="page-header__sub">{t('employees.subtitle')}</p>
        </div>
        {canManage ? (
          <div className="page-header__actions" data-tour="employees-actions">
            <Button variant="secondary" onClick={() => navigate('/app/employees/salary')}>
              {t('employees.actions.salary')}
            </Button>
            <Button variant="secondary" onClick={openInvite}>
              {t('employees.actions.invite')}
            </Button>
            <Button onClick={openCreate}>{t('employees.actions.add')}</Button>
          </div>
        ) : null}
      </header>

      {canManage ? (
        <div className="employees-filters" role="search">
          <TextField
            label={t('employees.filters.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('employees.filters.searchPlaceholder')}
          />
          <label className="field">
            <span className="field__label">{t('employees.filters.status')}</span>
            <select
              className="field__input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as EmployeeStatus | 'all')}
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {t(`employees.status.${s}` as TranslationKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('employees.filters.role')}</span>
            <select
              className="field__input"
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as EmployeeAccountRole | 'seller' | 'all')
              }
            >
              <option value="all">{t('employees.role.all')}</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`employees.role.${r}` as TranslationKey)}
                </option>
              ))}
            </select>
          </label>
          <Button variant="ghost" onClick={refresh}>
            {t('reports.filters.refresh')}
          </Button>
        </div>
      ) : null}

      {status === 'idle' || status === 'loading' ? (
        <div className="employees-state" aria-busy="true">
          <Spinner label={t('employees.loading')} />
        </div>
      ) : status === 'forbidden' ? (
        <EmptyState
          title={t('employees.forbidden.title')}
          description={t('employees.forbidden.sub')}
        />
      ) : status === 'error' ? (
        <EmptyState title={t('employees.error.generic')} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t('employees.empty.title')}
          description={t('employees.empty.sub')}
          action={
            canManage ? (
              <Button onClick={openCreate}>{t('employees.actions.add')}</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="ui-card employees-table-wrap">
          <Table>
            <THead>
              <TR>
                <TH>{t('employees.col.code')}</TH>
                <TH>{t('employees.col.name')}</TH>
                <TH>{t('employees.col.role')}</TH>
                <TH>{t('employees.col.status')}</TH>
                <TH>{t('employees.col.branches')}</TH>
                <TH>{t('employees.col.contact')}</TH>
                {canManage ? <TH>{t('employees.col.actions')}</TH> : null}
              </TR>
            </THead>
            <TBody>
              {items.map((e) => (
                <TR key={e.id}>
                  <TD>
                    <code>{e.employeeCode}</code>
                  </TD>
                  <TD>
                    <strong>{e.fullName}</strong>
                    {e.hiredAt ? (
                      <span className="employees-sub">
                        {t('employees.hiredSince', { date: e.hiredAt })}
                      </span>
                    ) : null}
                  </TD>
                  <TD>{t(`employees.role.${e.role ?? 'seller'}` as TranslationKey)}</TD>
                  <TD>
                    <Badge tone={STATUS_TONE[e.status]}>
                      {t(`employees.status.${e.status}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>
                    {e.branchIds.length === 0
                      ? t('employees.branches.all')
                      : e.branchIds.map(branchName).join(', ')}
                  </TD>
                  <TD>
                    <span className="employees-sub">{e.email ?? e.phone ?? '—'}</span>
                  </TD>
                  {canManage ? (
                    <TD>
                      <div className="employees-row-actions">
                        <Button variant="ghost" onClick={() => openEdit(e)}>
                          {t('employees.actions.edit')}
                        </Button>
                        {e.status === 'deactivated' ? (
                          <Button variant="ghost" onClick={() => void reactivate(e)}>
                            {t('employees.actions.activate')}
                          </Button>
                        ) : e.status !== 'invited' ? (
                          <Button variant="ghost" onClick={() => setConfirmOff(e)}>
                            {t('employees.actions.deactivate')}
                          </Button>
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

      <Dialog
        open={formOpen}
        size="md"
        onClose={() => setFormOpen(false)}
        title={t(
          inviting
            ? 'employees.dialog.inviteTitle'
            : editing
              ? 'employees.dialog.editTitle'
              : 'employees.dialog.addTitle',
        )}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void submitForm()}
              loading={busy}
              disabled={busy || !form.fullName.trim() || (inviting && !form.email.trim())}
            >
              {busy ? t('employees.saving') : t('employees.save')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && form.fullName.trim() && (!inviting || form.email.trim())) {
              void submitForm();
            }
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}

          <FormSection>
            <TextField
              label={t('employees.form.fullName')}
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              autoComplete="name"
              required
            />
            <FormGrid columns={2}>
              <TextField
                label={t('employees.form.email')}
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                hint={inviting ? t('employees.form.emailHint') : undefined}
                autoComplete="email"
                required={inviting}
              />
              <TextField
                label={t('employees.form.phone')}
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                autoComplete="tel"
              />
            </FormGrid>
          </FormSection>

          <FormSection>
            <FormGrid columns={2}>
              <SelectField
                label={t('employees.form.role')}
                labelAdornment={<ContextualHelp termId="employeeRole" />}
                value={form.role}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    role: e.target.value as EmployeeAccountRole | 'seller',
                  }))
                }
                hint={t('employees.form.roleHint')}
                options={ROLE_OPTIONS.map((r) => ({
                  value: r,
                  label: t(`employees.role.${r}` as TranslationKey),
                }))}
              />
              <TextField
                label={t('employees.form.hiredAt')}
                type="date"
                value={form.hiredAt}
                onChange={(e) => setForm((f) => ({ ...f, hiredAt: e.target.value }))}
              />
            </FormGrid>
          </FormSection>

          <FormSection title={t('employees.form.branches')}>
            {branches.length === 0 ? (
              <p className="field__hint">{t('employees.form.noBranches')}</p>
            ) : (
              <FormGrid columns={2}>
                {branches.map((b) => (
                  <CheckboxField
                    key={b.branchId}
                    label={b.branchName}
                    checked={form.branchIds.includes(b.branchId)}
                    onChange={() => toggleBranch(b.branchId)}
                  />
                ))}
              </FormGrid>
            )}
          </FormSection>
        </Form>
      </Dialog>

      <Dialog
        open={confirmOff !== null}
        onClose={() => setConfirmOff(null)}
        title={t('employees.deactivate.title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOff(null)}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button variant="danger" onClick={() => void confirmDeactivate()} disabled={busy}>
              {t('employees.actions.deactivate')}
            </Button>
          </>
        }
      >
        <p>{t('employees.deactivate.body', { name: confirmOff?.fullName ?? '' })}</p>
      </Dialog>
    </main>
  );
}

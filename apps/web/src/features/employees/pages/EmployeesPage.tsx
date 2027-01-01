import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Card,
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
import { useSession } from '../../../app/contexts/session';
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
import { apiPlanAllows } from '../../subscription/api/plan-entitlements';
import { validateEmail, validatePhone, validateRequiredString } from '../../../lib/validation';
import '../employees.css';

const ROLE_OPTIONS: EmployeeAccountRole[] = ['manager', 'cashier'];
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
  role: EmployeeAccountRole;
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

interface PhysicalWorkerFormState {
  fullName: string;
  phone: string;
  branchIds: string[];
}

const EMPTY_PHYSICAL_FORM: PhysicalWorkerFormState = {
  fullName: '',
  phone: '',
  branchIds: [],
};

function toInput(f: FormState): EmployeeInput & { email: string } {
  return {
    fullName: f.fullName,
    email: f.email.trim(),
    phone: f.phone.trim() || undefined,
    role: f.role,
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
  const { session } = useSession();
  const navigate = useNavigate();
  const businessId = workspace.activeBusinessId;
  const { push } = useToast();

  // Subscription enforcement for Starter plan
  const membership = session.memberships.find((m) => m.businessId === businessId);
  const hasEmployeeFeature = apiPlanAllows(membership?.plan || undefined, [
    'subscription.feature.employees',
  ]);
  const isStarterPlan = membership?.plan?.code === 'STARTER';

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
  const {
    status,
    items,
    canManage,
    refresh,
    create,
    invite,
    update,
    setStatus,
    resendInvitation,
    revokeInvitation,
  } = useEmployees(appliedFilter);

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

  // Add Employee choice dialog
  const [choiceDialogOpen, setChoiceDialogOpen] = useState(false);

  // Invitation form (digital employee)
  const [inviteFormOpen, setInviteFormOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState<FormState>(EMPTY_FORM);
  const [inviteFormError, setInviteFormError] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

  // Physical worker form
  const [physicalFormOpen, setPhysicalFormOpen] = useState(false);
  const [physicalForm, setPhysicalForm] = useState<PhysicalWorkerFormState>(EMPTY_PHYSICAL_FORM);
  const [physicalFormError, setPhysicalFormError] = useState<string | null>(null);
  const [physicalBusy, setPhysicalBusy] = useState(false);

  // Edit dialog (existing employee)
  const [editFormOpen, setEditFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRecord | null>(null);
  const [editForm, setEditForm] = useState<FormState>(EMPTY_FORM);
  const [editFormError, setEditFormError] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);

  // Deactivate confirmation
  const [confirmOff, setConfirmOff] = useState<EmployeeRecord | null>(null);

  const openChoiceDialog = useCallback(() => {
    setChoiceDialogOpen(true);
  }, []);

  const openInviteForm = useCallback(() => {
    setChoiceDialogOpen(false);
    setInviteForm({ ...EMPTY_FORM, branchIds: branches.map((b) => b.branchId) });
    setInviteFormError(null);
    setInviteFormOpen(true);
  }, [branches]);

  const openPhysicalForm = useCallback(() => {
    setChoiceDialogOpen(false);
    setPhysicalForm({ ...EMPTY_PHYSICAL_FORM, branchIds: branches.map((b) => b.branchId) });
    setPhysicalFormError(null);
    setPhysicalFormOpen(true);
  }, [branches]);

  const openEdit = useCallback((e: EmployeeRecord) => {
    setEditing(e);
    setEditForm({
      fullName: e.fullName,
      email: e.email ?? '',
      phone: e.phone ?? '',
      role: e.role ?? 'cashier',
      hiredAt: e.hiredAt ?? '',
      branchIds: [...e.branchIds],
    });
    setEditFormError(null);
    setEditFormOpen(true);
  }, []);

  const toggleInviteBranch = (id: string) => {
    setInviteForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(id)
        ? f.branchIds.filter((b) => b !== id)
        : [...f.branchIds, id],
    }));
  };

  const togglePhysicalBranch = (id: string) => {
    setPhysicalForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(id)
        ? f.branchIds.filter((b) => b !== id)
        : [...f.branchIds, id],
    }));
  };

  const toggleEditBranch = (id: string) => {
    setEditForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(id)
        ? f.branchIds.filter((b) => b !== id)
        : [...f.branchIds, id],
    }));
  };

  const submitInvite = async () => {
    const errors: Record<string, string> = {};
    const nameError = validateRequiredString(inviteForm.fullName, 2, 100);
    if (nameError) errors.fullName = t(nameError as TranslationKey);
    const emailError = validateEmail(inviteForm.email);
    if (emailError) errors.email = t(emailError as TranslationKey);
    if (inviteForm.phone.trim()) {
      const phoneError = validatePhone(inviteForm.phone);
      if (phoneError) errors.phone = t(phoneError as TranslationKey);
    }
    if (inviteForm.branchIds.length === 0) {
      errors.branchIds = t('validation.error.atLeastOne');
    }
    if (Object.keys(errors).length > 0) {
      setInviteFormError(Object.values(errors).join(', '));
      return;
    }

    setInviteFormError(null);
    setInviteBusy(true);
    try {
      if (!inviteForm.branchIds || inviteForm.branchIds.length === 0) {
        setInviteFormError('Please select at least one branch');
        setInviteBusy(false);
        return;
      }
      const input = toInput(inviteForm);
      await invite(input);
      push(t('employees.toast.invited'), 'success');
      setInviteFormOpen(false);
      refresh();
    } catch (err) {
      setInviteFormError(errorMessage(err, t));
    } finally {
      setInviteBusy(false);
    }
  };

  const submitPhysical = async () => {
    const errors: Record<string, string> = {};
    const nameError = validateRequiredString(physicalForm.fullName, 2, 100);
    if (nameError) errors.fullName = t(nameError as TranslationKey);
    if (physicalForm.phone.trim()) {
      const phoneError = validatePhone(physicalForm.phone);
      if (phoneError) errors.phone = t(phoneError as TranslationKey);
    }
    if (physicalForm.branchIds.length === 0) {
      errors.branchIds = t('validation.error.atLeastOne');
    }
    if (Object.keys(errors).length > 0) {
      setPhysicalFormError(Object.values(errors).join(', '));
      return;
    }

    setPhysicalFormError(null);
    setPhysicalBusy(true);
    try {
      const input: EmployeeInput = {
        fullName: physicalForm.fullName,
        email: undefined,
        phone: physicalForm.phone || undefined,
        role: undefined, // No role = physical worker (seller)
        branchIds: physicalForm.branchIds,
        hiredAt: undefined,
      };
      await create(input);
      push(t('employees.toast.created'), 'success');
      setPhysicalFormOpen(false);
      refresh();
    } catch (err) {
      setPhysicalFormError(errorMessage(err, t));
    } finally {
      setPhysicalBusy(false);
    }
  };

  const submitEdit = async () => {
    const errors: Record<string, string> = {};
    const nameError = validateRequiredString(editForm.fullName, 2, 100);
    if (nameError) errors.fullName = t(nameError as TranslationKey);
    if (editForm.email.trim()) {
      const emailError = validateEmail(editForm.email);
      if (emailError) errors.email = t(emailError as TranslationKey);
    }
    if (editForm.phone.trim()) {
      const phoneError = validatePhone(editForm.phone);
      if (phoneError) errors.phone = t(phoneError as TranslationKey);
    }
    if (editForm.branchIds.length === 0) {
      errors.branchIds = t('validation.error.atLeastOne');
    }
    if (Object.keys(errors).length > 0) {
      setEditFormError(Object.values(errors).join(', '));
      return;
    }

    setEditFormError(null);
    setEditBusy(true);
    try {
      const patch: EmployeeUpdate = {
        fullName: editForm.fullName,
        email: editForm.email || undefined,
        phone: editForm.phone || undefined,
        role: editForm.role,
        branchIds: editForm.branchIds,
        hiredAt: editForm.hiredAt || undefined,
      };
      await update(editing!.id, patch);
      push(t('employees.toast.updated'), 'success');
      setEditFormOpen(false);
      refresh();
    } catch (err) {
      setEditFormError(errorMessage(err, t));
    } finally {
      setEditBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!confirmOff) return;
    setEditBusy(true);
    try {
      await setStatus(confirmOff.id, 'deactivated');
      push(t('employees.toast.deactivated'), 'success');
      setConfirmOff(null);
      refresh();
    } catch (err) {
      push(errorMessage(err, t), 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const reactivate = async (e: EmployeeRecord) => {
    try {
      await setStatus(e.id, 'active');
      push(t('employees.toast.activated'), 'success');
      refresh();
    } catch (err) {
      push(errorMessage(err, t), 'error');
    }
  };

  const handleResend = async (e: EmployeeRecord) => {
    try {
      await resendInvitation(e.id);
      push(t('employees.toast.resent'), 'success');
      refresh();
    } catch (err) {
      push(errorMessage(err, t), 'error');
    }
  };

  const handleRevoke = async (e: EmployeeRecord) => {
    try {
      await revokeInvitation(e.id);
      push(t('employees.toast.revoked'), 'success');
      refresh();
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
            <Button onClick={openChoiceDialog}>{t('employees.actions.add')}</Button>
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
              <option value="seller">{t('employees.role.seller')}</option>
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

      {!hasEmployeeFeature ? (
        <div style={{ maxWidth: '600px', margin: '100px auto', padding: '20px' }}>
          <Card>
            <h1 style={{ marginBottom: '16px' }}>{t('employees.title')}</h1>
            <div style={{ marginBottom: '24px' }}>
              <Alert tone="danger">{t('employees.forbidden.sub')}</Alert>
            </div>
            <p style={{ marginBottom: '24px', color: '#666' }}>
              {isStarterPlan
                ? t('employees.forbidden.starterUpgrade')
                : t('employees.forbidden.planRequired')}
            </p>
            <Button onClick={() => navigate('/app/subscription')}>
              {t('employees.forbidden.upgrade')}
            </Button>
          </Card>
        </div>
      ) : status === 'idle' || status === 'loading' ? (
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
              <Button onClick={openChoiceDialog}>{t('employees.actions.add')}</Button>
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
                        {e.status === 'invited' ? (
                          <>
                            <Button variant="ghost" onClick={() => void handleResend(e)}>
                              {t('employees.actions.resend')}
                            </Button>
                            <Button variant="ghost" onClick={() => void handleRevoke(e)}>
                              {t('employees.actions.revoke')}
                            </Button>
                          </>
                        ) : e.status === 'deactivated' ? (
                          <Button variant="ghost" onClick={() => void reactivate(e)}>
                            {t('employees.actions.activate')}
                          </Button>
                        ) : e.status === 'active' ? (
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

      {/* Add Employee Choice Dialog */}
      <Dialog
        open={choiceDialogOpen}
        size="md"
        onClose={() => setChoiceDialogOpen(false)}
        title={t('employees.actions.add')}
        footer={
          <Button variant="secondary" onClick={() => setChoiceDialogOpen(false)}>
            {t('ui.dialog.cancel')}
          </Button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <p style={{ marginBottom: '8px' }}>{t('employees.addChoice.description')}</p>
          <Button
            variant="primary"
            onClick={openInviteForm}
            style={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left' }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>{t('employees.addChoice.invite.title')}</div>
              <div style={{ fontSize: '14px', opacity: 0.8 }}>
                {t('employees.addChoice.invite.description')}
              </div>
            </div>
          </Button>
          <Button
            variant="secondary"
            onClick={openPhysicalForm}
            style={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left' }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>{t('employees.addChoice.physical.title')}</div>
              <div style={{ fontSize: '14px', opacity: 0.8 }}>
                {t('employees.addChoice.physical.description')}
              </div>
            </div>
          </Button>
        </div>
      </Dialog>

      {/* Invitation Form Dialog */}
      <Dialog
        open={inviteFormOpen}
        size="lg"
        onClose={() => setInviteFormOpen(false)}
        title={t('employees.dialog.inviteTitle')}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setInviteFormOpen(false)}
              disabled={inviteBusy}
            >
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void submitInvite()}
              loading={inviteBusy}
              disabled={inviteBusy || !inviteForm.fullName.trim() || !inviteForm.email.trim()}
            >
              {inviteBusy ? t('employees.saving') : t('employees.actions.send')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!inviteBusy && inviteForm.fullName.trim() && inviteForm.email.trim()) {
              void submitInvite();
            }
          }}
          noValidate
        >
          {inviteFormError ? <Alert tone="danger">{inviteFormError}</Alert> : null}

          <FormSection>
            <TextField
              label={t('employees.form.fullName')}
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm((f) => ({ ...f, fullName: e.target.value }))}
              autoComplete="name"
              required
            />
            <TextField
              label={t('employees.form.email')}
              type="email"
              value={inviteForm.email}
              onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
              hint={t('employees.form.emailHint')}
              autoComplete="email"
              required
            />
          </FormSection>

          <FormSection>
            <SelectField
              label={t('employees.form.role')}
              labelAdornment={<ContextualHelp termId="employeeRole" />}
              value={inviteForm.role}
              onChange={(e) =>
                setInviteForm((f) => ({
                  ...f,
                  role: e.target.value as EmployeeAccountRole,
                }))
              }
              hint={t('employees.form.roleHint')}
              options={ROLE_OPTIONS.map((r) => ({
                value: r,
                label: t(`employees.role.${r}` as TranslationKey),
              }))}
            />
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
                    checked={inviteForm.branchIds.includes(b.branchId)}
                    onChange={() => toggleInviteBranch(b.branchId)}
                  />
                ))}
              </FormGrid>
            )}
          </FormSection>
        </Form>
      </Dialog>

      {/* Physical Worker Form Dialog */}
      <Dialog
        open={physicalFormOpen}
        size="lg"
        onClose={() => setPhysicalFormOpen(false)}
        title={t('employees.dialog.physicalTitle')}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setPhysicalFormOpen(false)}
              disabled={physicalBusy}
            >
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void submitPhysical()}
              loading={physicalBusy}
              disabled={physicalBusy || !physicalForm.fullName.trim()}
            >
              {physicalBusy ? t('employees.saving') : t('employees.actions.add')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!physicalBusy && physicalForm.fullName.trim()) {
              void submitPhysical();
            }
          }}
          noValidate
        >
          {physicalFormError ? <Alert tone="danger">{physicalFormError}</Alert> : null}

          <Alert tone="info">{t('employees.dialog.physicalHint')}</Alert>

          <FormSection>
            <TextField
              label={t('employees.form.fullName')}
              value={physicalForm.fullName}
              onChange={(e) => setPhysicalForm((f) => ({ ...f, fullName: e.target.value }))}
              autoComplete="name"
              required
            />
            <TextField
              label={t('employees.form.phone')}
              type="tel"
              value={physicalForm.phone}
              onChange={(e) => setPhysicalForm((f) => ({ ...f, phone: e.target.value }))}
              autoComplete="tel"
            />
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
                    checked={physicalForm.branchIds.includes(b.branchId)}
                    onChange={() => togglePhysicalBranch(b.branchId)}
                  />
                ))}
              </FormGrid>
            )}
          </FormSection>
        </Form>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog
        open={editFormOpen}
        size="lg"
        onClose={() => setEditFormOpen(false)}
        title={t('employees.dialog.editTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditFormOpen(false)} disabled={editBusy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void submitEdit()}
              loading={editBusy}
              disabled={editBusy || !editForm.fullName.trim()}
            >
              {editBusy ? t('employees.saving') : t('employees.save')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editBusy && editForm.fullName.trim()) {
              void submitEdit();
            }
          }}
          noValidate
        >
          {editFormError ? <Alert tone="danger">{editFormError}</Alert> : null}

          <FormSection>
            <TextField
              label={t('employees.form.fullName')}
              value={editForm.fullName}
              onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
              autoComplete="name"
              required
            />
            <FormGrid columns={2}>
              <TextField
                label={t('employees.form.email')}
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                autoComplete="email"
              />
              <TextField
                label={t('employees.form.phone')}
                type="tel"
                value={editForm.phone}
                onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                autoComplete="tel"
              />
            </FormGrid>
          </FormSection>

          <FormSection>
            <FormGrid columns={2}>
              <SelectField
                label={t('employees.form.role')}
                labelAdornment={<ContextualHelp termId="employeeRole" />}
                value={editForm.role}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    role: e.target.value as EmployeeAccountRole,
                  }))
                }
                hint={
                  editForm.role ? t('employees.form.roleHint') : t('employees.form.roleHintSeller')
                }
                options={[
                  { value: 'manager', label: t('employees.role.manager') },
                  { value: 'cashier', label: t('employees.role.cashier') },
                  { value: 'seller', label: t('employees.role.seller') },
                ]}
              />
              <TextField
                label={t('employees.form.hiredAt')}
                type="date"
                value={editForm.hiredAt}
                onChange={(e) => setEditForm((f) => ({ ...f, hiredAt: e.target.value }))}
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
                    checked={editForm.branchIds.includes(b.branchId)}
                    onChange={() => toggleEditBranch(b.branchId)}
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
            <Button variant="danger" onClick={() => void confirmDeactivate()} disabled={editBusy}>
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

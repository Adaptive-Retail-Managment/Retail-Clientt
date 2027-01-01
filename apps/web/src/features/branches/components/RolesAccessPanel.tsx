import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  TextField,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useEmployees } from '../../employees/hooks/use-employees';
import { useBranches } from '../hooks/use-branches';
import type {
  EmployeeAccountRole,
  EmployeeInput,
  EmployeeRecord,
  EmployeeUpdate,
} from '../../employees/api/employees.types';
import { DemoEmployeesError } from '../../employees/api/demo-employees.service';
import { validateEmail, validatePhone, validateRequiredString } from '../../../lib/validation';
import '../people-branch.css';

const ROLE_OPTIONS: EmployeeAccountRole[] = ['manager', 'cashier'];

const STATUS_TONE: Record<EmployeeRecord['status'], 'success' | 'info' | 'danger'> = {
  active: 'success',
  invited: 'info',
  deactivated: 'danger',
};

interface InviteFormState {
  fullName: string;
  email: string;
  phone: string;
  role: EmployeeAccountRole;
  branchIds: string[];
}

const EMPTY_INVITE: InviteFormState = {
  fullName: '',
  email: '',
  phone: '',
  role: 'cashier',
  branchIds: [],
};

type AccessRole = EmployeeAccountRole | 'seller';

interface AccessFormState {
  role: AccessRole;
  branchIds: string[];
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
 * Roles & Access workspace — business users and their login roles.
 * Lists the owner plus every employee holding a digital account
 * (manager/cashier); sellers are physical records managed under Employees.
 * Supports inviting managers/cashiers, changing roles and branch access,
 * and activation / invitation revocation. Rendered inside the People &
 * Branch Management card dialog. Backend permissions are enforced by the
 * employees service (`employees.manage`).
 */
export function RolesAccessPanel({
  open,
  onClose,
  autoAction = 'view',
}: {
  open: boolean;
  onClose: () => void;
  /** 'invite' opens the invite-user form as soon as the panel opens. */
  autoAction?: 'view' | 'add' | 'invite';
}) {
  const { t } = useTranslation();
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const { push } = useToast();

  const {
    status,
    items,
    canManage,
    refresh,
    invite,
    update,
    setStatus,
    resendInvitation,
    revokeInvitation,
  } = useEmployees({});

  // Card "Invite" action opens ONLY the dedicated invite form — the
  // workspace list stays closed and submit/cancel returns to the cards.
  const formOnly = autoAction !== 'view';

  const branches = useBranches();
  const branchName = useCallback(
    (id: string) => branches.items.find((b) => b.id === id)?.name ?? id,
    [branches.items],
  );

  const membership = session.memberships.find((m) => m.businessId === businessId);
  const ownerName = session.user?.displayName ?? '—';
  const ownerEmail = session.user?.email ?? '—';

  // Business users = the owner plus employees that hold (or held) a
  // digital account. Physical seller records never appear here.
  const users = useMemo(
    () => items.filter((e) => e.role !== undefined || e.status === 'invited'),
    [items],
  );

  // Invite form (manager / cashier only — owner is never assignable)
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState<InviteFormState>(EMPTY_INVITE);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

  // Edit access dialog (role + branch access for one user)
  const [accessOpen, setAccessOpen] = useState(false);
  const [accessTarget, setAccessTarget] = useState<EmployeeRecord | null>(null);
  const [accessForm, setAccessForm] = useState<AccessFormState>({ role: 'cashier', branchIds: [] });
  const [accessError, setAccessError] = useState<string | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);

  // Deactivate confirmation
  const [confirmOff, setConfirmOff] = useState<EmployeeRecord | null>(null);

  const openInvite = useCallback(() => {
    setInviteForm({
      ...EMPTY_INVITE,
      branchIds: branches.items.filter((b) => b.isActive).map((b) => b.id),
    });
    setInviteError(null);
    setInviteOpen(true);
  }, [branches.items]);

  // Card "Invite" action — open the invite form once per panel open, after
  // branches finish loading so the default branch selection is populated.
  // The ref guard prevents async reloads from reopening a dismissed form.
  const inviteAutoFired = useRef(false);
  useEffect(() => {
    if (!open) {
      inviteAutoFired.current = false;
      return;
    }
    if (inviteAutoFired.current || autoAction !== 'invite' || !canManage) return;
    if (branches.status === 'loading' || branches.status === 'idle') return;
    inviteAutoFired.current = true;
    openInvite();
  }, [open, autoAction, canManage, branches.status, openInvite]);

  const openAccess = useCallback((e: EmployeeRecord) => {
    setAccessTarget(e);
    setAccessForm({
      role: e.role ?? 'seller',
      branchIds: [...e.branchIds],
    });
    setAccessError(null);
    setAccessOpen(true);
  }, []);

  const toggleInviteBranch = (id: string) => {
    setInviteForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(id)
        ? f.branchIds.filter((b) => b !== id)
        : [...f.branchIds, id],
    }));
  };

  const toggleAccessBranch = (id: string) => {
    setAccessForm((f) => ({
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
    if (Object.keys(errors).length > 0) {
      setInviteError(Object.values(errors).join(', '));
      return;
    }

    setInviteError(null);
    setInviteBusy(true);
    try {
      const input: EmployeeInput & { email: string } = {
        fullName: inviteForm.fullName,
        email: inviteForm.email.trim(),
        phone: inviteForm.phone.trim() || undefined,
        role: inviteForm.role,
        branchIds: inviteForm.branchIds,
      };
      await invite(input);
      push(t('employees.toast.invited'), 'success');
      refresh();
      if (formOnly) {
        onClose();
      } else {
        setInviteOpen(false);
      }
    } catch (err) {
      setInviteError(errorMessage(err, t));
    } finally {
      setInviteBusy(false);
    }
  };

  const submitAccess = async () => {
    if (!accessTarget) return;
    setAccessError(null);
    setAccessBusy(true);
    try {
      const patch: EmployeeUpdate = {
        role: accessForm.role === 'seller' ? null : accessForm.role,
        branchIds: accessForm.branchIds,
      };
      await update(accessTarget.id, patch);
      push(t('employees.toast.updated'), 'success');
      setAccessOpen(false);
      refresh();
    } catch (err) {
      setAccessError(errorMessage(err, t));
    } finally {
      setAccessBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!confirmOff) return;
    setAccessBusy(true);
    try {
      await setStatus(confirmOff.id, 'deactivated');
      push(t('employees.toast.deactivated'), 'success');
      setConfirmOff(null);
      refresh();
    } catch (err) {
      push(errorMessage(err, t), 'error');
    } finally {
      setAccessBusy(false);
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

  const branchAccessLabel = (branchIds: string[]) => {
    if (branchIds.length === 0) return t('employees.branches.all');
    return branchIds.map(branchName).join(', ');
  };

  const activeBranches = branches.items.filter((b) => b.isActive);

  // Reset every nested dialog when the panel closes so stale forms never
  // reappear on the next open.
  useEffect(() => {
    if (open) return;
    setInviteOpen(false);
    setAccessOpen(false);
    setConfirmOff(null);
  }, [open]);

  const body = (
    <>
      {!formOnly ? (
        <div className="pb-panel">
          <div className="pb-panel-toolbar">
            <p className="pb-panel__hint">{t('rolesAccess.hint')}</p>
          </div>

          {status === 'idle' || status === 'loading' || branches.status === 'loading' ? (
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
          ) : (
            <div className="ui-card employees-table-wrap">
              <Table>
                <THead>
                  <TR>
                    <TH>{t('rolesAccess.col.user')}</TH>
                    <TH>{t('rolesAccess.col.email')}</TH>
                    <TH>{t('rolesAccess.col.role')}</TH>
                    <TH>{t('rolesAccess.col.status')}</TH>
                    <TH>{t('rolesAccess.col.branches')}</TH>
                    {canManage ? <TH>{t('rolesAccess.col.actions')}</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  <TR>
                    <TD>
                      <strong>{ownerName}</strong>
                      <span className="employees-sub">{t('rolesAccess.you')}</span>
                    </TD>
                    <TD>{ownerEmail}</TD>
                    <TD>
                      <Badge tone="info">{t('rolesAccess.owner')}</Badge>
                    </TD>
                    <TD>
                      <Badge tone="success">{t('employees.status.active')}</Badge>
                    </TD>
                    <TD>{branchAccessLabel(membership?.branchIds ?? [])}</TD>
                    {canManage ? <TD /> : null}
                  </TR>
                  {users.map((e) => (
                    <TR key={e.id}>
                      <TD>
                        <strong>{e.fullName}</strong>
                        <span className="employees-sub">{e.employeeCode}</span>
                      </TD>
                      <TD>{e.email ?? e.phone ?? '—'}</TD>
                      <TD>
                        {e.role ? (
                          <Badge tone="neutral">
                            {t(`employees.role.${e.role}` as TranslationKey)}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </TD>
                      <TD>
                        <Badge tone={STATUS_TONE[e.status]}>
                          {t(`employees.status.${e.status}` as TranslationKey)}
                        </Badge>
                      </TD>
                      <TD>{branchAccessLabel(e.branchIds)}</TD>
                      {canManage ? (
                        <TD>
                          <div className="employees-row-actions">
                            {e.role ? (
                              <Button variant="ghost" onClick={() => openAccess(e)}>
                                {t('rolesAccess.editAccess')}
                              </Button>
                            ) : null}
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
        </div>
      ) : null}

      {/* Invite manager / cashier */}
      <Dialog
        open={inviteOpen}
        size="lg"
        onClose={formOnly ? onClose : () => setInviteOpen(false)}
        title={t('rolesAccess.inviteTitle')}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={formOnly ? onClose : () => setInviteOpen(false)}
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
          data-tour="role-invite-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!inviteBusy && inviteForm.fullName.trim() && inviteForm.email.trim()) {
              void submitInvite();
            }
          }}
          noValidate
        >
          {inviteError ? <Alert tone="danger">{inviteError}</Alert> : null}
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
            <TextField
              label={t('employees.form.phone')}
              type="tel"
              value={inviteForm.phone}
              onChange={(e) => setInviteForm((f) => ({ ...f, phone: e.target.value }))}
              autoComplete="tel"
            />
          </FormSection>
          <FormSection>
            <SelectField
              label={t('rolesAccess.form.role')}
              value={inviteForm.role}
              onChange={(e) =>
                setInviteForm((f) => ({
                  ...f,
                  role: e.target.value as EmployeeAccountRole,
                }))
              }
              options={ROLE_OPTIONS.map((r) => ({
                value: r,
                label: t(`employees.role.${r}` as TranslationKey),
              }))}
            />
          </FormSection>
          <FormSection title={t('rolesAccess.form.branches')}>
            {activeBranches.length === 0 ? (
              <p className="field__hint">{t('employees.form.noBranches')}</p>
            ) : (
              <FormGrid columns={2}>
                {activeBranches.map((b) => (
                  <CheckboxField
                    key={b.id}
                    label={b.name}
                    checked={inviteForm.branchIds.includes(b.id)}
                    onChange={() => toggleInviteBranch(b.id)}
                  />
                ))}
              </FormGrid>
            )}
          </FormSection>
        </Form>
      </Dialog>

      {/* Edit role + branch access */}
      <Dialog
        open={accessOpen}
        size="lg"
        onClose={() => setAccessOpen(false)}
        title={t('rolesAccess.editTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAccessOpen(false)} disabled={accessBusy}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button onClick={() => void submitAccess()} loading={accessBusy} disabled={accessBusy}>
              {accessBusy ? t('employees.saving') : t('employees.save')}
            </Button>
          </>
        }
      >
        <Form
          data-tour="role-access-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!accessBusy) void submitAccess();
          }}
          noValidate
        >
          {accessError ? <Alert tone="danger">{accessError}</Alert> : null}
          <FormSection>
            <SelectField
              label={t('rolesAccess.form.role')}
              value={accessForm.role}
              onChange={(e) => setAccessForm((f) => ({ ...f, role: e.target.value as AccessRole }))}
              hint={
                accessForm.role === 'seller'
                  ? t('employees.form.roleHintSeller')
                  : t('employees.form.roleHint')
              }
              options={[
                { value: 'manager', label: t('employees.role.manager') },
                { value: 'cashier', label: t('employees.role.cashier') },
                { value: 'seller', label: t('rolesAccess.removeAccount') },
              ]}
            />
          </FormSection>
          <FormSection title={t('rolesAccess.form.branches')}>
            {activeBranches.length === 0 ? (
              <p className="field__hint">{t('employees.form.noBranches')}</p>
            ) : (
              <FormGrid columns={2}>
                {activeBranches.map((b) => (
                  <CheckboxField
                    key={b.id}
                    label={b.name}
                    checked={accessForm.branchIds.includes(b.id)}
                    onChange={() => toggleAccessBranch(b.id)}
                  />
                ))}
              </FormGrid>
            )}
          </FormSection>
        </Form>
      </Dialog>

      {/* Deactivate confirmation */}
      <Dialog
        open={confirmOff !== null}
        onClose={() => setConfirmOff(null)}
        title={t('employees.deactivate.title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOff(null)}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button variant="danger" onClick={() => void confirmDeactivate()} disabled={accessBusy}>
              {t('employees.actions.deactivate')}
            </Button>
          </>
        }
      >
        <p>{t('employees.deactivate.body', { name: confirmOff?.fullName ?? '' })}</p>
      </Dialog>
    </>
  );

  return formOnly ? (
    body
  ) : (
    <Dialog
      open={open}
      onClose={onClose}
      size="workspace"
      title={t('rolesAccess.title')}
      description={t('rolesAccess.subtitle')}
    >
      {body}
    </Dialog>
  );
}

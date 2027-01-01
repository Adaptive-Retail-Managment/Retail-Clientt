import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Spinner,
  TextField,
  useToast,
} from '../../../components/ui';
import { useEmployees } from '../../employees/hooks/use-employees';
import { useBranches } from '../hooks/use-branches';
import type { Branch, BranchInput, UpdateBranchRequest } from '../api/branches.types';
import { DemoBranchesError } from '../api/demo-branches.service';
import { validateRequiredString } from '../../../lib/validation';
import '../people-branch.css';

interface BranchFormState {
  name: string;
  code: string;
  addressLine1: string;
  city: string;
  phone: string;
}

const EMPTY_FORM: BranchFormState = {
  name: '',
  code: '',
  addressLine1: '',
  city: '',
  phone: '',
};

function errorMessage(err: unknown, t: (k: TranslationKey) => string): string {
  if (err instanceof DemoBranchesError) {
    if (err.code === 'FORBIDDEN') return t('branches.error.forbidden');
    if (err.code === 'NOT_FOUND') return t('branches.error.notFound');
    if (err.code === 'VALIDATION') return t('branches.error.validation');
    if (err.message.toLowerCase().includes('limit')) return t('branches.error.limit');
    return t('branches.error.conflict');
  }
  return t('branches.error.generic');
}

/**
 * Branches workspace — list, add, edit, activate/deactivate and remove
 * branches for the active business. Deactivation preserves the record and
 * its history; the subscription branch limit is enforced on create and
 * reactivation. Rendered inside the People & Branch Management card dialog.
 */
export function BranchesPanel({
  open,
  onClose,
  autoAction = 'view',
}: {
  open: boolean;
  onClose: () => void;
  /** 'add' opens the branch form as soon as the panel opens. */
  autoAction?: 'view' | 'add' | 'invite';
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const {
    status,
    items,
    canManage,
    branchLimit,
    refresh,
    create,
    update,
    setActive,
    remove,
  } = useBranches();

  // Card "Add" action opens ONLY the dedicated branch form — the
  // workspace list stays closed and submit/cancel returns to the cards.
  const formOnly = autoAction !== 'view';

  // Employee assignments are shown read-only; the employees service is
  // permission-gated, so non-privileged viewers simply see no names.
  const employees = useEmployees({});

  const assignedByBranch = useMemo(() => {
    const map = new Map<string, string[]>();
    if (employees.status !== 'ready') return map;
    for (const e of employees.items) {
      for (const branchId of e.branchIds) {
        const list = map.get(branchId) ?? [];
        list.push(e.fullName);
        map.set(branchId, list);
      }
    }
    return map;
  }, [employees.status, employees.items]);

  const activeCount = items.filter((b) => b.isActive).length;
  const atLimit = branchLimit !== null && activeCount >= branchLimit;

  // Add/Edit form dialog
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [form, setForm] = useState<BranchFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  // Destructive/confirmable actions
  const [confirmDeactivate, setConfirmDeactivate] = useState<Branch | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Branch | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const openCreate = useCallback(() => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }, []);

  // Card "Add" action — open the create form once per panel open, unless
  // the plan limit or permissions block it. The ref guard prevents list
  // reloads from resetting a form the user is already filling in.
  const createAutoFired = useRef(false);
  useEffect(() => {
    if (!open) {
      createAutoFired.current = false;
      return;
    }
    if (createAutoFired.current || autoAction !== 'add' || !canManage || atLimit) return;
    if (status === 'loading' || status === 'idle') return;
    createAutoFired.current = true;
    openCreate();
  }, [open, autoAction, canManage, atLimit, status, openCreate]);

  const openEdit = useCallback((b: Branch) => {
    setEditing(b);
    setForm({
      name: b.name,
      code: b.code,
      addressLine1: b.addressLine1 ?? '',
      city: b.city ?? '',
      phone: b.phone ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  }, []);

  const submitForm = async () => {
    const errors: Record<string, string> = {};
    const nameError = validateRequiredString(form.name, 2, 100);
    if (nameError) errors.name = t(nameError as TranslationKey);
    if (!editing) {
      const codeError = validateRequiredString(form.code, 2, 20);
      if (codeError) errors.code = t(codeError as TranslationKey);
    }
    if (Object.keys(errors).length > 0) {
      setFormError(Object.values(errors).join(', '));
      return;
    }

    setFormError(null);
    setFormBusy(true);
    try {
      if (editing) {
        const patch: UpdateBranchRequest = {
          name: form.name,
          addressLine1: form.addressLine1 || undefined,
          city: form.city || undefined,
          phone: form.phone || undefined,
        };
        await update(editing.id, patch);
        push(t('branches.updated'), 'success');
      } else {
        const input: BranchInput = {
          name: form.name,
          code: form.code,
          addressLine1: form.addressLine1 || undefined,
          city: form.city || undefined,
          phone: form.phone || undefined,
        };
        await create(input);
        push(t('branches.created'), 'success');
      }
      setFormOpen(false);
      refresh();
      if (formOnly) onClose();
    } catch (err) {
      setFormError(errorMessage(err, t));
    } finally {
      setFormBusy(false);
    }
  };

  const runAction = async (fn: () => Promise<unknown>, successKey: TranslationKey) => {
    setActionBusy(true);
    try {
      await fn();
      push(t(successKey), 'success');
      setConfirmDeactivate(null);
      setConfirmDelete(null);
      refresh();
    } catch (err) {
      push(errorMessage(err, t), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  // Reset every nested dialog when the panel closes so stale forms never
  // reappear on the next open.
  useEffect(() => {
    if (open) return;
    setFormOpen(false);
    setConfirmDeactivate(null);
    setConfirmDelete(null);
  }, [open]);

  const body = (
    <>
      {!formOnly ? (
      <div className="pb-panel">
        <div className="pb-panel-toolbar">
          <div className="pb-panel-toolbar__meta">
            {branchLimit !== null ? (
              <Badge tone={atLimit ? 'warning' : 'info'}>
                {t('branches.panel.limit', { used: activeCount, max: branchLimit })}
              </Badge>
            ) : (
              <Badge tone="neutral">
                {t('branches.stat.active')}: {activeCount}
              </Badge>
            )}
          </div>
        </div>

        {atLimit && canManage ? (
          <Alert tone="warning">{t('branches.quotaReached', { max: branchLimit ?? 0 })}</Alert>
        ) : null}

        {status === 'idle' || status === 'loading' ? (
          <div className="employees-state" aria-busy="true">
            <Spinner label={t('branches.loading')} />
          </div>
        ) : status === 'forbidden' ? (
          <EmptyState
            title={t('branches.error.forbidden')}
            description={t('branches.panel.forbiddenSub')}
          />
        ) : status === 'error' ? (
          <EmptyState title={t('branches.error.generic')} />
        ) : items.length === 0 ? (
          <EmptyState title={t('branches.empty')} />
        ) : (
          <div className="pb-branch-grid">
            {items.map((b) => {
              const assigned = assignedByBranch.get(b.id) ?? [];
              return (
                <div key={b.id} className="pb-branch-card">
                  <div className="pb-branch-card__head">
                    <div>
                      <div className="pb-branch-card__name">{b.name}</div>
                      <code className="pb-branch-card__code">{b.code}</code>
                    </div>
                    <Badge tone={b.isActive ? 'success' : 'neutral'}>
                      {b.isActive ? t('branches.active') : t('branches.inactive')}
                    </Badge>
                  </div>
                  <dl className="pb-branch-card__info">
                    <div>
                      <dt>{t('branches.address')}</dt>
                      <dd>
                        {[b.addressLine1, b.city].filter(Boolean).join(', ') || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('branches.phone')}</dt>
                      <dd>{b.phone || '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('branches.panel.assigned')}</dt>
                      <dd>
                        {employees.status === 'ready'
                          ? assigned.length > 0
                            ? assigned.join(', ')
                            : t('branches.panel.none')
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                  {canManage ? (
                    <div className="pb-branch-card__actions">
                      <Button variant="ghost" onClick={() => openEdit(b)}>
                        {t('employees.actions.edit')}
                      </Button>
                      {b.isActive ? (
                        <Button variant="ghost" onClick={() => setConfirmDeactivate(b)}>
                          {t('branches.deactivate')}
                        </Button>
                      ) : (
                        <>
                          <Button
                            variant="ghost"
                            disabled={atLimit}
                            onClick={() =>
                              void runAction(
                                () => setActive(b.id, true),
                                'branches.reactivated',
                              )
                            }
                          >
                            {t('branches.reactivate')}
                          </Button>
                          <Button variant="danger" onClick={() => setConfirmDelete(b)}>
                            {t('branches.delete')}
                          </Button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
      ) : null}

      {/* Add / Edit branch form */}
      <Dialog
        open={formOpen}
        size="lg"
        onClose={formOnly ? onClose : () => setFormOpen(false)}
        title={editing ? t('branches.panel.editTitle') : t('branches.panel.addTitle')}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={formOnly ? onClose : () => setFormOpen(false)}
              disabled={formBusy}
            >
              {t('ui.dialog.cancel')}
            </Button>
            <Button onClick={() => void submitForm()} loading={formBusy} disabled={formBusy}>
              {formBusy ? t('employees.saving') : t('branches.save')}
            </Button>
          </>
        }
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (!formBusy) void submitForm();
          }}
          noValidate
        >
          {formError ? <Alert tone="danger">{formError}</Alert> : null}
          <FormSection>
            <TextField
              label={t('branches.form.name')}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            {editing ? null : (
              <TextField
                label={t('branches.form.code')}
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                hint={t('branches.form.codeHint')}
                required
              />
            )}
          </FormSection>
          <FormSection>
            <FormGrid columns={2}>
              <TextField
                label={t('branches.form.address')}
                value={form.addressLine1}
                onChange={(e) => setForm((f) => ({ ...f, addressLine1: e.target.value }))}
              />
              <TextField
                label={t('branches.form.city')}
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </FormGrid>
            <TextField
              label={t('branches.form.phone')}
              type="tel"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </FormSection>
        </Form>
      </Dialog>

      {/* Deactivate confirmation — history is preserved */}
      <Dialog
        open={confirmDeactivate !== null}
        onClose={() => setConfirmDeactivate(null)}
        title={t('branches.deactivate')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDeactivate(null)}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={actionBusy}
              onClick={() =>
                confirmDeactivate &&
                void runAction(
                  () => setActive(confirmDeactivate.id, false),
                  'branches.deactivated',
                )
              }
            >
              {t('branches.deactivate')}
            </Button>
          </>
        }
      >
        <p>{t('branches.deactivateConfirm', { name: confirmDeactivate?.name ?? '' })}</p>
      </Dialog>

      {/* Delete confirmation — inactive branches only */}
      <Dialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={t('branches.delete')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={actionBusy}
              onClick={() =>
                confirmDelete && void runAction(() => remove(confirmDelete.id), 'branches.deleted')
              }
            >
              {t('branches.delete')}
            </Button>
          </>
        }
      >
        <p>{t('branches.deleteConfirm', { name: confirmDelete?.name ?? '' })}</p>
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
      title={t('branches.title')}
      description={t('branches.panel.subtitle')}
    >
      {body}
    </Dialog>
  );
}

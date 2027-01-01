import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Form,
  FormSection,
  SelectField,
  Table,
  TBody,
  TD,
  THead,
  TH,
  TR,
  TextField,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import { formatDate, formatDateTime } from '../../../lib/format';
import {
  apiPlatformBusinesses,
  apiPlatformSetUserRole,
  apiPlatformSetUserStatus,
  apiPlatformUsers,
  type Paged,
  type PlatformBusinessRow,
  type PlatformUserRow,
} from '../api/platform-admin.service';
import {
  FormDialog,
  PaDetailGrid,
  PaDetailItem,
  PaFormActions,
  PaFormGrid,
  PaPager,
  ViewerDialog,
  statusTone,
} from './platform-ui';
import '../platform-admin.css';

const PAGE_SIZE = 15;
const USER_STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED', 'DEACTIVATED'] as const;
const MEMBERSHIP_ROLES = ['OWNER', 'MANAGER', 'CASHIER', 'SELLER'] as const;

type LoadState = 'loading' | 'ready' | 'error';
type AccountAction = 'ACTIVATE' | 'SUSPEND' | 'DEACTIVATE';

function useUsers(params: {
  q?: string;
  status?: string;
  platformOnly?: 'true' | 'false';
  role?: string;
  businessId?: string;
  page: number;
  enabled: boolean;
}) {
  const [state, setState] = useState<LoadState>('loading');
  const [result, setResult] = useState<Paged<PlatformUserRow> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!params.enabled) return;
    let cancelled = false;
    setState('loading');
    apiPlatformUsers({ ...params, pageSize: PAGE_SIZE })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    params.enabled,
    params.q,
    params.status,
    params.platformOnly,
    params.role,
    params.businessId,
    params.page,
    nonce,
  ]);

  return { state, result, reload: () => setNonce((n) => n + 1) };
}

export function UsersTable({
  rows,
  onOpen,
  actionLabel,
}: {
  rows: PlatformUserRow[];
  onOpen: (user: PlatformUserRow) => void;
  actionLabel?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-card pa-scroll-table">
      <Table>
        <THead>
          <TR>
            <TH>{t('platform.users.col.name')}</TH>
            <TH>{t('platform.users.col.email')}</TH>
            <TH>{t('platform.users.col.status')}</TH>
            <TH>{t('platform.users.col.platformRole')}</TH>
            <TH>{t('platform.users.col.memberships')}</TH>
            <TH>{t('platform.users.col.registered')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {rows.map((u) => (
            <TR key={u.id}>
              <TD>
                <strong>{u.fullName}</strong>
              </TD>
              <TD>{u.email}</TD>
              <TD>
                <Badge tone={statusTone(u.status)}>{u.status}</Badge>
              </TD>
              <TD>{u.platformRole ?? '—'}</TD>
              <TD>
                {u.memberships.length === 0
                  ? '—'
                  : u.memberships
                      .map((m) => `${m.businessName} (${m.role})`)
                      .join(', ')}
              </TD>
              <TD>{formatDate(u.createdAt)}</TD>
              <TD>
                <Button variant="secondary" className="btn--sm" onClick={() => onOpen(u)}>
                  {actionLabel ?? t('platform.common.view')}
                </Button>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

/** Account detail viewer — memberships, status, platform role, timestamps. */
export function UserDetailDialog({
  user,
  onClose,
}: {
  user: PlatformUserRow | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ViewerDialog
      open={user !== null}
      onClose={onClose}
      title={user?.fullName ?? ''}
      description={user?.email}
    >
      {user ? (
        <div className="pa-detail-layout">
          <section className="ui-card pa-detail-section">
            <h3>{t('platform.users.accountSection')}</h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.users.col.email')}>{user.email}</PaDetailItem>
              <PaDetailItem label={t('platform.users.col.status')}>
                <Badge tone={statusTone(user.status)}>{user.status}</Badge>
              </PaDetailItem>
              <PaDetailItem label={t('platform.users.col.platformRole')}>
                {user.platformRole ?? t('platform.users.noPlatformRole')}
              </PaDetailItem>
              <PaDetailItem label={t('platform.users.col.registered')}>
                {formatDateTime(user.createdAt)}
              </PaDetailItem>
              <PaDetailItem label={t('platform.users.lastLogin')}>
                {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : '—'}
              </PaDetailItem>
              <PaDetailItem label={t('platform.users.emailVerified')}>
                {user.emailVerifiedAt ? formatDateTime(user.emailVerifiedAt) : '—'}
              </PaDetailItem>
            </PaDetailGrid>
          </section>
          <section className="ui-card pa-detail-section">
            <h3>
              {t('platform.users.memberships')} ({user.memberships.length})
            </h3>
            {user.memberships.length === 0 ? (
              <p className="platform-muted">{t('platform.users.noMemberships')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.businesses.col.name')}</TH>
                    <TH>{t('platform.users.col.status')}</TH>
                    <TH>{t('platform.users.role')}</TH>
                    <TH>{t('platform.businesses.col.status')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {user.memberships.map((m) => (
                    <TR key={`${m.businessId}-${m.role}`}>
                      <TD>{m.businessName}</TD>
                      <TD>
                        <Badge tone={statusTone(m.membershipStatus)}>{m.membershipStatus}</Badge>
                      </TD>
                      <TD>{m.role}</TD>
                      <TD>
                        <Badge tone={statusTone(m.businessStatus)}>{m.businessStatus}</Badge>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </section>
        </div>
      ) : null}
    </ViewerDialog>
  );
}

/** Action Viewer: all users with search + filters + detail access. */
export function UsersViewer({
  open,
  onClose,
  initialStatus,
}: {
  open: boolean;
  onClose: () => void;
  /** Pre-applied account status filter. */
  initialStatus?: string;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [qInput, setQInput] = useState('');
  const [status, setStatus] = useState('');
  const [platformOnly, setPlatformOnly] = useState<'' | 'true' | 'false'>('');
  const [role, setRole] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [businesses, setBusinesses] = useState<PlatformBusinessRow[]>([]);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PlatformUserRow | null>(null);

  const query = useUsers({
    q: q || undefined,
    status: status || undefined,
    platformOnly: platformOnly || undefined,
    role: role || undefined,
    businessId: businessId || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    apiPlatformBusinesses({ page: 1, pageSize: 100 })
      .then((r) => setBusinesses(r.data))
      .catch(() => setBusinesses([]));
    setQ('');
    setQInput('');
    setStatus('');
    setPlatformOnly('');
    setRole('');
    setBusinessId('');
    setPage(1);
    if (initialStatus) setStatus(initialStatus);
  }, [open, initialStatus]);

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open}
        onClose={onClose}
        title={t('platform.users.card.all')}
        description={t('platform.users.allDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.users.empty')}
        onRefresh={query.reload}
        toolbar={
          <form
            className="pa-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput);
              setPage(1);
            }}
          >
            <TextField
              label={t('platform.common.search')}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={t('platform.users.searchPlaceholder')}
            />
            <SelectField
              label={t('platform.users.col.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...USER_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.users.platformOnly')}
              value={platformOnly}
              onChange={(e) => {
                setPlatformOnly(e.target.value as '' | 'true' | 'false');
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                { value: 'true', label: t('platform.common.yes') },
                { value: 'false', label: t('platform.common.no') },
              ]}
            />
            <SelectField
              label={t('platform.users.role')}
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...MEMBERSHIP_ROLES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.users.business')}
              value={businessId}
              onChange={(e) => {
                setBusinessId(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...businesses.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
            <div className="pa-filters__actions">
              <Button type="submit">{t('platform.common.apply')}</Button>
            </div>
          </form>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <UsersTable rows={rows} onOpen={setSelected} />
      </ViewerDialog>
      <UserDetailDialog user={selected} onClose={() => setSelected(null)} />
    </>
  );
}

/** Action Form + Viewer: activate / suspend / deactivate a user account. */
export function UserStatusPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<PlatformUserRow | null>(null);
  const [action, setAction] = useState<AccountAction>('SUSPEND');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useUsers({
    q: q || undefined,
    status: statusFilter || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setQ('');
      setStatusFilter('');
      setPage(1);
      setTarget(null);
      setConfirming(false);
    }
  }, [open]);

  const openForm = (u: PlatformUserRow) => {
    setTarget(u);
    setAction(
      u.status === 'ACTIVE' ? 'SUSPEND' : u.status === 'SUSPENDED' ? 'ACTIVATE' : 'ACTIVATE',
    );
    setConfirming(false);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiPlatformSetUserStatus(target.id, action);
      setTarget(null);
      setConfirming(false);
      query.reload();
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  const rows = query.result?.data ?? [];
  const allowedActions: AccountAction[] = target
    ? target.status === 'ACTIVE'
      ? ['SUSPEND', 'DEACTIVATE']
      : ['ACTIVATE']
    : [];

  return (
    <>
      <ViewerDialog
        open={open && !target}
        onClose={onClose}
        title={t('platform.users.card.manage')}
        description={t('platform.users.manageDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.users.empty')}
        onRefresh={query.reload}
        toolbar={
          <form
            className="pa-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
            }}
          >
            <TextField
              label={t('platform.common.search')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('platform.users.searchPlaceholder')}
            />
            <SelectField
              label={t('platform.users.col.status')}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...USER_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <div className="pa-filters__actions">
              <Button type="submit">{t('platform.common.apply')}</Button>
            </div>
          </form>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <UsersTable rows={rows} actionLabel={t('platform.common.manage')} onOpen={openForm} />
      </ViewerDialog>

      <FormDialog
        open={target !== null}
        onClose={() => {
          setTarget(null);
          setConfirming(false);
        }}
        title={t('platform.users.manageTitle')}
        description={target ? `${target.fullName} — ${target.email}` : undefined}
      >
        {target ? (
          <Form onSubmit={submit}>
            <FormSection title={t('platform.users.accountSection')}>
              <PaFormGrid>
                <PaDetailItem label={t('platform.users.col.status')}>
                  <Badge tone={statusTone(target.status)}>{target.status}</Badge>
                </PaDetailItem>
                <PaDetailItem label={t('platform.users.col.memberships')}>
                  {target.memberships.length}
                </PaDetailItem>
              </PaFormGrid>
              <SelectField
                label={t('platform.users.action')}
                value={action}
                onChange={(e) => {
                  setAction(e.target.value as AccountAction);
                  setConfirming(false);
                }}
                options={allowedActions.map((a) => ({
                  value: a,
                  label: t(`platform.users.action.${a}` as never),
                }))}
              />
              <p className="platform-muted">{t(`platform.users.actionBody.${action}` as never)}</p>
              {confirming ? (
                <Alert tone="warning" title={t('platform.users.confirmTitle')}>
                  {t('platform.users.confirmBody')}
                </Alert>
              ) : null}
              {error ? (
                <Alert tone="danger" title={t('platform.error.title')}>
                  {error}
                </Alert>
              ) : null}
            </FormSection>
            <PaFormActions>
              <Button
                variant="secondary"
                onClick={() => {
                  setTarget(null);
                  setConfirming(false);
                }}
                disabled={busy}
              >
                {t('platform.common.cancel')}
              </Button>
              <Button
                type="submit"
                variant={action === 'ACTIVATE' ? 'primary' : 'danger'}
                loading={busy}
                disabled={busy}
              >
                {confirming ? t('platform.common.confirm') : t('platform.common.continue')}
              </Button>
            </PaFormActions>
          </Form>
        ) : null}
      </FormDialog>
    </>
  );
}

/** Action Viewer + Form: platform-level access (PLATFORM_OWNER grants). */
export function PlatformAccessPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<PlatformUserRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const query = useUsers({ platformOnly: 'true', page, enabled: open });

  useEffect(() => {
    if (open) {
      setPage(1);
      setTarget(null);
      setConfirming(false);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiPlatformSetUserRole(target.id, target.platformRole ? null : 'PLATFORM_OWNER');
      setTarget(null);
      setConfirming(false);
      query.reload();
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  const rows = query.result?.data ?? [];
  const granting = target ? !target.platformRole : false;

  return (
    <>
      <ViewerDialog
        open={open && !target}
        onClose={onClose}
        title={t('platform.users.card.access')}
        description={t('platform.users.accessDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.users.accessEmpty')}
        onRefresh={query.reload}
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <UsersTable
          rows={rows}
          actionLabel={t('platform.common.manage')}
          onOpen={setTarget}
        />
      </ViewerDialog>

      <FormDialog
        open={target !== null}
        onClose={() => {
          setTarget(null);
          setConfirming(false);
        }}
        title={granting ? t('platform.users.grantTitle') : t('platform.users.revokeTitle')}
        description={target ? `${target.fullName} — ${target.email}` : undefined}
      >
        {target ? (
          <Form onSubmit={submit}>
            <FormSection title={t('platform.users.accessSection')}>
              <PaDetailGrid>
                <PaDetailItem label={t('platform.users.col.email')}>{target.email}</PaDetailItem>
                <PaDetailItem label={t('platform.users.col.status')}>
                  <Badge tone={statusTone(target.status)}>{target.status}</Badge>
                </PaDetailItem>
                <PaDetailItem label={t('platform.users.col.platformRole')}>
                  {target.platformRole ?? '—'}
                </PaDetailItem>
              </PaDetailGrid>
              <p className="platform-muted">
                {granting
                  ? t('platform.users.grantBody', { email: target.email })
                  : t('platform.users.revokeBody', { email: target.email })}
              </p>
              {confirming ? (
                <Alert tone="warning" title={t('platform.users.confirmTitle')}>
                  {t('platform.users.confirmBody')}
                </Alert>
              ) : null}
              {error ? (
                <Alert tone="danger" title={t('platform.error.title')}>
                  {error}
                </Alert>
              ) : null}
            </FormSection>
            <PaFormActions>
              <Button
                variant="secondary"
                onClick={() => {
                  setTarget(null);
                  setConfirming(false);
                }}
                disabled={busy}
              >
                {t('platform.common.cancel')}
              </Button>
              <Button
                type="submit"
                variant={granting ? 'primary' : 'danger'}
                loading={busy}
                disabled={busy}
              >
                {confirming ? t('platform.common.confirm') : t('platform.common.continue')}
              </Button>
            </PaFormActions>
          </Form>
        ) : null}
      </FormDialog>
    </>
  );
}

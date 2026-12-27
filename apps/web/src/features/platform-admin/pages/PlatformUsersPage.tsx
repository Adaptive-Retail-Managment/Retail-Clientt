import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Pagination,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import {
  apiPlatformSetUserRole,
  apiPlatformUsers,
  type PlatformUserRow,
} from '../api/platform-admin.service';
import { statusTone } from './PlatformOverviewPage';
import '../platform-admin.css';

const USER_STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED', 'DEACTIVATED'] as const;
const PAGE_SIZE = 20;

/**
 * Platform user directory. Read-only except for the audited PLATFORM_OWNER
 * grant/revoke action — business roles are never touched here.
 */
export function PlatformUsersPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<PlatformUserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [platformOnly, setPlatformOnly] = useState(false);

  const [roleTarget, setRoleTarget] = useState<PlatformUserRow | null>(null);
  const [granting, setGranting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(
    async (p: number) => {
      setState('loading');
      try {
        const res = await apiPlatformUsers({
          q: q || undefined,
          status: status || undefined,
          platformOnly: platformOnly ? 'true' : undefined,
          page: p,
          pageSize: PAGE_SIZE,
        });
        setRows(res.data);
        setTotal(res.total);
        setState('ready');
      } catch {
        setState('error');
      }
    },
    [q, status, platformOnly],
  );

  useEffect(() => {
    void load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void load(1);
  };

  const confirmRoleChange = async () => {
    if (!roleTarget) return;
    setGranting(true);
    setActionError(null);
    try {
      await apiPlatformSetUserRole(
        roleTarget.id,
        roleTarget.platformRole === 'PLATFORM_OWNER' ? null : 'PLATFORM_OWNER',
      );
      setRoleTarget(null);
      await load(page);
    } catch (err) {
      setActionError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setGranting(false);
    }
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.users.title')}</h1>
          <p className="page-header__sub">{t('platform.users.subtitle')}</p>
        </div>
      </header>

      <form className="platform-filters" onSubmit={applyFilters}>
        <div className="field">
          <label htmlFor="pu-q">{t('platform.common.search')}</label>
          <input
            id="pu-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('platform.users.searchPlaceholder')}
          />
        </div>
        <div className="field">
          <label htmlFor="pu-status">{t('platform.users.col.status')}</label>
          <select id="pu-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {USER_STATUSES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={platformOnly}
              onChange={(e) => setPlatformOnly(e.target.checked)}
            />{' '}
            {t('platform.users.platformOnly')}
          </label>
        </div>
        <Button type="submit" variant="primary">
          {t('platform.common.apply')}
        </Button>
      </form>

      {state === 'loading' ? (
        <Spinner />
      ) : state === 'error' ? (
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState title={t('platform.users.empty')} />
      ) : (
        <>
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
                  <TD>{u.fullName}</TD>
                  <TD>{u.email}</TD>
                  <TD>
                    <Badge tone={statusTone(u.status)}>{u.status}</Badge>
                  </TD>
                  <TD>{u.platformRole ? <Badge tone="info">{u.platformRole}</Badge> : '—'}</TD>
                  <TD>
                    {u.memberships.length === 0
                      ? '—'
                      : u.memberships.map((m) => `${m.businessName} (${m.role})`).join(', ')}
                  </TD>
                  <TD>{new Date(u.createdAt).toLocaleDateString()}</TD>
                  <TD>
                    <Button variant="secondary" onClick={() => setRoleTarget(u)}>
                      {u.platformRole === 'PLATFORM_OWNER'
                        ? t('platform.users.revoke')
                        : t('platform.users.grant')}
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}

      <Dialog
        open={roleTarget !== null}
        onClose={() => {
          if (!granting) {
            setRoleTarget(null);
            setActionError(null);
          }
        }}
        title={
          roleTarget?.platformRole === 'PLATFORM_OWNER'
            ? t('platform.users.revokeTitle')
            : t('platform.users.grantTitle')
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRoleTarget(null)} disabled={granting}>
              {t('platform.common.cancel')}
            </Button>
            <Button
              variant={roleTarget?.platformRole === 'PLATFORM_OWNER' ? 'danger' : 'primary'}
              onClick={() => void confirmRoleChange()}
              disabled={granting}
            >
              {granting ? t('platform.common.working') : t('platform.common.confirm')}
            </Button>
          </>
        }
      >
        <p>
          {roleTarget?.platformRole === 'PLATFORM_OWNER'
            ? t('platform.users.revokeBody', { email: roleTarget.email })
            : t('platform.users.grantBody', { email: roleTarget?.email ?? '' })}
        </p>
        {actionError ? (
          <Alert tone="danger" title={t('platform.error.title')}>
            {actionError}
          </Alert>
        ) : null}
      </Dialog>
    </main>
  );
}

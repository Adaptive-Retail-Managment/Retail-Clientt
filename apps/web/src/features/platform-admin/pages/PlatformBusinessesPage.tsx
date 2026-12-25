import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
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
import { apiPlatformBusinesses, type PlatformBusinessRow } from '../api/platform-admin.service';
import { statusTone } from './PlatformOverviewPage';
import '../platform-admin.css';

const BUSINESS_TYPES = ['GROCERY', 'FASHION', 'PHARMACY', 'COSMETICS'] as const;
const BUSINESS_STATUSES = ['ACTIVE', 'SUSPENDED', 'ARCHIVED'] as const;
const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELLED',
  'EXPIRED',
] as const;

const PAGE_SIZE = 20;

/**
 * Platform-wide business directory. All filtering, searching and pagination
 * happen server-side — the browser never receives the full tenant dataset.
 */
export function PlatformBusinessesPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<PlatformBusinessRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [subStatus, setSubStatus] = useState('');

  const load = useCallback(
    async (p: number) => {
      setState('loading');
      try {
        const res = await apiPlatformBusinesses({
          q: q || undefined,
          type: type || undefined,
          status: status || undefined,
          subscriptionStatus: subStatus || undefined,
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
    [q, type, status, subStatus],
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

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.businesses.title')}</h1>
          <p className="page-header__sub">{t('platform.businesses.subtitle')}</p>
        </div>
      </header>

      <form className="platform-filters" onSubmit={applyFilters}>
        <div className="field">
          <label htmlFor="pb-q">{t('platform.common.search')}</label>
          <input
            id="pb-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('platform.businesses.searchPlaceholder')}
          />
        </div>
        <div className="field">
          <label htmlFor="pb-type">{t('platform.businesses.industry')}</label>
          <select id="pb-type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {BUSINESS_TYPES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pb-status">{t('platform.businesses.status')}</label>
          <select id="pb-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {BUSINESS_STATUSES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pb-sub">{t('platform.businesses.subscription')}</label>
          <select id="pb-sub" value={subStatus} onChange={(e) => setSubStatus(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {SUBSCRIPTION_STATUSES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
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
        <EmptyState title={t('platform.businesses.empty')} />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.businesses.col.name')}</TH>
                <TH>{t('platform.businesses.col.industry')}</TH>
                <TH>{t('platform.businesses.col.status')}</TH>
                <TH>{t('platform.businesses.col.owner')}</TH>
                <TH>{t('platform.businesses.col.branches')}</TH>
                <TH>{t('platform.businesses.col.subscription')}</TH>
                <TH>{t('platform.businesses.col.registered')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {rows.map((b) => (
                <TR key={b.id}>
                  <TD>
                    <strong>{b.name}</strong>
                    <div className="platform-muted">{b.slug}</div>
                  </TD>
                  <TD>{b.type}</TD>
                  <TD>
                    <Badge tone={statusTone(b.status)}>{b.status}</Badge>
                  </TD>
                  <TD>
                    {b.owner ? (
                      <>
                        {b.owner.fullName}
                        <div className="platform-muted">{b.owner.email}</div>
                      </>
                    ) : (
                      '—'
                    )}
                  </TD>
                  <TD>{b.branchCount}</TD>
                  <TD>
                    {b.subscription ? (
                      <>
                        <Badge tone={statusTone(b.subscription.status)}>
                          {b.subscription.status}
                        </Badge>{' '}
                        <span className="platform-muted">{b.subscription.plan.name}</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </TD>
                  <TD>{new Date(b.createdAt).toLocaleDateString()}</TD>
                  <TD>
                    <Link
                      to={`/platform/businesses/${b.id}`}
                      className="btn btn--secondary btn--sm"
                    >
                      {t('platform.common.view')}
                    </Link>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}
    </main>
  );
}

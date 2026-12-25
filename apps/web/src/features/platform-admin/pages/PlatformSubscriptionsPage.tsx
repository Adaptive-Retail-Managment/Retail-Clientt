import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Card,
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
import {
  apiPlatformPlans,
  apiPlatformSubscriptions,
  type PlatformPlan,
  type PlatformSubscriptionRow,
} from '../api/platform-admin.service';
import { statusTone } from './PlatformOverviewPage';
import '../platform-admin.css';

const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELLED',
  'EXPIRED',
] as const;
const BILLING_CYCLES = ['MONTHLY', 'ANNUAL'] as const;
const PAGE_SIZE = 20;

/** Read-only subscription oversight — plans and prices come from the DB. */
export function PlatformSubscriptionsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<PlatformSubscriptionRow[]>([]);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [status, setStatus] = useState('');
  const [cycle, setCycle] = useState('');

  const load = useCallback(
    async (p: number) => {
      setState('loading');
      try {
        const [subs, planList] = await Promise.all([
          apiPlatformSubscriptions({
            status: status || undefined,
            billingCycle: cycle || undefined,
            page: p,
            pageSize: PAGE_SIZE,
          }),
          apiPlatformPlans(),
        ]);
        setRows(subs.data);
        setTotal(subs.total);
        setPlans(planList);
        setState('ready');
      } catch {
        setState('error');
      }
    },
    [status, cycle],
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
          <h1>{t('platform.subscriptions.title')}</h1>
          <p className="page-header__sub">{t('platform.subscriptions.subtitle')}</p>
        </div>
      </header>

      <form className="platform-filters" onSubmit={applyFilters}>
        <div className="field">
          <label htmlFor="ps-status">{t('platform.users.col.status')}</label>
          <select id="ps-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {SUBSCRIPTION_STATUSES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ps-cycle">{t('platform.subscriptions.col.cycle')}</label>
          <select id="ps-cycle" value={cycle} onChange={(e) => setCycle(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {BILLING_CYCLES.map((v) => (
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
      ) : (
        <>
          <section className="platform-metric-grid">
            {plans.map((p) => (
              <Card key={p.id}>
                <p className="summary-card__label">{p.name}</p>
                <p className="summary-card__value">{p.code}</p>
                <p className="platform-muted">
                  {p.prices
                    .map((pr) => `${pr.currency} ${pr.amount} / ${pr.billingCycle.toLowerCase()}`)
                    .join(' · ') || t('platform.subscriptions.noPrices')}
                </p>
              </Card>
            ))}
          </section>

          {rows.length === 0 ? (
            <EmptyState title={t('platform.subscriptions.empty')} />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>{t('platform.businesses.col.name')}</TH>
                  <TH>{t('platform.subscriptions.col.plan')}</TH>
                  <TH>{t('platform.users.col.status')}</TH>
                  <TH>{t('platform.subscriptions.col.cycle')}</TH>
                  <TH>{t('platform.subscriptions.col.periodStart')}</TH>
                  <TH>{t('platform.subscriptions.col.periodEnd')}</TH>
                  <TH>{t('platform.subscriptions.col.trialEnd')}</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {rows.map((s) => (
                  <TR key={s.id}>
                    <TD>
                      <Link to={`/platform/businesses/${s.business.id}`}>{s.business.name}</Link>
                      <div className="platform-muted">
                        <Badge tone={statusTone(s.business.status)}>{s.business.status}</Badge>
                      </div>
                    </TD>
                    <TD>{s.plan.name}</TD>
                    <TD>
                      <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                      {s.cancelAtPeriodEnd ? (
                        <div className="platform-muted">
                          {t('platform.subscriptions.cancelAtEnd')}
                        </div>
                      ) : null}
                    </TD>
                    <TD>{s.billingCycle}</TD>
                    <TD>
                      {s.currentPeriodStart
                        ? new Date(s.currentPeriodStart).toLocaleDateString()
                        : '—'}
                    </TD>
                    <TD>
                      {s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString() : '—'}
                    </TD>
                    <TD>{s.trialEndsAt ? new Date(s.trialEndsAt).toLocaleDateString() : '—'}</TD>
                    <TD>
                      <Link
                        to={`/platform/businesses/${s.business.id}`}
                        className="btn btn--secondary btn--sm"
                      >
                        {t('platform.common.view')}
                      </Link>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}
    </main>
  );
}

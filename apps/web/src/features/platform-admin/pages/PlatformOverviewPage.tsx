import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Alert, Badge, Card, EmptyState, Spinner } from '../../../components/ui';
import { apiPlatformOverview, type PlatformOverview } from '../api/platform-admin.service';
import '../platform-admin.css';

type LoadState = 'loading' | 'ready' | 'error';

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'info' {
  switch (status) {
    case 'ACTIVE':
    case 'PAID':
    case 'SUCCESS':
      return 'success';
    case 'TRIALING':
    case 'PENDING':
      return 'info';
    case 'SUSPENDED':
    case 'PAST_DUE':
    case 'FAILED':
      return 'warning';
    case 'CANCELLED':
    case 'EXPIRED':
    case 'ARCHIVED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export { statusTone };

/**
 * Platform Owner overview — every metric is computed server-side from real
 * tables (businesses, users, subscriptions, paid ETB invoices, audit log).
 * Nothing here is fabricated; unavailable series simply render empty states.
 */
export function PlatformOverviewPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [overview, setOverview] = useState<PlatformOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    apiPlatformOverview()
      .then((data) => {
        if (cancelled) return;
        setOverview(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === 'loading') {
    return (
      <main className="platform-content" aria-busy="true">
        <Spinner />
      </main>
    );
  }
  if (state === 'error' || !overview) {
    return (
      <main className="platform-content">
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      </main>
    );
  }

  const metrics: { label: string; value: string | number }[] = [
    { label: t('platform.overview.totalBusinesses'), value: overview.businesses.total },
    { label: t('platform.overview.activeBusinesses'), value: overview.businesses.active },
    { label: t('platform.overview.suspendedBusinesses'), value: overview.businesses.suspended },
    { label: t('platform.overview.totalUsers'), value: overview.users.total },
    { label: t('platform.overview.activeUsers'), value: overview.users.active },
    { label: t('platform.overview.platformOwners'), value: overview.users.platformOwners },
    {
      label: t('platform.overview.activeSubscriptions'),
      value: overview.subscriptions.byStatus.ACTIVE ?? 0,
    },
    {
      label: t('platform.overview.trialingSubscriptions'),
      value: overview.subscriptions.byStatus.TRIALING ?? 0,
    },
    {
      label: t('platform.overview.expiredSubscriptions'),
      value: overview.subscriptions.byStatus.EXPIRED ?? 0,
    },
    {
      label: t('platform.overview.pendingRenewals'),
      value: overview.subscriptions.pendingRenewals,
    },
    {
      label: t('platform.overview.revenueMonth'),
      value: `${overview.revenue.currency} ${overview.revenue.month.toLocaleString()}`,
    },
    {
      label: t('platform.overview.revenueYear'),
      value: `${overview.revenue.currency} ${overview.revenue.year.toLocaleString()}`,
    },
  ];

  return (
    <main className="platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.overview.title')}</h1>
          <p className="page-header__sub">{t('platform.overview.subtitle')}</p>
        </div>
      </header>

      <section className="platform-metric-grid" aria-label={t('platform.overview.title')}>
        {metrics.map((m) => (
          <Card key={m.label}>
            <p className="summary-card__label">{m.label}</p>
            <p className="summary-card__value">{m.value}</p>
          </Card>
        ))}
      </section>

      <div className="platform-detail-grid">
        <section className="ui-card platform-section">
          <header className="platform-section__header">
            <h2>{t('platform.overview.registrations')}</h2>
          </header>
          {overview.registrationsByMonth.length === 0 ? (
            <EmptyState title={t('platform.overview.noData')} />
          ) : (
            <ul>
              {overview.registrationsByMonth.map((r) => (
                <li key={r.month}>
                  {r.month}: {r.count}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ui-card platform-section">
          <header className="platform-section__header">
            <h2>{t('platform.overview.industries')}</h2>
          </header>
          {overview.industries.length === 0 ? (
            <EmptyState title={t('platform.overview.noData')} />
          ) : (
            <ul>
              {overview.industries.map((i) => (
                <li key={i.type}>
                  {i.type}: {i.count}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="ui-card platform-section">
        <header className="platform-section__header">
          <h2>{t('platform.overview.recentEvents')}</h2>
        </header>
        {overview.recentEvents.length === 0 ? (
          <EmptyState title={t('platform.overview.noEvents')} />
        ) : (
          <ul>
            {overview.recentEvents.map((e) => (
              <li key={e.id}>
                <Badge tone="info">{e.action}</Badge> {e.businessName ?? e.targetType}
                <span className="platform-muted"> — {new Date(e.occurredAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

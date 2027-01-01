import { useEffect, useState } from 'react';
import {
  Building2,
  CreditCard,
  Store,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Alert, Badge, Button, EmptyState, SelectField, Spinner } from '../../../components/ui';
import { apiPlatformOverview, type PlatformOverview } from '../api/platform-admin.service';
import { PlatformCardGrid, statusTone } from '../components/platform-ui';
import { BusinessesViewer } from '../components/business-surfaces';
import { UsersViewer } from '../components/user-surfaces';
import { SubscriptionsViewer } from '../components/subscription-surfaces';
import { PaymentsViewer } from '../components/payment-surfaces';
import { PlatformEventsViewer } from '../components/activity-surfaces';
import { formatETB } from '../../../lib/format';
import '../platform-admin.css';

type LoadState = 'loading' | 'ready' | 'error';
type CardId = 'total' | 'active' | 'suspended' | 'users' | 'subs' | 'revenue';

// Re-exported for legacy imports of the shared status → badge tone mapping.
export { statusTone };

const INDUSTRY_ORDER = ['GROCERY', 'FASHION', 'PHARMACY', 'COSMETICS'] as const;

function industryLabel(
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string,
  type: string,
): string {
  const key = `platform.industry.${type}` as TranslationKey;
  const label = t(key);
  return label === key ? type : label;
}

/**
 * Platform Owner overview — six summary cards (each opens a filtered Action
 * Viewer) plus business growth, industry distribution and recent activity.
 * All metrics come from the platform overview endpoint; nothing is fabricated.
 */
export function PlatformOverviewPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [months, setMonths] = useState<3 | 6 | 12>(6);
  const [active, setActive] = useState<CardId | 'activity' | null>(null);
  const close = () => setActive(null);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    apiPlatformOverview(months)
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
  }, [months]);

  const cards: { id: CardId; icon: LucideIcon; title: string; desc: string; value: string }[] = overview
    ? [
        {
          id: 'total',
          icon: Store,
          title: t('platform.overview.card.totalBusinesses'),
          desc: t('platform.overview.card.totalBusinessesDesc'),
          value: String(overview.businesses.total),
        },
        {
          id: 'active',
          icon: Building2,
          title: t('platform.overview.card.activeBusinesses'),
          desc: t('platform.overview.card.activeBusinessesDesc'),
          value: String(overview.businesses.active),
        },
        {
          id: 'suspended',
          icon: Store,
          title: t('platform.overview.card.suspendedBusinesses'),
          desc: t('platform.overview.card.suspendedBusinessesDesc'),
          value: String(overview.businesses.suspended),
        },
        {
          id: 'users',
          icon: Users,
          title: t('platform.overview.card.totalUsers'),
          desc: t('platform.overview.card.totalUsersDesc'),
          value: String(overview.users.total),
        },
        {
          id: 'subs',
          icon: CreditCard,
          title: t('platform.overview.card.activeSubscriptions'),
          desc: t('platform.overview.card.activeSubscriptionsDesc'),
          value: String(overview.subscriptions.byStatus.ACTIVE ?? 0),
        },
        {
          id: 'revenue',
          icon: CreditCard,
          title: t('platform.overview.card.verifiedRevenue'),
          desc: t('platform.overview.card.verifiedRevenueDesc'),
          value: `${overview.revenue.currency} ${formatETB(overview.revenue.year).replace('ETB ', '')}`,
        },
      ]
    : [];

  const maxGrowth = overview
    ? Math.max(1, ...overview.registrationsByMonth.map((r) => r.count))
    : 1;
  const industryCounts = new Map(
    (overview?.industries ?? []).map((i) => [i.type, i.count]),
  );
  const maxIndustry = Math.max(
    1,
    ...INDUSTRY_ORDER.map((type) => industryCounts.get(type) ?? 0),
  );

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.overview.title')}</h1>
          <p className="page-header__sub">{t('platform.overview.subtitle')}</p>
        </div>
        <SelectField
          label={t('platform.overview.months')}
          value={String(months)}
          onChange={(e) => setMonths(Number(e.target.value) as 3 | 6 | 12)}
          options={[
            { value: '3', label: t('platform.overview.months3') },
            { value: '6', label: t('platform.overview.months6') },
            { value: '12', label: t('platform.overview.months12') },
          ]}
        />
      </header>

      {state === 'loading' ? (
        <div className="pa-state" aria-busy="true">
          <Spinner label={t('platform.viewer.loading')} />
        </div>
      ) : state === 'error' || !overview ? (
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      ) : (
        <>
          <PlatformCardGrid
            cards={cards.map((c) => ({
              id: c.id,
              icon: c.icon,
              title: `${c.title} — ${c.value}`,
              desc: c.desc,
            }))}
            onOpen={(id) => setActive(id as CardId)}
          />

          <div className="pa-grid-2">
            <section className="ui-card pa-panel">
              <header className="platform-section__header">
                <h2>{t('platform.overview.growth')}</h2>
              </header>
              {overview.registrationsByMonth.length === 0 ? (
                <EmptyState title={t('platform.overview.noData')} />
              ) : (
                <ul className="pa-bars">
                  {overview.registrationsByMonth.map((r) => (
                    <li key={r.month} className="pa-bars__row">
                      <span className="pa-bars__label">{r.month}</span>
                      <span className="pa-bars__track">
                        <span
                          className="pa-bars__fill"
                          style={{ width: `${Math.max(4, (r.count / maxGrowth) * 100)}%` }}
                        />
                      </span>
                      <span className="pa-bars__value">{r.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="ui-card pa-panel">
              <header className="platform-section__header">
                <h2>{t('platform.overview.industries')}</h2>
              </header>
              <ul className="pa-bars">
                {INDUSTRY_ORDER.map((type) => {
                  const count = industryCounts.get(type) ?? 0;
                  return (
                    <li key={type} className="pa-bars__row">
                      <span className="pa-bars__label">{industryLabel(t, type)}</span>
                      <span className="pa-bars__track">
                        <span
                          className="pa-bars__fill pa-bars__fill--teal"
                          style={{ width: `${Math.max(4, (count / maxIndustry) * 100)}%` }}
                        />
                      </span>
                      <span className="pa-bars__value">{count}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <section className="ui-card pa-panel">
            <header className="platform-section__header">
              <h2>{t('platform.overview.recentEvents')}</h2>
              <Button variant="secondary" className="btn--sm" onClick={() => setActive('activity')}>
                {t('platform.overview.viewAllActivity')}
              </Button>
            </header>
            {overview.recentEvents.length === 0 ? (
              <EmptyState title={t('platform.overview.noEvents')} />
            ) : (
              <ul className="platform-list">
                {overview.recentEvents.map((e) => (
                  <li key={e.id}>
                    <Badge tone="info">{e.action}</Badge>{' '}
                    {e.businessName ?? e.targetType}
                    <span className="platform-muted">
                      {' '}
                      — {new Date(e.occurredAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <BusinessesViewer
        open={active === 'total'}
        onClose={close}
        initialStatus={undefined}
      />
      <BusinessesViewer
        open={active === 'active'}
        onClose={close}
        initialStatus="ACTIVE"
      />
      <BusinessesViewer
        open={active === 'suspended'}
        onClose={close}
        initialStatus="SUSPENDED"
      />
      <UsersViewer open={active === 'users'} onClose={close} />
      <SubscriptionsViewer
        open={active === 'subs'}
        onClose={close}
        initialStatus="ACTIVE"
      />
      <PaymentsViewer
        open={active === 'revenue'}
        onClose={close}
        initialStatus="SUCCESS"
      />
      <PlatformEventsViewer open={active === 'activity'} onClose={close} />
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Button, EmptyState, Spinner } from '../../../components/ui';
import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getServiceMode } from '../../../lib/service-mode';
import { apiGetPortfolio, type ApiPortfolio } from '../../../lib/api-auth';
import { getBusinessContextService } from '../../../lib/service-factories';
import { findPlan } from '../../subscription/api/subscription-plans';
import { getDemoPlanId } from '../../subscription/api/demo-plan-store';
import {
  DEFAULT_DISCOUNT_TIERS,
  discountPercentFor,
} from '../../subscription/api/multi-business-discounts';
import '../businesses.css';

/**
 * Owner portfolio — every business the signed-in user belongs to, each with
 * its own industry, role, plan and subscription status, plus the current
 * multi-business discount tier. Per-business data stays tenant-scoped:
 * this page only aggregates what the caller already sees elsewhere.
 */

interface PortfolioEntry {
  businessId: string;
  name: string;
  businessType: string;
  status: string;
  role: string;
  isOwner: boolean;
  planName: string | null;
  subscriptionStatus: string | null;
  periodEnd: string | null;
  firstBranchId: string | null;
}

const TYPE_TO_INDUSTRY_KEY: Record<string, string> = {
  GROCERY: 'grocery',
  FASHION: 'fashion',
  PHARMACY: 'pharmacy',
  COSMETICS: 'cosmetics',
  grocery: 'grocery',
  fashion: 'fashion',
  pharmacy: 'pharmacy',
  cosmetics: 'cosmetics',
};

const SUB_TONE: Record<string, 'success' | 'info' | 'warning' | 'danger' | 'neutral'> = {
  ACTIVE: 'success',
  TRIALING: 'info',
  PAST_DUE: 'warning',
  SUSPENDED: 'danger',
  CANCELLED: 'danger',
  EXPIRED: 'neutral',
};

function fmtDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function BusinessesPage() {
  const { t, locale } = useTranslation();
  const { session } = useSession();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  const navigate = useNavigate();
  const isApi = getServiceMode() === 'api';

  const [entries, setEntries] = useState<PortfolioEntry[] | null>(null);
  const [discount, setDiscount] = useState<{
    eligibleBusinesses: number;
    discountPercent: number;
    tiers: { minBusinesses: number; discountPercent: number }[];
  } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    setError(false);

    if (isApi) {
      apiGetPortfolio()
        .then((portfolio: ApiPortfolio) => {
          if (cancelled) return;
          setEntries(
            portfolio.businesses.map((b) => ({
              businessId: b.businessId,
              name: b.name,
              businessType: b.businessType,
              status: b.status,
              role: b.role,
              isOwner: b.isOwner,
              planName: b.subscription?.planName ?? null,
              subscriptionStatus: b.subscription?.status ?? null,
              periodEnd: b.subscription?.currentPeriodEnd ?? b.subscription?.trialEndsAt ?? null,
              firstBranchId: null,
            })),
          );
          setDiscount(portfolio.discount);
        })
        .catch(() => {
          if (!cancelled) setError(true);
        });
      return () => {
        cancelled = true;
      };
    }

    // Demo mode: memberships + seeded/onboarding profiles + demo plan store.
    void Promise.all([
      getBusinessContextService().listProfiles(),
      Promise.resolve(session.memberships),
    ]).then(([profiles, memberships]) => {
      if (cancelled) return;
      const memberIds = new Set(memberships.map((m) => m.businessId));
      const roleByBusiness = new Map(memberships.map((m) => [m.businessId, m.role]));
      const rows: PortfolioEntry[] = profiles
        .filter((p) => memberIds.has(p.businessId))
        .map((p) => {
          const plan = findPlan(getDemoPlanId(p.businessId));
          return {
            businessId: p.businessId,
            name: p.businessName,
            businessType: p.industry,
            status: 'ACTIVE',
            role: roleByBusiness.get(p.businessId) ?? 'owner',
            isOwner: (roleByBusiness.get(p.businessId) ?? 'owner') === 'owner',
            planName: plan ? t(plan.nameKey as TranslationKey) : null,
            subscriptionStatus: 'ACTIVE',
            periodEnd: null,
            firstBranchId: p.branches[0]?.branchId ?? p.branchId,
          };
        });
      setEntries(rows);
      // Demo mirror: every demo membership is owner-equivalent for display.
      setDiscount({
        eligibleBusinesses: memberships.length,
        discountPercent: discountPercentFor(memberships.length),
        tiers: [...DEFAULT_DISCOUNT_TIERS],
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isApi, session.memberships]);

  const openBusiness = (entry: PortfolioEntry) => {
    setActiveBusiness(entry.businessId);
    setActiveBranch(entry.firstBranchId);
    navigate('/app');
  };

  const industryLabel = (type: string) => {
    const key = TYPE_TO_INDUSTRY_KEY[type];
    return key ? t(`onboarding.industry.${key}.name` as TranslationKey) : type;
  };

  const ROLE_LABEL: Record<string, TranslationKey> = {
    owner: 'portfolio.role.owner',
    manager: 'portfolio.role.manager',
    cashier: 'portfolio.role.cashier',
    OWNER: 'portfolio.role.owner',
    MANAGER: 'portfolio.role.manager',
    CASHIER: 'portfolio.role.cashier',
  };
  const roleLabel = (role: string) => {
    const key = ROLE_LABEL[role];
    return key ? t(key) : role;
  };

  return (
    <main className="businesses-page">
      <header className="page-header" data-tour="businesses-header">
        <div>
          <h1>{t('portfolio.title')}</h1>
          <p className="page-header__sub">{t('portfolio.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Link to="/new-business" className="btn btn--primary">
            <Plus width={16} height={16} strokeWidth={2} aria-hidden="true" />
            <span>{t('portfolio.newBusiness')}</span>
          </Link>
        </div>
      </header>

      {discount && discount.discountPercent > 0 ? (
        <section className="ui-card portfolio-discount">
          <h2>{t('portfolio.discount.title')}</h2>
          <p>
            {t('portfolio.discount.body', {
              count: discount.eligibleBusinesses,
              percent: discount.discountPercent,
            })}
          </p>
          <p className="portfolio-discount__tiers">
            {discount.tiers
              .map((tier) =>
                t('portfolio.discount.tier', {
                  min: tier.minBusinesses,
                  percent: tier.discountPercent,
                }),
              )
              .join(' · ')}
          </p>
        </section>
      ) : null}

      {entries === null && !error ? (
        <div className="subscription-state" aria-busy="true">
          <Spinner label={t('portfolio.loading')} />
        </div>
      ) : error ? (
        <EmptyState title={t('portfolio.error')} />
      ) : entries && entries.length === 0 ? (
        <EmptyState title={t('portfolio.empty.title')} description={t('portfolio.empty.body')} />
      ) : (
        <section className="portfolio-grid">
          {entries?.map((entry) => {
            const isActive = workspace.activeBusinessId === entry.businessId;
            return (
              <article key={entry.businessId} className="ui-card portfolio-card">
                <div className="portfolio-card__head">
                  <div>
                    <h2>{entry.name}</h2>
                    <p className="portfolio-card__meta">
                      {industryLabel(entry.businessType)} · {roleLabel(entry.role)}
                    </p>
                  </div>
                  {entry.subscriptionStatus ? (
                    <Badge tone={SUB_TONE[entry.subscriptionStatus] ?? 'neutral'}>
                      {t(
                        `portfolio.status.${entry.subscriptionStatus.toLowerCase()}` as TranslationKey,
                      )}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">{t('portfolio.status.none')}</Badge>
                  )}
                </div>
                <dl className="portfolio-card__grid">
                  <div>
                    <dt>{t('portfolio.col.plan')}</dt>
                    <dd>{entry.planName ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>{t('portfolio.col.renews')}</dt>
                    <dd>{entry.periodEnd ? fmtDate(entry.periodEnd, locale) : '—'}</dd>
                  </div>
                </dl>
                <div className="portfolio-card__actions">
                  <Button
                    variant={isActive ? 'secondary' : 'primary'}
                    onClick={() => openBusiness(entry)}
                  >
                    {isActive ? t('portfolio.open.active') : t('portfolio.open')}
                  </Button>
                  {entry.isOwner ? (
                    <Link
                      to="/app/subscription"
                      className="portfolio-card__link"
                      onClick={() => {
                        setActiveBusiness(entry.businessId);
                        setActiveBranch(entry.firstBranchId);
                      }}
                    >
                      {t('portfolio.manageSubscription')}
                    </Link>
                  ) : null}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}

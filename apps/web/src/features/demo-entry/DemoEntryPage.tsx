import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';
import type { TranslationKey } from '../../lib/i18n/en';
import { useSession, type AppRole } from '../../app/contexts/session';
import {
  enterDemoMode,
  exitDemoMode,
  getServiceMode,
  isServiceModePinned,
} from '../../lib/service-mode';
import { BrandMark } from '../../components/BrandMark';
import { SUBSCRIPTION_PLANS } from '../subscription/api/subscription-plans';
import { getDemoPlanId, setDemoPlanId } from '../subscription/api/demo-plan-store';
import { listDemoBusinesses } from '../dashboard/api/demo-business-registry';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Button } from '../../components/ui';
import './demo-entry.css';

const ICON_PROPS = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const DEMO_ROLES: {
  role: AppRole;
  labelKey:
    'auth.demo.owner' | 'auth.demo.manager' | 'auth.demo.cashier' | 'auth.demo.platformOwner';
  descKey: TranslationKey;
  badge: string;
  icon: ReactNode;
  platformOwner?: boolean;
}[] = [
  {
    role: 'owner',
    labelKey: 'auth.demo.owner',
    descKey: 'demo.role.owner.desc',
    badge: 'Full Access',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 3l8 4v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4Z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    role: 'manager',
    labelKey: 'auth.demo.manager',
    descKey: 'demo.role.manager.desc',
    badge: 'Branch Ops',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
        <path d="M3 8l9 5 9-5M12 13v8" />
      </svg>
    ),
  },
  {
    role: 'cashier',
    labelKey: 'auth.demo.cashier',
    descKey: 'demo.role.cashier.desc',
    badge: 'POS Till',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M8 21h8M12 18v3" />
      </svg>
    ),
  },
  {
    role: 'owner',
    platformOwner: true,
    labelKey: 'auth.demo.platformOwner',
    descKey: 'demo.role.platformOwner.desc',
    badge: 'SaaS Admin',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
];

/**
 * Public demo entry point. Explains honestly that this is a simulated
 * environment, then offers the demo-role selection so the journey
 * Landing → Demo → Workspace has no dead ends.
 */
export function DemoEntryPage() {
  const { t } = useTranslation();
  const { signInDemo } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const mode = getServiceMode();
  const modePinned = isServiceModePinned();
  const isDemoApi = mode === 'demo-api';
  // Plan preview: defaults to the plan already stored for the first demo
  // business (returning visitors keep their choice), else Growth.
  const [planId, setPlanId] = useState(() =>
    getDemoPlanId(listDemoBusinesses()[0]?.businessId ?? null),
  );

  const enter = (role: AppRole, platformOwner = false) => {
    // Apply the selected plan to every demo business so the experience
    // preview is consistent wherever the user navigates. Platform Owner
    // skips this — the /platform console sits outside the business
    // subscription/pricing comparison entirely.
    if (!platformOwner) {
      for (const biz of listDemoBusinesses()) {
        setDemoPlanId(biz.businessId, planId);
      }
    }
    if (platformOwner) signInDemo(role, { platformOwner: true });
    else signInDemo(role);
    // Honor the guarded-route `from` so deep links survive the demo gateway.
    // Cashiers can only land on POS-reachable paths; other roles on /app/*;
    // the platform owner lands on the /platform console.
    const from = (location.state as { from?: string } | null)?.from ?? '';
    if (platformOwner) {
      navigate(from.startsWith('/platform') ? from : '/platform', { replace: true });
      return;
    }
    const fallback = role === 'cashier' ? '/pos' : '/app';
    const usable = role === 'cashier' ? from.startsWith('/pos') : from.startsWith('/app');
    navigate(usable ? from : fallback, { replace: true });
  };

  const handleRegisterClick = (event: React.MouseEvent) => {
    if (mode === 'demo' && !modePinned) {
      event.preventDefault();
      exitDemoMode(() => window.location.assign('/register'));
    }
  };

  const handleSignInClick = (event: React.MouseEvent) => {
    if (mode === 'demo' && !modePinned) {
      event.preventDefault();
      exitDemoMode();
    }
  };

  return (
    <div className="dm-page">
      <header className="dm-header">
        <div className="dm-header__inner">
          <Link to="/" className="dm-brand">
            <span className="dm-brand__logo" aria-hidden="true">
              <BrandMark />
            </span>
            <span>{t('app.name')}</span>
          </Link>
          <nav className="dm-nav" aria-label={t('demo.title')}>
            <ThemeToggle onDark />
            <LanguageSwitcher />
            <Link to="/">{t('demo.backHome')}</Link>
            <Link to="/login" onClick={handleSignInClick}>
              {t('demo.signin')}
            </Link>
          </nav>
        </div>
      </header>

      <main className="dm-main">
        {mode === 'api' ? (
          <>
            <section className="dm-hero">
              <p className="dm-eyebrow">{t('landing.hero.eyebrow')}</p>
              <h1>{t('demo.gateway.title')}</h1>
              <p className="dm-lede">{t('demo.gateway.lede')}</p>
            </section>

            <section className="dm-notice dm-notice--gateway">
              <p>{t('demo.gateway.body')}</p>
              <ul className="dm-notice-list">
                <li>{t('demo.notice.local')}</li>
                <li>{t('demo.notice.simulated')}</li>
                <li>{t('demo.notice.payments')}</li>
              </ul>

              {modePinned ? (
                <p className="dm-pinned-note">{t('demo.gateway.pinned')}</p>
              ) : (
                <div className="dm-gateway-actions">
                  <Button variant="primary" onClick={() => enterDemoMode()}>
                    {t('demo.gateway.enter')}
                  </Button>
                </div>
              )}
            </section>

            <p className="dm-alternatives">
              <Link to="/">{t('demo.backHome')}</Link>
              {' · '}
              <Link to="/login" onClick={handleSignInClick}>
                {t('demo.signin')}
              </Link>
            </p>
          </>
        ) : isDemoApi ? (
          <>
            <section className="dm-hero">
              <p className="dm-eyebrow">{t('landing.hero.eyebrow')}</p>
              <h1>{t('demo.title')}</h1>
              <p className="dm-lede">{t('demo.lede')}</p>
            </section>

            <section className="dm-notice dm-notice--gateway">
              <p>{t('demo.gateway.body')}</p>
              <ul className="dm-notice-list">
                <li>{t('demo.notice.local')}</li>
                <li>{t('demo.notice.simulated')}</li>
                <li>{t('demo.notice.payments')}</li>
              </ul>

              <p className="dm-pinned-note">
                {t('demo.apiBanner')} — Connecting to public demo API
              </p>
            </section>

            <section aria-labelledby="demo-plans-heading">
              <div className="dm-roles-head">
                <h2 id="demo-plans-heading">{t('demo.plans.title')}</h2>
                <p>{t('demo.plans.lede')}</p>
              </div>
              <div className="dm-plan-grid" role="radiogroup" aria-label={t('demo.plans.title')}>
                {SUBSCRIPTION_PLANS.map((plan) => {
                  const selected = plan.id === planId;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`landing-card dm-plan-card${selected ? ' dm-plan-card--selected' : ''}`}
                      onClick={() => setPlanId(plan.id)}
                    >
                      <div className="dm-plan-card__top">
                        <h3>{t(plan.nameKey as TranslationKey)}</h3>
                        {selected ? (
                          <span className="dm-plan-card__badge">{t('demo.plan.selected')}</span>
                        ) : null}
                      </div>
                      <p className="dm-plan-card__price">
                        {plan.monthlyEtb.toLocaleString()} ETB
                        <span className="dm-plan-card__cycle">
                          /{t('subscription.cycle.monthly')}
                        </span>
                      </p>
                      <p>{t(plan.taglineKey as TranslationKey)}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="demo-roles-heading">
              <div className="dm-roles-head">
                <h2 id="demo-roles-heading">{t('demo.roles.title')}</h2>
                <p>{t('demo.roles.lede')}</p>
              </div>
              <div className="dm-role-grid">
                {DEMO_ROLES.map(({ role, labelKey, descKey, badge, icon, platformOwner }) => (
                  <article key={labelKey} className="landing-card dm-role-card">
                    <div className="dm-role-card__top">
                      <span className="dm-role-card__icon">{icon}</span>
                      <span className="dm-role-card__tag">{badge}</span>
                    </div>
                    <h3>{t(labelKey)}</h3>
                    <p>{t(descKey)}</p>
                    <div className="dm-role-card__cta">
                      <Button variant="primary" onClick={() => enter(role, platformOwner)}>
                        {t('demo.enter')}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <p className="dm-alternatives">
              {t('demo.alternative')}{' '}
              <Link to="/register" onClick={handleRegisterClick}>
                {t('demo.onboarding')}
              </Link>
              {' · '}
              <Link to="/login" onClick={handleSignInClick}>
                {t('demo.signin')}
              </Link>
            </p>
          </>
        ) : (
          <>
            <section className="dm-hero">
              <p className="dm-eyebrow">{t('landing.hero.eyebrow')}</p>
              <h1>{t('demo.title')}</h1>
              <p className="dm-lede">{t('demo.lede')}</p>
            </section>

            <section className="dm-notice">
              <div className="dm-notice__head">
                <span className="dm-notice__icon" aria-hidden="true">
                  <svg {...ICON_PROPS}>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 8v4M12 16h.01" />
                  </svg>
                </span>
                <h2>{t('demo.notice.title')}</h2>
              </div>
              <ul className="dm-notice-list">
                <li>{t('demo.notice.local')}</li>
                <li>{t('demo.notice.simulated')}</li>
                <li>{t('demo.notice.payments')}</li>
                <li>{t('demo.notice.roles')}</li>
              </ul>
            </section>

            <section aria-labelledby="demo-plans-heading">
              <div className="dm-roles-head">
                <h2 id="demo-plans-heading">{t('demo.plans.title')}</h2>
                <p>{t('demo.plans.lede')}</p>
              </div>
              <div className="dm-plan-grid" role="radiogroup" aria-label={t('demo.plans.title')}>
                {SUBSCRIPTION_PLANS.map((plan) => {
                  const selected = plan.id === planId;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`landing-card dm-plan-card${selected ? ' dm-plan-card--selected' : ''}`}
                      onClick={() => setPlanId(plan.id)}
                    >
                      <div className="dm-plan-card__top">
                        <h3>{t(plan.nameKey as TranslationKey)}</h3>
                        {selected ? (
                          <span className="dm-plan-card__badge">{t('demo.plan.selected')}</span>
                        ) : null}
                      </div>
                      <p className="dm-plan-card__price">
                        {plan.monthlyEtb.toLocaleString()} ETB
                        <span className="dm-plan-card__cycle">
                          /{t('subscription.cycle.monthly')}
                        </span>
                      </p>
                      <p>{t(plan.taglineKey as TranslationKey)}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="demo-roles-heading">
              <div className="dm-roles-head">
                <h2 id="demo-roles-heading">{t('demo.roles.title')}</h2>
                <p>{t('demo.roles.lede')}</p>
              </div>
              <div className="dm-role-grid">
                {DEMO_ROLES.map(({ role, labelKey, descKey, badge, icon, platformOwner }) => (
                  <article key={labelKey} className="landing-card dm-role-card">
                    <div className="dm-role-card__top">
                      <span className="dm-role-card__icon">{icon}</span>
                      <span className="dm-role-card__tag">{badge}</span>
                    </div>
                    <h3>{t(labelKey)}</h3>
                    <p>{t(descKey)}</p>
                    <div className="dm-role-card__cta">
                      <Button variant="primary" onClick={() => enter(role, platformOwner)}>
                        {t('demo.enter')}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <p className="dm-alternatives">
              {t('demo.alternative')}{' '}
              <Link to="/register" onClick={handleRegisterClick}>
                {t('demo.onboarding')}
              </Link>
              {' · '}
              <Link to="/login" onClick={handleSignInClick}>
                {t('demo.signin')}
              </Link>
            </p>
          </>
        )}
      </main>
    </div>
  );
}

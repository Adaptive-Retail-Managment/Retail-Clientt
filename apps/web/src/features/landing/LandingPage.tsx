import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';
import type { TranslationKey } from '../../lib/i18n/en';
import { BrandMark } from '../../components/BrandMark';
import { DesktopDownload } from '../../components/DesktopDownload';
import './landing.css';

const INDUSTRIES: { id: string; colorVar: string }[] = [
  { id: 'grocery', colorVar: 'var(--industry-grocery)' },
  { id: 'fashion', colorVar: 'var(--industry-fashion)' },
  { id: 'pharmacy', colorVar: 'var(--industry-pharmacy)' },
  { id: 'cosmetics', colorVar: 'var(--industry-cosmetics)' },
];

const ICON_PROPS = {
  width: 26,
  height: 26,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

/** Line icons for the four retail industries. */
const INDUSTRY_ICONS: Record<string, ReactNode> = {
  grocery: (
    <svg {...ICON_PROPS}>
      <path d="M5 9h14l-1.2 10.2a1.8 1.8 0 0 1-1.8 1.6H8a1.8 1.8 0 0 1-1.8-1.6L5 9Z" />
      <path d="M8.5 9 12 4l3.5 5" />
      <path d="M9.5 13v4M14.5 13v4" />
    </svg>
  ),
  fashion: (
    <svg {...ICON_PROPS}>
      <path d="M9 4 4 7.5 6 11l2-1v10h8V10l2 1 2-3.5L15 4a3 3 0 0 1-6 0Z" />
    </svg>
  ),
  pharmacy: (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="7" width="17" height="13" rx="2.5" />
      <path d="M12 10.5v6M9 13.5h6" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
    </svg>
  ),
  cosmetics: (
    <svg {...ICON_PROPS}>
      <path d="M12 3.5 13.7 8l4.8.5-3.6 3.2 1 4.7L12 14l-4.2 2.4 1-4.7L5.2 8.5 10 8 12 3.5Z" />
    </svg>
  ),
};

interface CoreFeature {
  titleKey: TranslationKey;
  descKey: TranslationKey;
  icon: ReactNode;
}

const CORE_FEATURES: CoreFeature[] = [
  {
    titleKey: 'landing.features.pos.title',
    descKey: 'landing.features.pos.desc',
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M8 21h8M12 18v3" />
      </svg>
    ),
  },
  {
    titleKey: 'landing.features.inventory.title',
    descKey: 'landing.features.inventory.desc',
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
        <path d="M3 8l9 5 9-5" />
        <path d="M12 13v8" />
      </svg>
    ),
  },
  {
    titleKey: 'landing.features.purchasing.title',
    descKey: 'landing.features.purchasing.desc',
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="9" cy="20" r="1.6" />
        <circle cx="18" cy="20" r="1.6" />
        <path d="M2 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 7H6" />
      </svg>
    ),
  },
  {
    titleKey: 'landing.features.reports.title',
    descKey: 'landing.features.reports.desc',
    icon: (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 3v18h18" />
        <path d="M7 15v3M12 10v8M17 6v12" />
      </svg>
    ),
  },
];

const PLANS = ['starter', 'growth', 'enterprise'] as const;

const NAV_LINKS: { href: string; labelKey: TranslationKey }[] = [
  { href: '#features', labelKey: 'landing.nav.product' },
  { href: '#industries', labelKey: 'landing.nav.solutions' },
  { href: '#pricing', labelKey: 'landing.nav.pricing' },
];

/**
 * Public marketing/landing page at `/`. Deliberately minimal: hero, four core
 * features, four industry solutions, compact pricing and a final CTA. Planned
 * capabilities stay out of the spotlight; pricing remains illustrative.
 */
export function LandingPage() {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-header__inner">
          <Link to="/" className="landing-brand" aria-label={t('app.name')}>
            <span className="landing-brand__logo" aria-hidden="true">
              <BrandMark />
            </span>
            <span className="landing-brand__name">{t('app.name')}</span>
          </Link>

          <button
            type="button"
            className="landing-header__burger"
            aria-expanded={menuOpen}
            aria-label={t('shell.nav.toggle')}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span aria-hidden="true">☰</span>
          </button>

          <nav
            className={`landing-nav${menuOpen ? ' landing-nav--open' : ''}`}
            aria-label={t('landing.nav.home')}
          >
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)}>
                {t(l.labelKey)}
              </a>
            ))}
            <Link to="/login" onClick={() => setMenuOpen(false)}>
              {t('landing.nav.signIn')}
            </Link>
            <Link to="/demo" className="landing-nav__cta" onClick={() => setMenuOpen(false)}>
              {t('landing.nav.getStarted')}
            </Link>
          </nav>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="landing-hero">
          <div className="landing-hero__inner">
            <div className="landing-hero__grid">
              <div className="landing-hero__copy">
                <p className="eyebrow">{t('landing.hero.eyebrow')}</p>
                <h1>{t('landing.hero.title')}</h1>
                <p className="lede">{t('landing.hero.lede')}</p>
                <div className="landing-hero__actions">
                  <Link to="/demo" className="btn btn--primary">
                    {t('landing.hero.primary')}
                  </Link>
                  <a href="#features" className="btn btn--secondary">
                    {t('landing.hero.secondary')}
                  </a>
                </div>
              </div>

              {/* Layered geometric composition: four industry panels in
                  overlapping hexagon/rounded frames around the product mock. */}
              <div className="landing-hero__preview" aria-hidden="true">
                <div className="landing-hero__composition">
                  {INDUSTRIES.map((ind, i) => (
                    <span
                      key={ind.id}
                      className={`geo-tile geo-tile--${i}`}
                      style={{ '--industry-accent': ind.colorVar } as React.CSSProperties}
                    >
                      {INDUSTRY_ICONS[ind.id]}
                    </span>
                  ))}
                  <span className="geo-outline geo-outline--ring" />
                  <span className="geo-outline geo-outline--diamond" />
                  <div className="landing-mock">
                    <div className="landing-mock__bar">
                      <span className="landing-mock__dot" />
                      <span className="landing-mock__dot" />
                      <span className="landing-mock__dot" />
                      <span className="landing-mock__url">app.adaptive-retail.local</span>
                    </div>
                    <div className="landing-mock__body">
                      <div className="landing-mock__side">
                        <span className="landing-mock__logo">
                          <BrandMark />
                        </span>
                        {[0, 1, 2, 3].map((i) => (
                          <span key={i} className="landing-mock__navitem" />
                        ))}
                      </div>
                      <div className="landing-mock__main">
                        <div className="landing-mock__kpis">
                          {[0, 1, 2].map((i) => (
                            <div key={i} className="landing-mock__kpi">
                              <span className="landing-mock__kpi-label" />
                              <span className="landing-mock__kpi-value" />
                              <svg viewBox="0 0 120 36" preserveAspectRatio="none">
                                <polyline
                                  points={
                                    i === 0
                                      ? '0,28 20,22 40,26 60,14 80,18 100,8 120,12'
                                      : i === 1
                                        ? '0,30 20,26 40,20 60,24 80,14 100,18 120,10'
                                        : '0,26 20,30 40,18 60,22 80,12 100,16 120,6'
                                  }
                                  fill="none"
                                  stroke={i === 1 ? 'var(--brand-teal)' : 'var(--brand-evergreen)'}
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </div>
                          ))}
                        </div>
                        <div className="landing-mock__panel">
                          <span className="landing-mock__panel-title" />
                          {[0, 1, 2, 3].map((i) => (
                            <span key={i} className="landing-mock__row">
                              <span className="landing-mock__row-dot" />
                              <span className="landing-mock__row-bar" />
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core features */}
        <section id="features" className="landing-section">
          <div className="landing-section__inner">
            <h2>{t('landing.features.title')}</h2>
            <p className="lede">{t('landing.features.lede')}</p>
            <div className="landing-grid landing-grid--4">
              {CORE_FEATURES.map((f) => (
                <article key={f.titleKey} className="landing-card">
                  <div className="landing-card__icon">{f.icon}</div>
                  <h3>{t(f.titleKey)}</h3>
                  <p>{t(f.descKey)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Industry solutions */}
        <section id="industries" className="landing-section landing-section--alt">
          <div className="landing-section__inner">
            <h2>{t('landing.industries.title')}</h2>
            <p className="lede">{t('landing.industries.lede')}</p>
            <div className="landing-grid landing-grid--4">
              {INDUSTRIES.map((ind) => (
                <article
                  key={ind.id}
                  className="landing-card landing-card--industry"
                  style={{ '--industry-accent': ind.colorVar } as React.CSSProperties}
                >
                  <span className="landing-industry-art" aria-hidden="true">
                    {INDUSTRY_ICONS[ind.id]}
                  </span>
                  <h3>{t(`onboarding.industry.${ind.id}.name` as TranslationKey)}</h3>
                  <p>{t(`landing.industry.${ind.id}.workflow` as TranslationKey)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing — concise illustrative plans */}
        <section id="pricing" className="landing-section">
          <div className="landing-section__inner">
            <h2>{t('landing.pricing.title')}</h2>
            <p className="lede">{t('landing.pricing.lede')}</p>
            <div className="landing-grid landing-grid--3">
              {PLANS.map((plan) => (
                <article key={plan} className="landing-card landing-card--plan">
                  <h3>{t(`landing.plan.${plan}.name` as TranslationKey)}</h3>
                  <p className="landing-plan__price">
                    {t(`landing.plan.${plan}.price` as TranslationKey)}
                  </p>
                  <p>{t(`landing.plan.${plan}.features` as TranslationKey)}</p>
                </article>
              ))}
            </div>
            <p className="landing-note">{t('landing.pricing.disclaimer')}</p>
          </div>
        </section>

        {/* Desktop app download */}
        <DesktopDownload variant="section" />

        {/* Final CTA */}
        <section className="landing-cta">
          <div className="landing-cta__inner">
            <h2>{t('landing.cta.title')}</h2>
            <p>{t('landing.cta.body')}</p>
            <Link to="/demo" className="btn btn--primary landing-cta__btn">
              {t('landing.nav.getStarted')}
            </Link>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer__inner">
          <div>
            <strong>{t('app.name')}</strong>
            <p>{t('landing.footer.tagline')}</p>
          </div>
          <nav aria-label={t('landing.footer.status')}>
            <a href="#features">{t('landing.nav.product')}</a>
            <a href="#industries">{t('landing.nav.solutions')}</a>
            <a href="#pricing">{t('landing.nav.pricing')}</a>
            <Link to="/status">{t('landing.footer.status')}</Link>
            <Link to="/login">{t('landing.nav.signIn')}</Link>
          </nav>
          <p className="landing-footer__demo">{t('landing.footer.demo')}</p>
        </div>
      </footer>
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';
import type { TranslationKey } from '../../lib/i18n/en';
import { Badge } from '../../components/ui';
import './landing.css';

const INDUSTRIES: { id: string; colorVar: string }[] = [
  { id: 'grocery', colorVar: 'var(--industry-grocery)' },
  { id: 'fashion', colorVar: 'var(--industry-fashion)' },
  { id: 'pharmacy', colorVar: 'var(--industry-pharmacy)' },
  { id: 'cosmetics', colorVar: 'var(--industry-cosmetics)' },
];

interface FeatureItem {
  titleKey: TranslationKey;
  descKey: TranslationKey;
  statusKey: TranslationKey;
  available: boolean;
}

const FEATURES: FeatureItem[] = [
  {
    titleKey: 'landing.features.catalog.title',
    descKey: 'landing.features.catalog.desc',
    statusKey: 'landing.features.catalog.status',
    available: true,
  },
  {
    titleKey: 'landing.features.inventory.title',
    descKey: 'landing.features.inventory.desc',
    statusKey: 'landing.features.inventory.status',
    available: true,
  },
  {
    titleKey: 'landing.features.pos.title',
    descKey: 'landing.features.pos.desc',
    statusKey: 'landing.features.pos.status',
    available: true,
  },
  {
    titleKey: 'landing.features.offline.title',
    descKey: 'landing.features.offline.desc',
    statusKey: 'landing.features.offline.status',
    available: true,
  },
  {
    titleKey: 'landing.features.purchasing.title',
    descKey: 'landing.features.purchasing.desc',
    statusKey: 'landing.features.purchasing.status',
    available: true,
  },
  {
    titleKey: 'landing.features.multibranch.title',
    descKey: 'landing.features.multibranch.desc',
    statusKey: 'landing.features.multibranch.status',
    available: true,
  },
  {
    titleKey: 'landing.features.roles.title',
    descKey: 'landing.features.roles.desc',
    statusKey: 'landing.features.roles.status',
    available: true,
  },
  {
    titleKey: 'landing.features.reports.title',
    descKey: 'landing.features.reports.desc',
    statusKey: 'landing.features.reports.status',
    available: false,
  },
  {
    titleKey: 'landing.features.ai.title',
    descKey: 'landing.features.ai.desc',
    statusKey: 'landing.features.ai.status',
    available: false,
  },
  {
    titleKey: 'landing.features.subscription.title',
    descKey: 'landing.features.subscription.desc',
    statusKey: 'landing.features.subscription.status',
    available: false,
  },
];

const HOW_STEPS: TranslationKey[] = [
  'landing.how.1.title',
  'landing.how.2.title',
  'landing.how.3.title',
  'landing.how.4.title',
  'landing.how.5.title',
  'landing.how.6.title',
  'landing.how.7.title',
];

const HOW_DESCS: TranslationKey[] = [
  'landing.how.1.desc',
  'landing.how.2.desc',
  'landing.how.3.desc',
  'landing.how.4.desc',
  'landing.how.5.desc',
  'landing.how.6.desc',
  'landing.how.7.desc',
];

const PREVIEW_MODULES: { nameKey: TranslationKey; descKey: TranslationKey; available: boolean }[] =
  [
    {
      nameKey: 'nav.overview',
      descKey: 'landing.module.overview.desc',
      available: true,
    },
    { nameKey: 'nav.products', descKey: 'landing.features.catalog.desc', available: true },
    { nameKey: 'nav.inventory', descKey: 'landing.features.inventory.desc', available: true },
    { nameKey: 'nav.pos', descKey: 'landing.features.pos.desc', available: true },
    { nameKey: 'nav.sales', descKey: 'landing.features.pos.desc', available: true },
    { nameKey: 'nav.purchasing', descKey: 'landing.features.purchasing.desc', available: true },
    { nameKey: 'nav.reports', descKey: 'landing.features.reports.desc', available: false },
    { nameKey: 'nav.aiInsights', descKey: 'landing.features.ai.desc', available: false },
  ];

const PLANS = ['starter', 'growth', 'enterprise'] as const;

const FAQS = [1, 2, 3, 4, 5] as const;

const NAV_LINKS: { href: string; labelKey: TranslationKey }[] = [
  { href: '#features', labelKey: 'landing.nav.features' },
  { href: '#industries', labelKey: 'landing.nav.industries' },
  { href: '#how', labelKey: 'landing.nav.how' },
  { href: '#pricing', labelKey: 'landing.nav.pricing' },
  { href: '#about', labelKey: 'landing.nav.about' },
];

/**
 * Public marketing/landing page at `/`. Everything here is honest about the
 * demo state: available modules are labelled, planned ones are marked, and
 * pricing is explicitly illustrative. No fabricated metrics or testimonials.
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
              AR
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
            <a href="#top" onClick={() => setMenuOpen(false)}>
              {t('landing.nav.home')}
            </a>
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)}>
                {t(l.labelKey)}
              </a>
            ))}
            <Link to="/login" onClick={() => setMenuOpen(false)}>
              {t('landing.nav.signIn')}
            </Link>
            <Link to="/demo" className="landing-nav__cta" onClick={() => setMenuOpen(false)}>
              {t('landing.nav.demo')}
            </Link>
          </nav>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="landing-hero">
          <div className="landing-hero__inner">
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
            <p className="landing-hero__note">
              <Badge tone="info">{t('landing.demoStrip.title')}</Badge>{' '}
              {t('landing.demoStrip.body')}
            </p>
          </div>
        </section>

        {/* Industries */}
        <section id="industries" className="landing-section">
          <div className="landing-section__inner">
            <h2>{t('landing.industries.title')}</h2>
            <p className="lede">{t('landing.industries.lede')}</p>
            <div className="landing-grid landing-grid--4">
              {INDUSTRIES.map((ind) => (
                <article
                  key={ind.id}
                  className="landing-card"
                  style={{ '--industry-accent': ind.colorVar } as React.CSSProperties}
                >
                  <h3>{t(`onboarding.industry.${ind.id}.name` as TranslationKey)}</h3>
                  <p>{t(`landing.industry.${ind.id}.workflow` as TranslationKey)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="landing-section landing-section--alt">
          <div className="landing-section__inner">
            <h2>{t('landing.features.title')}</h2>
            <p className="lede">{t('landing.features.lede')}</p>
            <div className="landing-grid landing-grid--3">
              {FEATURES.map((f) => (
                <article key={f.titleKey} className="landing-card">
                  <div className="landing-card__head">
                    <h3>{t(f.titleKey)}</h3>
                    <Badge tone={f.available ? 'success' : 'warning'}>{t(f.statusKey)}</Badge>
                  </div>
                  <p>{t(f.descKey)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="landing-section">
          <div className="landing-section__inner">
            <h2>{t('landing.how.title')}</h2>
            <p className="lede">{t('landing.how.lede')}</p>
            <ol className="landing-steps">
              {HOW_STEPS.map((titleKey, i) => (
                <li key={titleKey} className="landing-steps__item">
                  <span className="landing-steps__num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div>
                    <h3>{t(titleKey)}</h3>
                    <p>{t(HOW_DESCS[i]!)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Product preview — honest module strip */}
        <section className="landing-section landing-section--alt">
          <div className="landing-section__inner">
            <h2>{t('landing.preview.title')}</h2>
            <p className="lede">{t('landing.preview.lede')}</p>
            <div className="landing-preview">
              {PREVIEW_MODULES.map((m) => (
                <div key={m.nameKey} className="landing-preview__card">
                  <div className="landing-preview__head">
                    <strong>{t(m.nameKey)}</strong>
                    <Badge tone={m.available ? 'success' : 'warning'}>
                      {t(m.available ? 'landing.preview.available' : 'landing.preview.planned')}
                    </Badge>
                  </div>
                  <p>{t(m.descKey)}</p>
                </div>
              ))}
            </div>
            <p>
              <Link to="/demo" className="btn btn--primary">
                {t('landing.hero.primary')}
              </Link>
            </p>
          </div>
        </section>

        {/* Pricing — illustrative */}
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

        {/* About + FAQ */}
        <section id="about" className="landing-section landing-section--alt">
          <div className="landing-section__inner">
            <h2>{t('landing.about.title')}</h2>
            <p className="lede">{t('landing.about.body')}</p>
            <h2 className="landing-faq__title">{t('landing.faq.title')}</h2>
            <div className="landing-faq">
              {FAQS.map((n) => (
                <details key={n} className="landing-faq__item">
                  <summary>{t(`landing.faq.${n}.q` as TranslationKey)}</summary>
                  <p>{t(`landing.faq.${n}.a` as TranslationKey)}</p>
                </details>
              ))}
            </div>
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
            <Link to="/status">{t('landing.footer.status')}</Link>
            <Link to="/demo">{t('landing.nav.demo')}</Link>
            <Link to="/login">{t('landing.nav.signIn')}</Link>
          </nav>
          <p className="landing-footer__demo">{t('landing.footer.demo')}</p>
        </div>
      </footer>
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';
import {
  getServiceMode,
  isServiceModePinned,
  enterDemoMode,
  exitDemoMode,
} from '../../lib/service-mode';
import { BrandMark } from '../../components/BrandMark';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { ThemeToggle } from '../../components/ThemeToggle';
import { DesktopDownload } from '../../components/DesktopDownload';
import {
  SUBSCRIPTION_PLANS,
  priceFor,
  type BillingCycle,
} from '../subscription/api/subscription-plans';
import './landing.css';

function useReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, visible };
}

interface IndustryPanel {
  id: 'grocery' | 'fashion' | 'pharmacy' | 'cosmetics';
  index: string;
  title: string;
  description: string;
  capabilities: string[];
  accent: string;
  icon: ReactNode;
}

const ICON_PROPS = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const INDUSTRIES: IndustryPanel[] = [
  {
    id: 'grocery',
    index: '01',
    title: 'Grocery & Food',
    description:
      'High-volume checkout, perishable stock tracking, and fast supplier replenishment across aisles.',
    capabilities: [
      'Barcode & weighted-item POS',
      'Expiry & batch date alerts',
      'Fast daily reorder workflows',
    ],
    accent: '#C6D85B',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M5 9h14l-1.2 10.2a1.8 1.8 0 0 1-1.8 1.6H8a1.8 1.8 0 0 1-1.8-1.6L5 9Z" />
        <path d="M8.5 9 12 4l3.5 5" />
      </svg>
    ),
  },
  {
    id: 'fashion',
    index: '02',
    title: 'Fashion & Clothing',
    description:
      'Organize seasonal collections by size, color, and style while balancing stock across branches.',
    capabilities: [
      'Size, color & variant matrices',
      'Inter-branch stock transfers',
      'Seasonal sell-through reports',
    ],
    accent: '#B8A4CF',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M9 4 4 7.5 6 11l2-1v10h8V10l2 1 2-3.5L15 4a3 3 0 0 1-6 0Z" />
      </svg>
    ),
  },
  {
    id: 'pharmacy',
    index: '03',
    title: 'Pharmacy & Medicine',
    description:
      'Strict batch traceability, expiry monitoring, and role-controlled dispensing for healthcare retail.',
    capabilities: [
      'Lot & expiry-first tracking',
      'Controlled role permissions',
      'Supplier & purchase audit trail',
    ],
    accent: '#FF684A',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3.5" y="7" width="17" height="13" rx="2.5" />
        <path d="M12 10.5v6M9 13.5h6" />
      </svg>
    ),
  },
  {
    id: 'cosmetics',
    index: '04',
    title: 'Cosmetics & Beauty',
    description:
      'Manage shade catalogs, brand lines, and high-margin SKU performance with clarity.',
    capabilities: [
      'Brand & shade catalog structure',
      'Low-stock & slow-mover alerts',
      'Margin & category analytics',
    ],
    accent: '#F4EBDD',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 3.5 13.7 8l4.8.5-3.6 3.2 1 4.7L12 14l-4.2 2.4 1-4.7L5.2 8.5 10 8 12 3.5Z" />
      </svg>
    ),
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Create your business',
    description: 'Set up your account and business.',
  },
  {
    number: '02',
    title: 'Organize your operations',
    description: 'Configure your products, branches, and team.',
  },
  {
    number: '03',
    title: 'Manage with clarity',
    description: 'Monitor sales, inventory, and business performance.',
  },
];

const PLAN_LABELS: Record<string, { name: string; tagline: string }> = {
  starter: {
    name: 'Starter',
    tagline: 'For single-branch retail shops getting organized.',
  },
  growth: {
    name: 'Growth',
    tagline: 'For growing businesses operating multiple branches.',
  },
  business: {
    name: 'Business',
    tagline: 'For established retailers needing full visibility and AI insights.',
  },
};

export function LandingPage() {
  const { locale, t } = useTranslation();
  const isAm = locale === 'am';
  const apiMode = getServiceMode() === 'api';
  const pinned = isServiceModePinned();
  const getStartedTo = apiMode || !pinned ? '/register' : '/demo';

  const handleSignInClick = (e: React.MouseEvent) => {
    if (!apiMode && !pinned) {
      e.preventDefault();
      exitDemoMode();
    }
  };

  const handleGetStartedClick = (e: React.MouseEvent) => {
    if (!apiMode && !pinned) {
      e.preventDefault();
      exitDemoMode(() => window.location.assign('/register'));
    }
  };

  const handleExploreDemoClick = (e: React.MouseEvent) => {
    if (apiMode && !pinned) {
      e.preventDefault();
      enterDemoMode();
    }
  };

  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');

  const industriesReveal = useReveal();
  const capabilitiesReveal = useReveal();
  const aiReveal = useReveal();
  const stepsReveal = useReveal();
  const pricingReveal = useReveal();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="ed-landing">
      {/* Navigation */}
      <header className={`ed-nav-wrap ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="ed-container ed-nav">
          <Link to="/" className="ed-brand" aria-label="MODERN-MANAGE">
            <span className="ed-brand-mark" aria-hidden="true">
              <BrandMark />
            </span>
            <span className="ed-brand-name">MODERN-MANAGE</span>
          </Link>

          <nav className="ed-nav-links" aria-label="Primary navigation">
            <a href="#product">{isAm ? 'ምርት' : 'Product'}</a>
            <a href="#industries">{isAm ? 'ዘርፎች' : 'Industries'}</a>
            <a href="#capabilities">{isAm ? 'ባህሪያት' : 'Features'}</a>
            <a href="#how-it-works">{isAm ? 'አሰራር' : 'How It Works'}</a>
            <a href="#pricing">{isAm ? 'ዋጋ' : 'Pricing'}</a>
          </nav>

          <div className="ed-nav-actions">
            <ThemeToggle onDark />
            <LanguageSwitcher onDark />
            <Link to="/login" className="ed-btn ed-btn--ghost" onClick={handleSignInClick}>
              {t('landing.nav.signIn')}
            </Link>
            <Link
              to={getStartedTo}
              className="ed-btn ed-btn--coral"
              onClick={handleGetStartedClick}
            >
              {isAm ? 'ይጀምሩ' : 'Get Started'}
            </Link>
          </div>

          <button
            type="button"
            className="ed-mobile-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="ed-mobile-menu"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              {mobileMenuOpen ? (
                <path d="M18 6 6 18M6 6l12 12" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>

        {mobileMenuOpen && (
          <div id="ed-mobile-menu" className="ed-mobile-menu">
            <nav className="ed-mobile-links" aria-label="Mobile navigation">
              <a href="#product" onClick={() => setMobileMenuOpen(false)}>
                Product
              </a>
              <a href="#industries" onClick={() => setMobileMenuOpen(false)}>
                Industries
              </a>
              <a href="#capabilities" onClick={() => setMobileMenuOpen(false)}>
                Features
              </a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>
                How It Works
              </a>
              <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>
                Pricing
              </a>
            </nav>
            <div className="ed-mobile-actions">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <LanguageSwitcher />
                <ThemeToggle />
              </div>
              <div className="ed-mobile-ctas">
                <Link
                  to="/login"
                  className="ed-btn ed-btn--outline"
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    handleSignInClick(e);
                  }}
                >
                  {t('landing.nav.signIn')}
                </Link>
                <Link
                  to={getStartedTo}
                  className="ed-btn ed-btn--coral"
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    handleGetStartedClick(e);
                  }}
                >
                  Get Started
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* Hero Section */}
        <section className="ed-hero" id="product">
          <div className="ed-container ed-hero-grid">
            <div className="ed-hero-copy">
              <h1 className="ed-hero-title ed-anim-2">
                {isAm ? 'በተሻለ ያስተዳድሩ። በብልሃት ያድጉ።' : 'Manage Better. Grow Smarter.'}
              </h1>
              <p className="ed-hero-lede ed-anim-3">
                {isAm
                  ? 'ምርቶችዎን፣ ክምችትዎን፣ ሽያጭዎን እና ቅርንጫፎችዎን ከአንድ ብልህ መድረክ ያስተዳድሩ — የችርቻሮ ንግድዎን ሁሉንም ክፍሎች አንድ ላይ ያመጣል።'
                  : 'One intelligent platform to manage your products, inventory, sales, and branches — bringing every part of your retail business together.'}
              </p>
              <div className="ed-hero-ctas ed-anim-4">
                <Link
                  to={getStartedTo}
                  className="ed-btn ed-btn--coral ed-btn--lg"
                  onClick={handleGetStartedClick}
                >
                  {isAm ? 'በብልሃት ማስተዳደር ይጀምሩ' : 'Start Managing Smarter'}
                </Link>
                <Link
                  to="/demo"
                  className="ed-btn ed-btn--outline ed-btn--lg"
                  onClick={handleExploreDemoClick}
                >
                  {isAm ? 'መድረኩን ይሞክሩ' : 'Explore the Platform'}
                </Link>
              </div>
            </div>

            {/* 3D Floating Retail Products Composition */}
            <div className="ed-hero-stage ed-anim-5">
              <div className="ed-hero-visual-frame">
                <img
                  src="/hero-retail-3d.jpg"
                  alt="3D composition of grocery, fashion, pharmacy, and cosmetics products floating above a retail shopping bag"
                  className="ed-hero-3d-img"
                  loading="eager"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Industry Experience */}
        <section
          ref={industriesReveal.ref}
          className={`ed-section ed-section--plum ed-reveal ${industriesReveal.visible ? 'is-visible' : ''}`}
          id="industries"
        >
          <div className="ed-container">
            <div className="ed-section-head ed-section-head--light">
              <span className="ed-kicker ed-kicker--lime">
                {isAm ? 'አራት የተለያዩ ዘርፎች' : 'Four Distinct Worlds'}
              </span>
              <h2>
                {isAm ? 'አንድ መድረክ። አራት የንግድ መንገዶች።' : 'One platform. Four ways to do business.'}
              </h2>
            </div>

            <div className="ed-industry-gallery">
              {INDUSTRIES.map((ind) => (
                <article key={ind.id} className="ed-industry-panel">
                  <div className="ed-industry-top">
                    <span className="ed-industry-num">{ind.index}</span>
                    <span className="ed-industry-icon" style={{ color: ind.accent }}>
                      {ind.icon}
                    </span>
                  </div>
                  <h3>{ind.title}</h3>
                  <p>{ind.description}</p>
                  <ul>
                    {ind.capabilities.map((cap) => (
                      <li key={cap}>{cap}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Product Capabilities */}
        <section
          ref={capabilitiesReveal.ref}
          className={`ed-section ed-reveal ${capabilitiesReveal.visible ? 'is-visible' : ''}`}
          id="capabilities"
        >
          <div className="ed-container">
            <div className="ed-section-head">
              <span className="ed-kicker">{isAm ? 'የምርት ችሎታዎች' : 'Product Capabilities'}</span>
              <h2>
                {isAm
                  ? 'ሁሉም የተገናኘ። ምንም ውስብስብነት የሌለው።'
                  : 'Everything connected. Nothing complicated.'}
              </h2>
            </div>

            <div className="ed-bento ed-bento--simple">
              <article className="ed-bento-card">
                <h3>{isAm ? 'የክምችት አስተዳደር' : 'Inventory Management'}</h3>
                <p>
                  {isAm
                    ? 'ክምችት፣ እንቅስቃሴ እና የጊዜ ማብቂያ ክትትል።'
                    : 'Real-time stock, transfers, and expiry.'}
                </p>
              </article>

              <article className="ed-bento-card">
                <h3>{isAm ? 'የሽያጭ ቦታ (POS)' : 'Point of Sale'}</h3>
                <p>{isAm ? 'ፈጣን ሽያጭ፣ ያለ ኢንተርኔትም ይሰራል።' : 'Fast checkout, even offline.'}</p>
              </article>

              <article className="ed-bento-card">
                <h3>{isAm ? 'የምርት ካታሎግ' : 'Product Catalogue'}</h3>
                <p>{isAm ? 'ምድቦች፣ ዋጋዎች እና የምርት ዝርዝሮች።' : 'Structured SKUs and variants.'}</p>
              </article>

              <article className="ed-bento-card">
                <h3>{isAm ? 'ብዙ ቅርንጫፎች' : 'Multi-Branch'}</h3>
                <p>{isAm ? 'ሁሉንም ቅርንጫፎች ከአንድ ቦታ ያስተዳድሩ።' : 'Unified multi-store operations.'}</p>
              </article>

              <article className="ed-bento-card">
                <h3>{isAm ? 'የግዢ ትዕዛዞች' : 'Purchase Orders'}</h3>
                <p>{isAm ? 'አቅራቢዎች እና የእቃ መቀበያ።' : 'Suppliers and stock receiving.'}</p>
              </article>

              <article className="ed-bento-card">
                <h3>{isAm ? 'የሽያጭ ሪፖርቶች' : 'Sales Reports'}</h3>
                <p>{isAm ? 'ገቢ እና የቅርንጫፍ አፈጻጸም ትንተና።' : 'Revenue and branch analytics.'}</p>
              </article>

              <article className="ed-bento-card">
                <h3>{isAm ? 'የተጠቃሚ ሚናዎች' : 'Role-Based Access'}</h3>
                <p>{isAm ? 'ለባለቤት፣ ስራ አስኪያጅ እና ካሽየር።' : 'Owner, manager, and cashier controls.'}</p>
              </article>
            </div>
          </div>
        </section>

        {/* AI Intelligence Section */}
        <section
          ref={aiReveal.ref}
          className={`ed-section ed-section--plum ed-reveal ${aiReveal.visible ? 'is-visible' : ''}`}
        >
          <div className="ed-container ed-ai-grid">
            <div>
              <span className="ed-kicker ed-kicker--lavender">
                {isAm ? 'አማካሪ ብልህነት' : 'Advisory Intelligence'}
              </span>
              <h2 className="ed-ai-title">
                {isAm ? 'ንግድዎ ቀጥሎ ምን እንደሚያስፈልገው ይመልከቱ።' : 'See what your business needs next.'}
              </h2>
              <p className="ed-ai-lede">
                {isAm
                  ? 'የዕለት ተዕለት የችርቻሮ መረጃዎችን ወደ ግልጽ ውሳኔዎች ይቀይሩ።'
                  : 'Turn everyday retail data into clearer decisions with intelligent forecasting and actionable business insights.'}
              </p>
              <div className="ed-ai-guardrail">
                <strong>{isAm ? 'ለምክር ብቻ:' : 'Advisory only:'}</strong>{' '}
                {isAm
                  ? 'AI የፍላጎት ትንበያዎችን፣ የክምችት ስጋት ማስጠንቀቂያዎችን እና የዳግም ማዘዣ ምክሮችን ይሰጣል። በራስ-ሰር ግዢ አይፈጽምም ወይም ዋጋ አይለውጥም።'
                  : 'AI provides demand forecasts, inventory risk alerts, sales trends, and replenishment recommendations. It never automatically purchases stock, changes prices, or transfers inventory.'}
              </div>
            </div>

            <div className="ed-forecast-card" aria-label="Illustrative demand forecast chart">
              <div className="ed-forecast-head">
                <span>7-Day Demand Forecast</span>
                <span className="ed-kicker--lime">Advisory</span>
              </div>
              <svg className="ed-forecast-svg" viewBox="0 0 320 120" aria-hidden="true">
                <path
                  d="M10,95 C60,85 90,65 140,70 C190,75 220,35 310,20"
                  fill="none"
                  stroke="#8AA9BE"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path
                  d="M10,95 C60,85 90,65 140,70 C190,75 220,35 310,20 L310,115 L10,115 Z"
                  fill="url(#edForecastGrad)"
                  opacity="0.22"
                />
                <defs>
                  <linearGradient id="edForecastGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8AA9BE" />
                    <stop offset="100%" stopColor="#0B1325" stopOpacity="0" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="ed-forecast-list">
                <div>
                  <span>{t('landing.mock.replenishment')}</span>
                  <strong>+45 units · Bole Main</strong>
                </div>
                <div>
                  <span>{t('landing.mock.expiryRisk')}</span>
                  <strong>3 batches in 14 days</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          ref={stepsReveal.ref}
          className={`ed-section ed-reveal ${stepsReveal.visible ? 'is-visible' : ''}`}
          id="how-it-works"
        >
          <div className="ed-container">
            <div className="ed-section-head">
              <span className="ed-kicker">{isAm ? 'አሰራር' : 'How It Works'}</span>
              <h2>
                {isAm
                  ? 'ወደ ግልጽ የችርቻሮ አስተዳደር ሶስት እርምጃዎች።'
                  : 'Three steps to calmer, clearer retail operations.'}
              </h2>
            </div>

            <div className="ed-steps">
              {STEPS.map((step) => (
                <article key={step.number} className="ed-step">
                  <span className="ed-step-num">{step.number}</span>
                  <h3>
                    {isAm
                      ? step.number === '01'
                        ? 'ንግድዎን ይፍጠሩ'
                        : step.number === '02'
                          ? 'ስራዎችዎን ያደራጁ'
                          : 'በግልጽነት ያስተዳድሩ'
                      : step.title}
                  </h3>
                  <p>
                    {isAm
                      ? step.number === '01'
                        ? 'መለያዎን እና ንግድዎን ያዋቅሩ።'
                        : step.number === '02'
                          ? 'ምርቶችዎን፣ ቅርንጫፎችዎን እና ቡድንዎን ያዘጋጁ።'
                          : 'ሽያጭን፣ ክምችትን እና የንግድ አፈጻጸምን ይከታተሉ።'
                      : step.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section
          ref={pricingReveal.ref}
          className={`ed-section ed-section--white ed-reveal ${pricingReveal.visible ? 'is-visible' : ''}`}
          id="pricing"
        >
          <div className="ed-container">
            <div className="ed-section-head">
              <span className="ed-kicker">{isAm ? 'ዋጋ' : 'Pricing'}</span>
              <h2>{isAm ? 'ግልጽ የብር (ETB) ዕቅዶች።' : 'Transparent plans in ETB.'}</h2>
              <div className="ed-billing-toggle" role="group" aria-label="Billing cycle">
                <button
                  type="button"
                  className={billingCycle === 'monthly' ? 'is-active' : ''}
                  onClick={() => setBillingCycle('monthly')}
                >
                  {isAm ? 'ወርሃዊ' : 'Monthly'}
                </button>
                <button
                  type="button"
                  className={billingCycle === 'yearly' ? 'is-active' : ''}
                  onClick={() => setBillingCycle('yearly')}
                >
                  {isAm ? 'ዓመታዊ' : 'Yearly'}
                </button>
              </div>
            </div>

            <div className="ed-pricing-grid">
              {SUBSCRIPTION_PLANS.map((plan) => {
                const label = PLAN_LABELS[plan.id] ?? { name: plan.id, tagline: '' };
                const amount = priceFor(plan, billingCycle);
                const featured = plan.id === 'growth';
                return (
                  <article
                    key={plan.id}
                    className={`ed-price-card ${featured ? 'is-featured' : ''}`}
                  >
                    <h3>{label.name}</h3>
                    <p className="ed-price-tag">{label.tagline}</p>
                    <div className="ed-price-val">
                      <span>{isAm ? 'ብር' : 'ETB'}</span>
                      <strong>{amount.toLocaleString()}</strong>
                      <small>
                        /{' '}
                        {billingCycle === 'yearly'
                          ? isAm
                            ? 'ዓመት'
                            : 'year'
                          : isAm
                            ? 'ወር'
                            : 'month'}
                      </small>
                    </div>
                    <p className="ed-price-limit">
                      {isAm
                        ? `እስከ ${plan.maxBranches} ${plan.maxBranches === 1 ? 'ቅርንጫፍ' : 'ቅርንጫፎች'}`
                        : `Up to ${plan.maxBranches} ${plan.maxBranches === 1 ? 'branch' : 'branches'}`}
                    </p>
                    <Link
                      to={getStartedTo}
                      className={`ed-btn ${featured ? 'ed-btn--coral' : 'ed-btn--outline'} ed-btn--full`}
                      onClick={handleGetStartedClick}
                    >
                      {isAm ? 'ይጀምሩ' : 'Get Started'}
                    </Link>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="ed-final">
          <div className="ed-container ed-final-inner">
            <h2>
              {isAm ? 'የንግድዎ ቀጣይ ምዕራፍ እዚህ ይጀምራል።' : 'Your next chapter in business starts here.'}
            </h2>
            <p>
              {isAm
                ? 'የችርቻሮ ስራዎችዎን አንድ ላይ ያምጡ እና የተሻለ የአስተዳደር መንገድ ይገንቡ።'
                : 'Bring your retail operations together and build a smarter way to manage.'}
            </p>
            <div className="ed-hero-ctas ed-hero-ctas--center">
              <Link
                to={getStartedTo}
                className="ed-btn ed-btn--coral ed-btn--lg"
                onClick={handleGetStartedClick}
              >
                {isAm ? 'ይጀምሩ' : 'Get Started'}
              </Link>
              <Link
                to="/demo"
                className="ed-btn ed-btn--ghost-light ed-btn--lg"
                onClick={handleExploreDemoClick}
              >
                {isAm ? 'ማሳያውን ይሞክሩ' : 'Explore Demo'}
              </Link>
            </div>
            <div className="ed-desktop-wrap">
              <DesktopDownload variant="section" />
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Footer */}
      <footer className="ed-footer">
        <div className="ed-container ed-footer-grid">
          <div>
            <Link to="/" className="ed-brand ed-brand--light">
              <span className="ed-brand-mark" aria-hidden="true">
                <BrandMark />
              </span>
              <span className="ed-brand-name">MODERN-MANAGE</span>
            </Link>
            <p className="ed-footer-line">Every business has a story. Make yours run smarter.</p>
          </div>
          <div className="ed-footer-col">
            <h4>Product</h4>
            <a href="#product">Overview</a>
            <a href="#capabilities">Features</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#pricing">Pricing</a>
          </div>
          <div className="ed-footer-col">
            <h4>Industries</h4>
            <a href="#industries">Grocery &amp; Food</a>
            <a href="#industries">Fashion &amp; Clothing</a>
            <a href="#industries">Pharmacy &amp; Medicine</a>
            <a href="#industries">Cosmetics &amp; Beauty</a>
          </div>
          <div className="ed-footer-col">
            <h4>Access</h4>
            <Link to="/login" onClick={handleSignInClick}>
              {t('landing.nav.signIn')}
            </Link>
            <Link to={getStartedTo} onClick={handleGetStartedClick}>
              Get Started
            </Link>
            <Link to="/demo" onClick={handleExploreDemoClick}>
              Explore Demo
            </Link>
            <Link to="/status">System status</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';
import type { TranslationKey } from '../../lib/i18n/en';
import { useSession, type AppRole } from '../../app/contexts/session';
import { Button } from '../../components/ui';
import '../landing/landing.css';

const DEMO_ROLES: {
  role: AppRole;
  labelKey: 'auth.demo.owner' | 'auth.demo.admin' | 'auth.demo.manager' | 'auth.demo.cashier';
  descKey: TranslationKey;
}[] = [
  {
    role: 'owner',
    labelKey: 'auth.demo.owner',
    descKey: 'demo.role.owner.desc',
  },
  {
    role: 'business_admin',
    labelKey: 'auth.demo.admin',
    descKey: 'demo.role.admin.desc',
  },
  {
    role: 'manager',
    labelKey: 'auth.demo.manager',
    descKey: 'demo.role.manager.desc',
  },
  {
    role: 'cashier',
    labelKey: 'auth.demo.cashier',
    descKey: 'demo.role.cashier.desc',
  },
];

/**
 * Public demo entry point. Explains honestly that this is a simulated
 * environment, then offers the same demo-role selection as /login so the
 * journey Landing → Demo → Workspace has no dead ends.
 */
export function DemoEntryPage() {
  const { t } = useTranslation();
  const { signInDemo } = useSession();
  const navigate = useNavigate();

  const enter = (role: AppRole) => {
    signInDemo(role);
    navigate(role === 'cashier' ? '/pos' : '/app', { replace: true });
  };

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-header__inner">
          <Link to="/" className="landing-brand">
            <span className="landing-brand__logo" aria-hidden="true">
              AR
            </span>
            <span className="landing-brand__name">{t('app.name')}</span>
          </Link>
          <nav className="landing-nav" aria-label={t('demo.title')}>
            <Link to="/">{t('demo.backHome')}</Link>
            <Link to="/login">{t('demo.signin')}</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero__inner">
            <p className="eyebrow">{t('landing.hero.eyebrow')}</p>
            <h1>{t('demo.title')}</h1>
            <p className="lede">{t('demo.lede')}</p>
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-section__inner" style={{ maxWidth: 720 }}>
            <div className="ui-card">
              <h2>{t('demo.notice.title')}</h2>
              <ul className="demo-notice-list">
                <li>{t('demo.notice.local')}</li>
                <li>{t('demo.notice.simulated')}</li>
                <li>{t('demo.notice.payments')}</li>
                <li>{t('demo.notice.roles')}</li>
              </ul>
            </div>

            <h2 style={{ marginTop: 'var(--space-6)' }}>{t('demo.roles.title')}</h2>
            <p className="lede">{t('demo.roles.lede')}</p>
            <div className="demo-role-grid">
              {DEMO_ROLES.map(({ role, labelKey, descKey }) => (
                <article key={role} className="landing-card">
                  <h3>{t(labelKey)}</h3>
                  <p>{t(descKey)}</p>
                  <Button variant="primary" onClick={() => enter(role)}>
                    {t('demo.enter')}
                  </Button>
                </article>
              ))}
            </div>

            <p className="demo-alternatives">
              {t('demo.alternative')} <Link to="/onboarding">{t('demo.onboarding')}</Link>
              {' · '}
              <Link to="/login">{t('demo.signin')}</Link>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

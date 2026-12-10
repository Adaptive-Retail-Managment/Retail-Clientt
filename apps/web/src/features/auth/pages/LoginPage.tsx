import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession, type AppRole } from '../../../app/contexts/session';
import { Button } from '../../../components/ui';

const DEMO_ROLES: {
  role: AppRole;
  labelKey: 'auth.demo.owner' | 'auth.demo.admin' | 'auth.demo.manager' | 'auth.demo.cashier';
}[] = [
  { role: 'owner', labelKey: 'auth.demo.owner' },
  { role: 'business_admin', labelKey: 'auth.demo.admin' },
  { role: 'manager', labelKey: 'auth.demo.manager' },
  { role: 'cashier', labelKey: 'auth.demo.cashier' },
];

/**
 * Sign-in page. Real authentication is pending the backend contract, so the
 * form collects nothing — instead it offers clearly-labeled DEMO role access
 * so each role-based workspace can be previewed. Nothing is persisted.
 *
 * Honors `location.state.from` so guarded/redirected visitors return to the
 * page they were trying to reach.
 */
export function LoginPage() {
  const { t } = useTranslation();
  const { signInDemo } = useSession();
  const navigate = useNavigate();
  const location = useLocation();

  const from = (location.state as { from?: string } | null)?.from;

  const enter = (role: AppRole) => {
    signInDemo(role);

    const target = from ?? (role === 'cashier' ? '/pos' : '/app');

    navigate(target, { replace: true });
  };

  return (
    <main className="status-page">
      <header className="status-page__header">
        <p className="eyebrow">{t('app.name')}</p>
        <h1>{t('auth.login.title')}</h1>
      </header>

      <section className="card">
        <p className="lede">{t('auth.login.pending')}</p>

        <section className="login-demo" aria-label={t('auth.demo.title')}>
          <h2>{t('auth.demo.title')}</h2>
          <p className="lede">{t('auth.demo.body')}</p>

          <div className="login-demo__roles">
            {DEMO_ROLES.map(({ role, labelKey }) => (
              <Button key={role} variant="secondary" onClick={() => enter(role)}>
                {t(labelKey)}
              </Button>
            ))}
          </div>

          <p className="login-demo__hint">{t('auth.demo.cashierHint')}</p>
          <p className="login-demo__hint">
            <Link to="/demo">{t('auth.demo.explore')}</Link>
          </p>
        </section>

        <p>
          <Link to="/">{t('auth.login.backHome')}</Link>
        </p>
      </section>
    </main>
  );
}

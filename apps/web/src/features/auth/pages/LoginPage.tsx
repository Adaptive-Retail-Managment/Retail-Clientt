import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession, type AppRole } from '../../../app/contexts/session';
import { getServiceMode } from '../../../lib/service-mode';
import { ApiHttpError } from '../../../lib/api-client';
import { BrandMark } from '../../../components/BrandMark';
import { Button, TextField } from '../../../components/ui';
import '../auth.css';

const DEMO_ROLES: {
  role: AppRole;
  labelKey: 'auth.demo.owner' | 'auth.demo.admin' | 'auth.demo.manager' | 'auth.demo.cashier';
}[] = [
  { role: 'owner', labelKey: 'auth.demo.owner' },
  { role: 'business_admin', labelKey: 'auth.demo.admin' },
  { role: 'manager', labelKey: 'auth.demo.manager' },
  { role: 'cashier', labelKey: 'auth.demo.cashier' },
];

const PROMO_POINTS = ['auth.split.point1', 'auth.split.point2', 'auth.split.point3'] as const;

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
  const { signInDemo, signInApi } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const apiMode = getServiceMode() === 'api';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from;

  const enter = (role: AppRole) => {
    signInDemo(role);

    const target = from ?? (role === 'cashier' ? '/pos' : '/app');

    navigate(target, { replace: true });
  };

  const submitApi = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await signInApi(email.trim(), password);
      navigate(from ?? '/app', { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiHttpError && err.kind === 'unauthorized'
          ? t('auth.api.error.credentials')
          : t('auth.api.error.generic'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth">
      <div className="auth__frame">
        {/* Promotional panel */}
        <section className="auth__promo">
          <Link to="/" className="auth__brand">
            <span className="auth__brand-logo" aria-hidden="true">
              <BrandMark />
            </span>
            <span>{t('app.name')}</span>
          </Link>

          <div className="auth__promo-body">
            <h1>{t('auth.split.headline')}</h1>
            <p>{t('auth.split.lede')}</p>
            <ul className="auth__promo-points">
              {PROMO_POINTS.map((key) => (
                <li key={key}>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  {t(key)}
                </li>
              ))}
            </ul>
          </div>

          {/* Decorative abstract retail/dashboard visual */}
          <div className="auth__visual" aria-hidden="true">
            <div className="auth__visual-card auth__visual-card--kpi">
              <span className="auth__visual-bar" />
              <span className="auth__visual-bar auth__visual-bar--short" />
            </div>
            <div className="auth__visual-card auth__visual-card--chart">
              <svg viewBox="0 0 200 80" preserveAspectRatio="none">
                <polyline
                  points="0,64 30,50 55,58 85,32 115,42 145,18 175,26 200,8"
                  fill="none"
                  stroke="var(--brand-lime)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="auth__visual-card auth__visual-card--rows">
              <span className="auth__visual-row" />
              <span className="auth__visual-row auth__visual-row--mid" />
              <span className="auth__visual-row auth__visual-row--long" />
            </div>
          </div>
        </section>

        {/* Sign-in / demo access panel */}
        <section className="auth__panel">
          <header className="auth__panel-head">
            <h2>{t('auth.login.title')}</h2>
            <p className="auth__pending">{t('auth.login.pending')}</p>
          </header>

          {apiMode ? (
            <form className="auth__api-form" onSubmit={submitApi} noValidate={false}>
              <TextField
                label={t('auth.api.email')}
                type="email"
                name="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <TextField
                label={t('auth.api.password')}
                type="password"
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {error ? (
                <p className="auth__api-error" role="alert">
                  {error}
                </p>
              ) : null}
              <Button type="submit" disabled={submitting || !email || !password}>
                {submitting ? t('auth.api.submitting') : t('auth.api.submit')}
              </Button>
            </form>
          ) : (
            <section className="auth__roles" aria-label={t('auth.demo.title')}>
              <h3>{t('auth.demo.title')}</h3>
              <p className="auth__roles-lede">{t('auth.demo.body')}</p>

              <div className="auth__role-grid">
                {DEMO_ROLES.map(({ role, labelKey }) => (
                  <button
                    key={role}
                    type="button"
                    className="auth__role"
                    onClick={() => enter(role)}
                  >
                    <span className="auth__role-name">{t(labelKey)}</span>
                    <span className="auth__role-tag" aria-hidden="true">
                      {t('auth.demo.tag')}
                    </span>
                  </button>
                ))}
              </div>

              <p className="auth__hint">{t('auth.demo.cashierHint')}</p>
              <p className="auth__hint">
                <Link to="/demo">{t('auth.demo.explore')}</Link>
              </p>
            </section>
          )}

          <footer className="auth__panel-foot">
            <Link to="/">{t('auth.login.backHome')}</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

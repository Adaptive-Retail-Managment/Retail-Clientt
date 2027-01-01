import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession } from '../../../app/contexts/session';
import { getServiceMode } from '../../../lib/service-mode';
import { ApiHttpError, ApiRequestError } from '../../../lib/api-client';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { ThemeToggle } from '../../../components/ThemeToggle';
import { Button, ValidatedTextField } from '../../../components/ui';
import { validateEmail } from '../../../lib/validation';
import '../auth.css';

const PROMO_POINTS = ['auth.split.point1', 'auth.split.point2', 'auth.split.point3'] as const;

/**
 * Real Platform sign-in page. When running in Demo Mode, redirects straight
 * to the redesigned /demo page instead of showing a legacy fallback picker.
 *
 * Honors `location.state.from` so guarded/redirected visitors return to the
 * page they were trying to reach.
 */
export function LoginPage() {
  const { locale, t } = useTranslation();
  const isAm = locale === 'am';
  const { signInApi } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const apiMode = getServiceMode() === 'api';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [touched, setTouched] = useState({ email: false, password: false });

  const from = (location.state as { from?: string } | null)?.from;

  if (!apiMode) {
    // Forward router state so /demo can restore the originally requested
    // deep link after the user picks a demo role.
    return <Navigate to="/demo" replace state={location.state} />;
  }

  const submitApi = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    // Validate all fields
    const errors: { email?: string; password?: string } = {};

    if (!email.trim()) {
      errors.email = 'validation.error.required';
    } else {
      const emailError = validateEmail(email);
      if (emailError) errors.email = emailError;
    }

    if (!password) {
      errors.password = 'validation.error.required';
    }

    setFieldErrors(errors);
    setTouched({ email: true, password: true });

    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await signInApi(email.trim(), password);
      // All users (including platform owners) go to the business workspace
      const target = from ?? '/app';
      navigate(target, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiHttpError && err.kind === 'unauthorized'
          ? t('auth.api.error.credentials')
          : err instanceof ApiRequestError
            ? t('auth.api.error.unreachable')
            : t('auth.api.error.generic'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailBlur = () => {
    setTouched((prev) => ({ ...prev, email: true }));
    if (email.trim()) {
      const emailError = validateEmail(email);
      setFieldErrors((prev) => ({ ...prev, email: emailError || undefined }));
    }
  };

  const handlePasswordBlur = () => {
    setTouched((prev) => ({ ...prev, password: true }));
    if (!password) {
      setFieldErrors((prev) => ({ ...prev, password: 'validation.error.required' }));
    } else {
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    }
  };

  return (
    <main className="auth">
      <div className="auth__frame">
        {/* Promotional panel */}
        <section className="auth__promo">
          <div className="mm-auth__promo-top">
            <Link to="/" className="auth__brand">
              <span className="auth__brand-logo" aria-hidden="true">
                <BrandMark />
              </span>
              <span>{t('app.name')}</span>
            </Link>
            <div className="mm-auth__promo-controls">
              <ThemeToggle onDark />
              <LanguageSwitcher />
            </div>
          </div>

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

          {/* 3D Floating Retail Products Composition */}
          <div className="mm-auth-3d-frame">
            <img
              src="/hero-retail-3d.jpg"
              alt="3D composition of grocery, fashion, pharmacy, and cosmetics products floating above a retail shopping bag"
              className="mm-auth-3d-img"
              loading="lazy"
            />
          </div>
        </section>

        {/* Sign-in / demo access panel */}
        <section className="auth__panel">
          <header className="auth__panel-head">
            <h2>{isAm ? 'እንኳን በደህና ተመለሱ።' : 'Welcome back.'}</h2>
            <p className="auth__pending">
              {isAm
                ? 'ንግድዎን በግልጽነት እና በራስ መተማመን ለማስተዳደር ይግቡ።'
                : 'Sign in to manage your business with clarity and confidence.'}
            </p>
          </header>

          <form className="auth__api-form" onSubmit={submitApi} noValidate={false}>
            <ValidatedTextField
              label={t('auth.api.email')}
              type="email"
              name="email"
              autoComplete="email"
              placeholder="owner@business.et"
              required
              value={email}
              error={fieldErrors.email}
              touched={touched.email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={handleEmailBlur}
            />
            <ValidatedTextField
              label={t('auth.api.password')}
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              required
              value={password}
              error={fieldErrors.password}
              touched={touched.password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={handlePasswordBlur}
              endAdornment={
                <button
                  type="button"
                  className="mm-password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <Eye width={18} height={18} strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <EyeOff width={18} height={18} strokeWidth={1.8} aria-hidden="true" />
                  )}
                </button>
              }
            />
            {error ? (
              <p className="auth__api-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" loading={submitting} disabled={submitting}>
              {submitting ? t('auth.api.submitting') : t('auth.api.submit')}
            </Button>
            <div className="auth__links">
              <Link to="/forgot-password">{t('auth.forgot.link')}</Link>
              <Link to="/register">{t('auth.register.link')}</Link>
            </div>
          </form>

          <footer className="auth__panel-foot">
            <Link to="/">{t('auth.login.backHome')}</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

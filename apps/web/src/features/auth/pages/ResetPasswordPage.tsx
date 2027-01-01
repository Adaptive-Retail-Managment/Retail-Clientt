import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import { apiResetPassword } from '../../../lib/api-auth';
import { ApiHttpError, ApiRequestError } from '../../../lib/api-client';
import { PasswordStrength, evaluatePassword } from '../components/PasswordStrength';
import '../auth.css';

/**
 * POST /v1/auth/reset-password — the emailed link lands here as
 * /reset-password?token=… . A missing/invalid token shows a clear error;
 * success revokes all sessions server-side, so we send the user to login.
 */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const tokenMissing = !token;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || tokenMissing) return;
    if (!evaluatePassword(password).valid) {
      setError('Please choose a stronger password that meets all requirements below.');
      return;
    }
    if (password !== confirm) {
      setError(t('auth.reset.error.mismatch'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiResetPassword(token, password);
      if (res.success === false) {
        setError(t('auth.reset.error.invalidToken'));
        return;
      }
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiHttpError && err.status === 400
          ? t('auth.reset.error.invalidToken')
          : err instanceof ApiRequestError
            ? t('auth.reset.error.unreachable')
            : t('auth.reset.error.generic'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth mm-auth">
      <div className="auth__frame mm-auth__frame">
        <section className="auth__promo mm-auth__promo">
          <div className="mm-auth__promo-top">
            <Link to="/" className="auth__brand">
              <span className="auth__brand-logo" aria-hidden="true">
                <BrandMark />
              </span>
              <span>{t('app.name')}</span>
            </Link>
            <LanguageSwitcher />
          </div>
          <div className="auth__promo-body">
            <h1>{t('auth.reset.title')}</h1>
            <p>{t('auth.reset.lede')}</p>
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>{t('auth.reset.heading')}</h2>
            <p className="auth__pending">{t('auth.reset.subheading')}</p>
          </header>

          {done ? (
            <div className="auth__success">
              <h2>{t('auth.reset.success.title')}</h2>
              <p>{t('auth.reset.success.body')}</p>
            </div>
          ) : tokenMissing ? (
            <p className="auth__api-error" role="alert">
              {t('auth.reset.error.missingToken')}
            </p>
          ) : (
            <form className="auth__api-form" onSubmit={submit} noValidate>
              <TextField
                label={t('auth.reset.newPassword')}
                type={showPassword ? 'text' : 'password'}
                name="newPassword"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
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
              <PasswordStrength password={password} />
              <TextField
                label={t('auth.reset.confirmPassword')}
                type={showPassword ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  if (error) setError(null);
                }}
              />
              {error ? (
                <p className="auth__api-error" role="alert">
                  {error}
                </p>
              ) : null}
              <Button
                type="submit"
                loading={submitting}
                disabled={submitting || !password || !confirm}
              >
                {submitting ? t('auth.reset.submitting') : t('auth.reset.submit')}
              </Button>
            </form>
          )}

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">{t('auth.reset.backToLogin')}</Link>
            <Link to="/forgot-password">{t('auth.reset.requestNew')}</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

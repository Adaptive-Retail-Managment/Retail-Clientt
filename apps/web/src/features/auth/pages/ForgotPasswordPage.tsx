import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import { apiForgotPassword } from '../../../lib/api-auth';
import '../auth.css';

/**
 * POST /v1/auth/forgot-password — the server answers identically for known
 * and unknown emails (anti-enumeration), so the UI always shows the same
 * "check your inbox" confirmation.
 */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const value = email.trim();
    if (!value) {
      setError(t('auth.forgot.error.email'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiForgotPassword(value);
      setSent(true);
    } catch {
      setError(t('auth.forgot.error.generic'));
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
            <h1>{t('auth.forgot.title')}</h1>
            <p>{t('auth.forgot.lede')}</p>
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>{t('auth.forgot.heading')}</h2>
            <p className="auth__pending">{t('auth.forgot.subheading')}</p>
          </header>

          {sent ? (
            <div className="auth__success">
              <h2>{t('auth.forgot.sent.title')}</h2>
              <p>{t('auth.forgot.sent.body', { email: email.trim() })}</p>
            </div>
          ) : (
            <form className="auth__api-form" onSubmit={submit} noValidate>
              <TextField
                label={t('auth.api.email')}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="owner@business.et"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                error={error ?? undefined}
              />
              <Button type="submit" loading={submitting} disabled={submitting || !email.trim()}>
                {submitting ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
              </Button>
            </form>
          )}

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">{t('auth.forgot.backToLogin')}</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import { apiResendVerification } from '../api/verify-email.service';
import { ApiHttpError } from '../../../lib/api-client';
import '../auth.css';

export function ResendVerificationPage() {
  const { locale, t } = useTranslation();
  const isAm = locale === 'am';
  const [searchParams] = useSearchParams();
  const emailFromUrl = searchParams.get('email') || '';
  const [email, setEmail] = useState(emailFromUrl);
  const verificationParams = new URLSearchParams(searchParams);
  verificationParams.set('email', email.trim());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (!email.trim()) {
      setError('Please enter your email address');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiResendVerification(email.trim());
      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof ApiHttpError
          ? 'Failed to resend verification code. Please try again.'
          : 'An error occurred. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <main className="auth mm-auth">
        <div className="auth__frame mm-auth__frame">
          <section className="auth__panel mm-auth__panel">
            <header className="auth__panel-head">
              <div className="auth__brand">
                <span className="auth__brand-logo" aria-hidden="true">
                  <BrandMark />
                </span>
                <span>{t('app.name')}</span>
              </div>
            </header>

            <div className="auth__success">
              <svg
                width="64"
                height="64"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="auth__success-icon"
              >
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <path d="m9 11 3 3L22 4" />
              </svg>
              <h2>Verification Code Sent!</h2>
              <p>
                A new 6-digit verification code has been sent to <strong>{email}</strong>.
              </p>
              <p>Please check your email and enter the code to verify your account.</p>
            </div>

            <footer className="auth__panel-foot mm-auth__foot">
              <Link to={`/verify-email?${verificationParams.toString()}`}>
                Enter Verification Code
              </Link>
            </footer>
          </section>
        </div>
      </main>
    );
  }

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
            <span className="mm-auth__kicker">Resend Verification</span>
            <h1>Resend Verification Code</h1>
            <p>
              Didn't receive the verification code? Enter your email address below and we'll send
              you a new one.
            </p>
            <ul className="auth__promo-points">
              <li>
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
                New code sent immediately
              </li>
              <li>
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
                Previous code is invalidated
              </li>
              <li>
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
                Rate limited (3 requests per minute)
              </li>
            </ul>
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>Resend Code</h2>
            <p className="auth__pending">Enter your email to receive a new verification code</p>
          </header>

          <form className="auth__api-form" onSubmit={submit} noValidate>
            <TextField
              label="Email Address"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="your@email.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            {error ? (
              <p className="auth__api-error" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={submitting}>
              {submitting ? 'Sending...' : isAm ? 'ኮድ አድርጉ' : 'Resend Code'}
            </Button>
          </form>

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">Back to Login</Link>
            <Link to="/">Back to home</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

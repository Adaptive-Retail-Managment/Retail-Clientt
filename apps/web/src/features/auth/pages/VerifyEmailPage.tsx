import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import { apiVerifyEmail } from '../api/verify-email.service';
import { ApiHttpError } from '../../../lib/api-client';
import '../auth.css';

export function VerifyEmailPage() {
  const { locale, t } = useTranslation();
  const isAm = locale === 'am';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const email = searchParams.get('email') || '';

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (code.length !== 6 || !/^\d{6}$/.test(code)) {
      setError('Please enter a valid 6-digit code');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiVerifyEmail(code);
      setSuccess(true);
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 3000);
    } catch (err) {
      setError(
        err instanceof ApiHttpError
          ? 'Invalid or expired verification code'
          : 'Failed to verify email. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCodeChange = (value: string) => {
    // Only allow digits, max 6 characters
    const digitsOnly = value.replace(/\D/g, '').slice(0, 6);
    setCode(digitsOnly);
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
              <h2>Email Verified Successfully!</h2>
              <p>Your email has been verified. You can now log in to your account.</p>
              <p>Redirecting to login page...</p>
            </div>

            <footer className="auth__panel-foot mm-auth__foot">
              <Link to="/login">Go to Login</Link>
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
            <span className="mm-auth__kicker">Email Verification</span>
            <h1>Verify Your Email Address</h1>
            <p>
              We've sent a 6-digit verification code to <strong>{email}</strong>. Enter the code
              below to complete your registration.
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
                Check your email inbox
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
                Code expires in 15 minutes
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
                One-time use only
              </li>
            </ul>
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>Enter Verification Code</h2>
            <p className="auth__pending">Enter the 6-digit code from your email</p>
          </header>

          <form className="auth__api-form" onSubmit={submit} noValidate>
            <div className="mm-verification-code">
              <TextField
                label="Verification Code"
                type="text"
                name="code"
                autoComplete="one-time-code"
                placeholder="123456"
                required
                value={code}
                onChange={(e) => handleCodeChange(e.target.value)}
                maxLength={6}
                inputMode="numeric"
                pattern="[0-9]{6}"
              />
            </div>

            {error ? (
              <p className="auth__api-error" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={submitting}>
              {submitting ? 'Verifying...' : isAm ? 'ይረጋግጡ' : 'Verify Email'}
            </Button>

            <div className="auth__resend">
              <p>Didn't receive the code?</p>
              <Link to={`/resend-verification?email=${encodeURIComponent(email)}`}>
                Resend Code
              </Link>
            </div>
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

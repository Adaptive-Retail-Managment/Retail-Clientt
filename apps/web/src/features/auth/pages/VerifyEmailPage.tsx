import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { apiRequestOrThrow } from '../../../lib/api-client';
import { ApiHttpError } from '../../../lib/api-client';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import '../auth.css';

interface CompleteOnboardingResponse {
  accessToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    displayName: string;
  };
}

export function VerifyEmailPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  
  const userId = searchParams.get('userId');
  const email = searchParams.get('email') || '';

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || code.length !== 6) return;

    setSubmitting(true);
    setError(null);

    try {
      // First verify the email code
      await apiRequestOrThrow<{ message: string }>('/v1/auth/verify-email', {
        method: 'POST',
        body: { code },
      });

      // Then complete onboarding to get tokens
      if (userId) {
        const result = await apiRequestOrThrow<CompleteOnboardingResponse>(
          '/v1/businesses/onboarding/complete',
          {
            method: 'POST',
            body: { userId },
          },
        );

        // Store session and redirect to dashboard
        localStorage.setItem('accessToken', result.accessToken);
        localStorage.setItem('user', JSON.stringify(result.user));
        setVerified(true);
        
        setTimeout(() => {
          navigate('/app', { replace: true });
        }, 1500);
      } else {
        // If no userId, just show verified message
        setVerified(true);
        setTimeout(() => {
          navigate('/login', { replace: true });
        }, 2000);
      }
    } catch (err) {
      setError(
        err instanceof ApiHttpError
          ? err.kind === 'unauthorized' || err.kind === 'server'
            ? t('auth.verify.error.invalid')
            : t('auth.verify.error.generic')
          : t('auth.verify.error.generic'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email) return;
    
    setSubmitting(true);
    setError(null);

    try {
      await apiRequestOrThrow<{ message: string }>('/v1/auth/resend-verification', {
        method: 'POST',
        body: { email },
      });
    } catch (err) {
      setError(t('auth.verify.error.resend'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCodeChange = (value: string) => {
    // Only allow numbers, max 6 digits
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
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
            <span className="mm-auth__kicker">Email Verification</span>
            <h1>Verify Your Email Address</h1>
            <p>
              We've sent a 6-digit verification code to{' '}
              {email ? <strong>{email}</strong> : 'your email address'}. Enter it below to
              complete your registration.
            </p>
          </div>

          <div className="mm-auth-3d-frame">
            <img
              src="/hero-retail-3d.jpg"
              alt="3D composition of retail products"
              className="mm-auth-3d-img"
              loading="lazy"
            />
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>{t('auth.verify.title')}</h2>
            <p className="auth__pending">{t('auth.verify.lede')}</p>
          </header>

          {verified ? (
            <div className="auth__success">
              <div className="auth__success-icon">✓</div>
              <h3>Email Verified!</h3>
              <p>Redirecting you to your dashboard...</p>
            </div>
          ) : (
            <form className="auth__api-form" onSubmit={handleSubmit} noValidate>
              <div className="mm-verification-code">
                <TextField
                  label="Verification Code"
                  type="text"
                  name="code"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                />
              </div>

              {error ? (
                <p className="auth__api-error" role="alert">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={submitting || code.length !== 6}>
                {submitting ? t('auth.verify.submitting') : t('auth.verify.submit')}
              </Button>

              <div className="auth__resend">
                <p>{t('auth.verify.resendPrompt')}</p>
                <button
                  type="button"
                  className="auth__link"
                  onClick={handleResend}
                  disabled={submitting}
                >
                  {t('auth.verify.resend')}
                </button>
              </div>
            </form>
          )}

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">{t('auth.verify.backLogin')}</Link>
            <Link to="/">Back to home</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

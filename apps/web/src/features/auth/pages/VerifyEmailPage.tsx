import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import { useSession } from '../../../app/contexts/session';
import { useTranslation } from '../../../lib/i18n/i18n';
import { ApiHttpError, apiRequestOrThrow } from '../../../lib/api-client';
import { apiVerifyEmail } from '../api/verify-email.service';
import { apiInitializePayment } from '../../../lib/api-payments';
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
  const { adoptApiSession } = useSession();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const userId = searchParams.get('userId');
  const email = searchParams.get('email') || '';
  const businessId = searchParams.get('businessId');
  const planCode = searchParams.get('planCode');
  const billingCycle = searchParams.get('billingCycle');
  const idempotencyKey = searchParams.get('idempotencyKey');
  const hasPaymentDetails = Boolean(
    userId &&
    businessId &&
    planCode &&
    (billingCycle === 'MONTHLY' || billingCycle === 'ANNUAL') &&
    idempotencyKey,
  );

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);

  const startPayment = async () => {
    if (!businessId || !planCode || !idempotencyKey) return;
    try {
      const payment = await apiInitializePayment({
        businessId,
        planCode,
        billingCycle: billingCycle as 'MONTHLY' | 'ANNUAL',
        idempotencyKey,
      });
      if (!payment.checkoutUrl) throw new Error('Missing checkout URL');
      window.location.assign(payment.checkoutUrl);
    } catch {
      setPaymentError(t('auth.register.payError'));
    }
  };

  const finishRegistration = async () => {
    if (!userId) return;
    const result = await apiRequestOrThrow<CompleteOnboardingResponse>(
      '/v1/businesses/onboarding/complete',
      {
        method: 'POST',
        body: { userId },
      },
    );
    if (!result) throw new Error('Registration could not be completed');
    await adoptApiSession({
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      user: result.user,
    });
    setSessionReady(true);
    if (hasPaymentDetails) {
      await startPayment();
    } else {
      navigate('/app', { replace: true });
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || code.length !== 6) return;

    setSubmitting(true);
    setError(null);
    setSetupError(null);
    setPaymentError(null);
    let emailVerified = false;
    try {
      await apiVerifyEmail(code);
      emailVerified = true;
      setVerified(true);
      if (userId) {
        await finishRegistration();
      } else {
        setTimeout(() => navigate('/login', { replace: true }), 3000);
      }
    } catch (err) {
      if (emailVerified) {
        setSetupError(t('auth.verify.error.generic'));
      } else {
        setError(
          err instanceof ApiHttpError
            ? t('auth.verify.error.invalid')
            : t('auth.verify.error.generic'),
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupRetry = async () => {
    setSubmitting(true);
    setSetupError(null);
    setPaymentError(null);
    if (userId && !sessionReady) {
      try {
        await finishRegistration();
      } catch {
        setSetupError(t('auth.verify.error.generic'));
      }
    } else {
      await startPayment();
    }
    setSubmitting(false);
  };

  const handleCodeChange = (value: string) => {
    setCode(value.replace(/\D/g, '').slice(0, 6));
  };

  if (verified) {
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
              <p>Your email has been verified.</p>
              {setupError || paymentError ? (
                <>
                  <p className="auth__api-error" role="alert">
                    {setupError || paymentError}
                  </p>
                  <Button type="button" disabled={submitting} onClick={handleSetupRetry}>
                    {submitting ? t('auth.register.submitting') : t('auth.register.retryPayment')}
                  </Button>
                  <p>
                    <Link to="/app">{t('auth.register.continueDashboard')}</Link>
                  </p>
                </>
              ) : (
                <p>
                  {hasPaymentDetails
                    ? 'Redirecting to checkout...'
                    : userId
                      ? 'Redirecting to your dashboard...'
                      : 'Redirecting to login...'}
                </p>
              )}
            </div>

            <footer className="auth__panel-foot mm-auth__foot">
              <Link to={userId ? '/app' : '/login'}>
                {userId ? t('auth.register.continueDashboard') : 'Go to Login'}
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
            <span className="mm-auth__kicker">Email Verification</span>
            <h1>Verify Your Email Address</h1>
            <p>
              We've sent a 6-digit verification code to{' '}
              {email ? <strong>{email}</strong> : 'your email address'}. Enter the code below.
            </p>
            <ul className="auth__promo-points">
              <li>Check your email inbox</li>
              <li>Code expires in 15 minutes</li>
              <li>One-time use only</li>
            </ul>
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>{t('auth.verify.title')}</h2>
            <p className="auth__pending">{t('auth.verify.lede')}</p>
          </header>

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
              <Link to={`/resend-verification?${new URLSearchParams(searchParams).toString()}`}>
                {t('auth.verify.resend')}
              </Link>
            </div>
          </form>

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">{t('auth.verify.backLogin')}</Link>
            <Link to="/">Back to home</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

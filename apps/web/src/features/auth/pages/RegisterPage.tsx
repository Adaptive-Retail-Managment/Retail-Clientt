import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession } from '../../../app/contexts/session';
import { getServiceMode } from '../../../lib/service-mode';
import { apiOnboardBusiness } from '../../../lib/api-auth';
import { ApiHttpError } from '../../../lib/api-client';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { Button, TextField } from '../../../components/ui';
import {
  branchCodeFor,
  businessSlugFor,
  INDUSTRY_TO_BUSINESS_TYPE,
} from '../../onboarding/api/api-onboarding.service';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import '../auth.css';

const INDUSTRIES: { id: IndustryId; label: string; icon: ReactNode }[] = [
  {
    id: 'grocery',
    label: 'Grocery & Food',
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M5 9h14l-1.2 10.2a1.8 1.8 0 0 1-1.8 1.6H8a1.8 1.8 0 0 1-1.8-1.6L5 9Z" />
        <path d="M8.5 9 12 4l3.5 5" />
      </svg>
    ),
  },
  {
    id: 'fashion',
    label: 'Fashion & Clothing',
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 4 4 7.5 6 11l2-1v10h8V10l2 1 2-3.5L15 4a3 3 0 0 1-6 0Z" />
      </svg>
    ),
  },
  {
    id: 'pharmacy',
    label: 'Pharmacy & Medicine',
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3.5" y="7" width="17" height="13" rx="2.5" />
        <path d="M12 10.5v6M9 13.5h6" />
      </svg>
    ),
  },
  {
    id: 'cosmetics',
    label: 'Cosmetics & Beauty',
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3.5 13.7 8l4.8.5-3.6 3.2 1 4.7L12 14l-4.2 2.4 1-4.7L5.2 8.5 10 8 12 3.5Z" />
      </svg>
    ),
  },
];

interface FormState {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
  businessName: string;
  industry: IndustryId | '';
  branchName: string;
}

const EMPTY_FORM: FormState = {
  fullName: '',
  email: '',
  password: '',
  confirmPassword: '',
  phone: '',
  businessName: '',
  industry: '',
  branchName: '',
};

/**
 * Real Platform registration: POST /api/v1/businesses/onboarding registers
 * the owner account, creates the first business + default branch + OWNER
 * membership atomically, sets the httpOnly refresh cookie and returns an
 * access token which is adopted into the API session. Demo Mode never
 * reaches this page — it redirects to the /demo gateway.
 */
export function RegisterPage() {
  const { locale, t } = useTranslation();
  const isAm = locale === 'am';
  const { adoptApiSession } = useSession();
  const navigate = useNavigate();
  const apiMode = getServiceMode() === 'api';

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!apiMode) {
    return <Navigate to="/demo" replace />;
  }

  const patch = (key: keyof FormState) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (
      !form.fullName.trim() ||
      !form.email.trim() ||
      form.password.length < 8 ||
      !form.businessName.trim() ||
      !form.industry ||
      !form.branchName.trim()
    ) {
      setError(t('auth.register.error.required'));
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError(t('auth.register.error.mismatch'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await apiOnboardBusiness({
        name: form.businessName.trim(),
        slug: businessSlugFor(form.businessName),
        type: INDUSTRY_TO_BUSINESS_TYPE[form.industry],
        ownerEmail: form.email.trim(),
        ownerFullName: form.fullName.trim(),
        ownerPassword: form.password,
        ownerPhone: form.phone.trim() || undefined,
        defaultBranchName: form.branchName.trim(),
        defaultBranchCode: branchCodeFor(form.branchName),
        defaultCurrency: 'ETB',
        timezone: 'Africa/Addis_Ababa',
      });

      await adoptApiSession({
        accessToken: created.tokens.accessToken,
        expiresIn: created.tokens.expiresIn,
        user: {
          id: created.membership.userId,
          displayName: form.fullName.trim(),
          email: form.email.trim(),
        },
      });
      // Redirect to verification page instead of dashboard
      navigate(`/verify-email?email=${encodeURIComponent(form.email.trim())}`, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiHttpError && (err.kind === 'conflict' || err.kind === 'not_found')
          ? t('auth.register.error.conflict')
          : t('auth.register.error.generic'),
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
            <span className="mm-auth__kicker">Business Onboarding</span>
            <h1>One Platform. Every Business. Smarter Management.</h1>
            <p>
              Create your owner account, set up your first business and branch, and start managing
              your retail operations in minutes.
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
                Tailored to Grocery, Fashion, Pharmacy, or Cosmetics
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
                Creates your Owner account &amp; first branch atomically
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
                ETB currency &amp; Africa/Addis_Ababa timezone ready
              </li>
            </ul>
          </div>

          <div className="mm-auth-3d-frame">
            <img
              src="/hero-retail-3d.jpg"
              alt="3D composition of grocery, fashion, pharmacy, and cosmetics products floating above a retail shopping bag"
              className="mm-auth-3d-img"
              loading="lazy"
            />
          </div>
        </section>

        <section className="auth__panel mm-auth__panel">
          <header className="auth__panel-head">
            <h2>{t('auth.register.title')}</h2>
            <p className="auth__pending">{t('auth.register.lede')}</p>
          </header>

          <form className="auth__api-form" onSubmit={submit} noValidate>
            <section className="auth__roles">
              <h3>{t('auth.register.account')}</h3>
              <TextField
                label={t('auth.register.fullName')}
                name="fullName"
                autoComplete="name"
                placeholder="Abebe Bikila"
                required
                value={form.fullName}
                onChange={(e) => patch('fullName')(e.target.value)}
              />
              <TextField
                label={t('auth.register.email')}
                type="email"
                name="email"
                autoComplete="email"
                placeholder="owner@business.et"
                required
                value={form.email}
                onChange={(e) => patch('email')(e.target.value)}
              />
              <div className="mm-password-wrap">
                <TextField
                  label={t('auth.register.password')}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="new-password"
                  required
                  hint={t('auth.register.passwordHint')}
                  value={form.password}
                  onChange={(e) => patch('password')(e.target.value)}
                />
                <button
                  type="button"
                  className="mm-password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Show or hide password"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <div className="mm-password-wrap">
                <TextField
                  label={t('auth.register.confirmPassword')}
                  type={showConfirmPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  required
                  value={form.confirmPassword}
                  onChange={(e) => patch('confirmPassword')(e.target.value)}
                />
                <button
                  type="button"
                  className="mm-password-toggle"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label="Show or hide confirmation"
                >
                  {showConfirmPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <TextField
                label={t('auth.register.phone')}
                type="tel"
                name="phone"
                autoComplete="tel"
                placeholder="+251 911 000 000"
                value={form.phone}
                onChange={(e) => patch('phone')(e.target.value)}
              />
            </section>

            <section className="auth__roles">
              <h3>{t('auth.register.business')}</h3>
              <TextField
                label={t('auth.register.businessName')}
                name="businessName"
                placeholder="Selam Mart"
                required
                value={form.businessName}
                onChange={(e) => patch('businessName')(e.target.value)}
              />

              <div className="field">
                <span className="field__label" id="register-industry-label">
                  {t('auth.register.industry')}
                </span>
                <div
                  className="mm-industry-picker"
                  role="group"
                  aria-labelledby="register-industry-label"
                >
                  {INDUSTRIES.map((ind) => {
                    const selected = form.industry === ind.id;
                    return (
                      <button
                        key={ind.id}
                        type="button"
                        className={`mm-industry-option ${selected ? 'is-selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => patch('industry')(ind.id)}
                      >
                        <span className="mm-industry-option-icon">{ind.icon}</span>
                        <span>{ind.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <TextField
                label={t('auth.register.branchName')}
                name="branchName"
                placeholder="Bole Main Branch"
                required
                value={form.branchName}
                onChange={(e) => patch('branchName')(e.target.value)}
              />
            </section>

            {error ? (
              <p className="auth__api-error" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={submitting}>
              {submitting
                ? t('auth.register.submitting')
                : isAm
                  ? 'የንግድ መለያዎን ይፍጠሩ'
                  : 'Create Your Business Account'}
            </Button>
          </form>

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">{t('auth.register.backLogin')}</Link>
            <Link to="/">Back to home</Link>
          </footer>
        </section>
      </div>
    </main>
  );
}

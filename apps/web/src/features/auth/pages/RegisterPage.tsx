import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { getServiceMode } from '../../../lib/service-mode';
import { apiCheckAvailability, apiOnboardBusiness } from '../../../lib/api-auth';
import { adoptApiSession } from '../../../lib/api-session';
import { ApiHttpError, ApiRequestError } from '../../../lib/api-client';
import {
  SUBSCRIPTION_PLANS,
  findPlan,
  type BillingCycle,
} from '../../subscription/api/subscription-plans';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { ThemeToggle } from '../../../components/ThemeToggle';
import { PasswordStrength, evaluatePassword } from '../components/PasswordStrength';
import { Button, FormGrid, TextField } from '../../../components/ui';
import {
  branchCodeFor,
  businessSlugFor,
  INDUSTRY_TO_BUSINESS_TYPE,
} from '../../onboarding/api/api-onboarding.service';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useHelp } from '../../help/help-context';
import { GuidedTour } from '../../help/components/GuidedTour';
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
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
  businessName: string;
  industry: IndustryId | '';
  branchName: string;
}

const EMPTY_FORM: FormState = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  confirmPassword: '',
  phone: '',
  businessName: '',
  industry: '',
  branchName: 'Main',
};

/**
 * Real Platform registration: POST /api/v1/businesses/onboarding registers
 * the owner account, creates the first business + default branch + OWNER
 * membership atomically, sets the httpOnly refresh cookie and returns an
 * access token which is adopted into the API session. The selected plan is
 * handed to the email-verification step before Chapa checkout begins.
 * Demo Mode never reaches this page — it redirects to the /demo gateway.
 */
export function RegisterPage() {
  const { locale, t } = useTranslation();
  const isAm = locale === 'am';
  const navigate = useNavigate();
  const apiMode = getServiceMode() === 'api';

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictKind, setConflictKind] = useState<'email' | 'phone' | 'generic' | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [phoneTaken, setPhoneTaken] = useState(false);
  // Plan & billing selection lives on step 3 — component state survives
  // back/forward navigation between the three steps.
  const [planId, setPlanId] = useState<string>('growth');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const selectedPlan = findPlan(planId) ?? SUBSCRIPTION_PLANS[1]!;

  const { startTour, storage: helpStorage, ready: helpReady } = useHelp();

  // Auto-start the guest registration walkthrough once per browser session.
  // Skipping or finishing is persisted per anonymous user, so it never
  // nags — and demo mode redirects to /demo before this can run.
  useEffect(() => {
    if (!apiMode || !helpReady) return;
    if (sessionStorage.getItem('arp.help.registration.auto') === '1') return;
    if (
      helpStorage.completedTours.includes('registration') ||
      helpStorage.skippedTours.includes('registration')
    ) {
      return;
    }
    sessionStorage.setItem('arp.help.registration.auto', '1');
    startTour('registration');
  }, [apiMode, helpReady, helpStorage, startTour]);

  if (!apiMode) {
    return <Navigate to="/demo" replace />;
  }

  const patch = (key: keyof FormState) => (value: string) => {
    if (key === 'email' && emailTaken) setEmailTaken(false);
    if (key === 'phone' && phoneTaken) setPhoneTaken(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  const checkFieldAvailability = async (field: 'email' | 'phone') => {
    const raw = form[field].trim();
    if (!raw) return;
    if (field === 'email' && !raw.includes('@')) return;
    if (field === 'phone' && raw.replace(/\D/g, '').length < 7) return;
    try {
      const res = await apiCheckAvailability(field === 'email' ? { email: raw } : { phone: raw });
      if (field === 'email') setEmailTaken(res.emailTaken);
      if (field === 'phone') setPhoneTaken(res.phoneTaken);
    } catch {
      // Silently ignore if the availability endpoint is unreachable/undeployed;
      // final submit still enforces the server-side uniqueness check.
    }
  };

  const goToStep2 = () => {
    if (
      !form.firstName.trim() ||
      !form.lastName.trim() ||
      !form.email.trim() ||
      !form.phone.trim() ||
      !form.password
    ) {
      setError(t('auth.register.error.required'));
      return;
    }
    if (!evaluatePassword(form.password).valid) {
      setError('Please choose a stronger password that meets all requirements below.');
      return;
    }
    if (emailTaken || phoneTaken) {
      setConflictKind(emailTaken ? 'email' : 'phone');
      setError(t('auth.register.error.conflict'));
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError(t('auth.register.error.mismatch'));
      return;
    }
    setError(null);
    setStep(2);
  };

  const goToStep3 = () => {
    if (!form.businessName.trim() || !form.industry) {
      setError(t('auth.register.error.required'));
      return;
    }
    // Ensure branch name defaults to "Main" if empty
    if (!form.branchName.trim()) {
      setForm((f) => ({ ...f, branchName: 'Main' }));
    }
    setError(null);
    setStep(3);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    if (
      !form.firstName.trim() ||
      !form.lastName.trim() ||
      !form.email.trim() ||
      !form.phone.trim() ||
      !evaluatePassword(form.password).valid ||
      !form.businessName.trim() ||
      !form.industry ||
      !form.branchName.trim()
    ) {
      setError(
        !evaluatePassword(form.password).valid
          ? 'Please choose a stronger password that meets all requirements below.'
          : t('auth.register.error.required'),
      );
      return;
    }
    if (emailTaken || phoneTaken) {
      setConflictKind(emailTaken ? 'email' : 'phone');
      setError(t('auth.register.error.conflict'));
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError(t('auth.register.error.mismatch'));
      return;
    }

    setSubmitting(true);
    setError(null);
    setConflictKind(null);
    try {
      const result = await apiOnboardBusiness({
        name: form.businessName.trim(),
        slug: businessSlugFor(form.businessName),
        type: INDUSTRY_TO_BUSINESS_TYPE[form.industry],
        ownerEmail: form.email.trim(),
        ownerFirstName: form.firstName.trim(),
        ownerLastName: form.lastName.trim(),
        ownerPassword: form.password,
        ownerPhone: form.phone.trim().replace(/\s+/g, ''),
        defaultBranchName: form.branchName.trim() || 'Main',
        defaultBranchCode: branchCodeFor(form.branchName.trim() || 'Main'),
        defaultCurrency: 'ETB',
        timezone: 'Africa/Addis_Ababa',
        planCode: planId,
        billingCycle: cycle.toUpperCase() as 'MONTHLY' | 'ANNUAL',
      });

      // Adopt the API session so the access token is available for payment initialization
      await adoptApiSession({
        accessToken: result.tokens.accessToken,
        expiresIn: result.tokens.expiresIn,
        user: {
          id: result.membership.userId,
          displayName: `${form.firstName} ${form.lastName}`,
          email: form.email.trim(),
        },
      });

      // Redirect to Chapa payment initialization
      const idempotencyKey = `${Date.now()}-${Math.random().toString(36).substring(2)}`;
      navigate(
        `/payment/initialize?businessId=${result.business.id}&planCode=${planId}&billingCycle=${cycle.toUpperCase()}&idempotencyKey=${idempotencyKey}`,
        { replace: true },
      );
    } catch (err) {
      if (err instanceof ApiHttpError && (err.kind === 'conflict' || err.kind === 'not_found')) {
        const msg = (err.message ?? '').toLowerCase();
        setConflictKind(msg.includes('phone') ? 'phone' : msg.includes('email') ? 'email' : 'generic');
        setError(t('auth.register.error.conflict'));
      } else {
        setConflictKind(null);
        setError(
          err instanceof ApiRequestError
            ? t('auth.api.error.unreachable')
            : t('auth.register.error.generic'),
        );
      }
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
            <div className="mm-auth__promo-controls">
              <ThemeToggle onDark />
              <LanguageSwitcher />
            </div>
          </div>

          <div className="auth__promo-body">
            <span className="mm-auth__kicker">{t('auth.register.promoKicker')}</span>
            <h1>{t('auth.register.promoTitle')}</h1>
            <p>{t('auth.register.promoBody')}</p>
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
                {t('auth.register.promoPoint1')}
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
                {t('auth.register.promoPoint2')}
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
                {t('auth.register.promoPoint3')}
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
            <ol className="mm-setup-steps" aria-label={isAm ? 'የምዝገባ ደረጃዎች' : 'Setup steps'}>
              <li className={step === 1 ? 'is-active' : step > 1 ? 'is-done' : ''}>
                <button
                  type="button"
                  className="mm-setup-step-btn"
                  onClick={() => {
                    setError(null);
                    setStep(1);
                  }}
                >
                  <span>1</span> {isAm ? 'የባለቤት መለያ' : 'Account'}
                </button>
              </li>
              <li className={step === 2 ? 'is-active' : step > 2 ? 'is-done' : ''}>
                <button
                  type="button"
                  className="mm-setup-step-btn"
                  onClick={() => {
                    if (step > 2) {
                      setError(null);
                      setStep(2);
                    } else if (step === 1) {
                      goToStep2();
                    }
                  }}
                >
                  <span>2</span> {isAm ? 'ንግድ እና ዘርፍ' : 'Business'}
                </button>
              </li>
              <li className={step === 3 ? 'is-active' : ''}>
                <button
                  type="button"
                  className="mm-setup-step-btn"
                  onClick={() => {
                    if (step === 2) goToStep3();
                  }}
                >
                  <span>3</span> {isAm ? 'ቅርንጫፍ' : 'First branch'}
                </button>
              </li>
            </ol>
          </header>

          <form
            className="auth__api-form"
            onSubmit={(event) => {
              if (step === 1) {
                event.preventDefault();
                goToStep2();
              } else if (step === 2) {
                event.preventDefault();
                goToStep3();
              } else {
                void submit(event);
              }
            }}
            noValidate
          >
            {step === 1 ? (
              <section className="auth__roles" data-tour="register-step-account">
                <h3>{t('auth.register.account')}</h3>
                <FormGrid columns={2}>
                  <TextField
                    label="First Name"
                    name="firstName"
                    autoComplete="given-name"
                    autoCapitalize="words"
                    placeholder="Abebe"
                    required
                    value={form.firstName}
                    onChange={(e) => patch('firstName')(e.target.value)}
                  />
                  <TextField
                    label="Last Name"
                    name="lastName"
                    autoComplete="family-name"
                    autoCapitalize="words"
                    placeholder="Bikila"
                    required
                    value={form.lastName}
                    onChange={(e) => patch('lastName')(e.target.value)}
                  />
                </FormGrid>
                <TextField
                  label={t('auth.register.phone')}
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  placeholder="+251911000000"
                  required
                  value={form.phone}
                  error={
                    phoneTaken
                      ? 'This phone number is already registered. Please sign in or use another number.'
                      : undefined
                  }
                  onChange={(e) => patch('phone')(e.target.value)}
                  onBlur={() => void checkFieldAvailability('phone')}
                />
                <TextField
                  label={t('auth.register.email')}
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="owner@business.et"
                  required
                  value={form.email}
                  error={
                    emailTaken
                      ? 'This email address is already registered. Please sign in or reset your password.'
                      : undefined
                  }
                  onChange={(e) => patch('email')(e.target.value)}
                  onBlur={() => void checkFieldAvailability('email')}
                />
                <FormGrid columns={2}>
                  <TextField
                    label={t('auth.register.password')}
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    required
                    value={form.password}
                    onChange={(e) => patch('password')(e.target.value)}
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
                  <TextField
                    label={t('auth.register.confirmPassword')}
                    type={showConfirmPassword ? 'text' : 'password'}
                    name="confirmPassword"
                    autoComplete="new-password"
                    required
                    value={form.confirmPassword}
                    onChange={(e) => patch('confirmPassword')(e.target.value)}
                    endAdornment={
                      <button
                        type="button"
                        className="mm-password-toggle"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'}
                        title={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'}
                        aria-pressed={showConfirmPassword}
                      >
                        {showConfirmPassword ? (
                          <Eye width={18} height={18} strokeWidth={1.8} aria-hidden="true" />
                        ) : (
                          <EyeOff width={18} height={18} strokeWidth={1.8} aria-hidden="true" />
                        )}
                      </button>
                    }
                  />
                </FormGrid>
                <PasswordStrength password={form.password} />
              </section>
            ) : null}

            {step === 2 ? (
              <section className="auth__roles" data-tour="register-step-business">
                <h3>{t('auth.register.business')}</h3>
                <TextField
                  label={t('auth.register.businessName')}
                  name="businessName"
                  autoCapitalize="words"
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
              </section>
            ) : null}

            {step === 3 ? (
              <section className="auth__roles" data-tour="register-step-branch">
                <h3>{isAm ? 'የመጀመሪያ ቅርንጫፍ' : 'First branch'}</h3>
                <TextField
                  label={t('auth.register.branchName')}
                  name="branchName"
                  autoCapitalize="words"
                  placeholder="Main"
                  required
                  hint="Defaults to 'Main' for your first branch"
                  value={form.branchName}
                  onChange={(e) => patch('branchName')(e.target.value)}
                />

                <div className="field">
                  <span className="field__label" id="register-plan-label">
                    {t('auth.register.plan.title')}
                  </span>
                  <div
                    className="mm-industry-picker mm-plan-picker"
                    role="radiogroup"
                    aria-labelledby="register-plan-label"
                  >
                    {SUBSCRIPTION_PLANS.map((plan) => {
                      const selected = planId === plan.id;
                      const monthly = cycle === 'yearly' ? plan.yearlyEtb : plan.monthlyEtb;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`mm-industry-option mm-plan-option ${selected ? 'is-selected' : ''}`}
                          onClick={() => setPlanId(plan.id)}
                        >
                          <span className="mm-plan-option__name">
                            {t(plan.nameKey as TranslationKey)}
                          </span>
                          <span className="mm-plan-option__price">
                            {monthly.toLocaleString()} ETB
                            <span className="mm-plan-option__cycle">
                              /
                              {t(
                                cycle === 'yearly'
                                  ? 'subscription.cycle.perYear'
                                  : 'subscription.cycle.perMonth',
                              )}
                            </span>
                          </span>
                          <span className="mm-plan-option__meta">
                            {t('auth.register.plan.branches', { max: plan.maxBranches })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="field">
                  <span className="field__label" id="register-cycle-label">
                    {t('subscription.cycle.label')}
                  </span>
                  <div
                    className="mm-industry-picker"
                    role="radiogroup"
                    aria-labelledby="register-cycle-label"
                  >
                    {(['monthly', 'yearly'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={cycle === c}
                        className={`mm-industry-option ${cycle === c ? 'is-selected' : ''}`}
                        onClick={() => setCycle(c)}
                      >
                        {t(`subscription.cycle.${c}` as TranslationKey)}
                      </button>
                    ))}
                  </div>
                </div>

                <dl className="mm-register-summary">
                  <div>
                    <dt>{isAm ? 'ባለቤት' : 'Owner'}</dt>
                    <dd>{`${form.firstName} ${form.lastName}` || '—'}</dd>
                  </div>
                  <div>
                    <dt>{isAm ? 'ኢሜይል' : 'Email'}</dt>
                    <dd>{form.email || '—'}</dd>
                  </div>
                  <div>
                    <dt>{isAm ? 'ስልክ' : 'Phone'}</dt>
                    <dd>{form.phone || '—'}</dd>
                  </div>
                  <div>
                    <dt>{isAm ? 'ንግድ' : 'Business'}</dt>
                    <dd>{form.businessName || '—'}</dd>
                  </div>
                  <div>
                    <dt>{isAm ? 'ዘርፍ' : 'Industry'}</dt>
                    <dd>{INDUSTRIES.find((i) => i.id === form.industry)?.label ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>{isAm ? 'ዕቅድ' : 'Plan'}</dt>
                    <dd>
                      {t(selectedPlan.nameKey as TranslationKey)} ·{' '}
                      {t(`subscription.cycle.${cycle}` as TranslationKey)}
                    </dd>
                  </div>
                  <div>
                    <dt>{isAm ? 'ፈተና' : 'Trial'}</dt>
                    <dd>14 days free trial</dd>
                  </div>
                </dl>
              </section>
            ) : null}

            {error ? (
              <div className="auth__api-error" role="alert">
                <p style={{ margin: 0 }}>{error}</p>
                {conflictKind ? (
                  <>
                    <p className="auth__conflict-hint">
                      {conflictKind === 'phone'
                        ? 'This phone number is already registered to an account.'
                        : conflictKind === 'email'
                          ? 'This email address is already registered to an account.'
                          : 'Your email address or phone number may already be registered.'}
                    </p>
                    <div className="auth__conflict-actions">
                      <button
                        type="button"
                        className="auth__conflict-btn"
                        onClick={() => {
                          setStep(1);
                          setError(null);
                          setConflictKind(null);
                        }}
                      >
                        Edit account details
                      </button>
                      <Link to="/login">Sign in</Link>
                      <Link to="/forgot-password">Forgot password?</Link>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            <div className="mm-step-actions" data-tour="register-actions">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setError(null);
                    setStep((s) => (s === 3 ? 2 : 1));
                  }}
                >
                  {isAm ? 'ተመለስ' : 'Back'}
                </Button>
              ) : null}

              {step < 3 ? (
                <Button type="submit">{isAm ? 'ቀጥል' : 'Continue'}</Button>
              ) : (
                <Button type="submit" loading={submitting} disabled={submitting}>
                  {submitting
                    ? t('auth.register.submitting')
                    : isAm
                      ? 'አካውንት ፍጠር እና ኢሜይል አረጋግጥ'
                      : 'Create Account & Verify Email'}
                </Button>
              )}
            </div>
          </form>

          <footer className="auth__panel-foot mm-auth__foot">
            <Link to="/login">{t('auth.register.backLogin')}</Link>
            <Link to="/">Back to home</Link>
          </footer>
        </section>
      </div>
      <GuidedTour />
    </main>
  );
}

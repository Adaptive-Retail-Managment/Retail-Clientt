import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { apiInitializePayment } from '../../../lib/api-payments';
import { ApiHttpError } from '../../../lib/api-client';
import { Spinner } from '../../../components/ui';
import '../subscription.css';

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'redirecting' };

/**
 * Payment initialization page for registration flow.
 * Redirects to Chapa checkout after successful payment initialization.
 */
export function PaymentInitializePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // One user action = one initialize call. Guards against effect re-runs
  // (StrictMode/remount) sending duplicate requests for the same checkout.
  const started = useRef(false);

  const businessId = params.get('businessId');
  const planCode = params.get('planCode');
  const billingCycle = params.get('billingCycle') as 'MONTHLY' | 'ANNUAL' | null;
  const idempotencyKey = params.get('idempotencyKey');

  useEffect(() => {
    if (started.current) return;
    if (!businessId || !planCode || !billingCycle) {
      setState({ kind: 'error', message: t('payment.initialize.missingParams') });
      return;
    }
    started.current = true;

    apiInitializePayment({
      businessId,
      planCode,
      billingCycle,
      idempotencyKey: idempotencyKey ?? undefined,
    })
      .then((res) => {
        if (res.checkoutUrl) {
          setState({ kind: 'redirecting' });
          window.location.href = res.checkoutUrl;
        } else {
          setState({ kind: 'error', message: t('payment.initialize.noCheckoutUrl') });
        }
      })
      .catch((err) => {
        // Surface the server's problem-detail message (e.g. "a payment is
        // already in progress", "plan change scheduled") when present —
        // it is more actionable than the generic fallback.
        setState({
          kind: 'error',
          message:
            err instanceof ApiHttpError && err.message
              ? err.message
              : t('payment.initialize.error'),
        });
      });
  }, [businessId, planCode, billingCycle, idempotencyKey, t]);

  return (
    <main className="status-page">
      <section className="card">
        {state.kind === 'loading' ? (
          <>
            <Spinner label={t('payment.initialize.loading')} />
            <p className="lede">{t('payment.initialize.loadingBody')}</p>
          </>
        ) : state.kind === 'redirecting' ? (
          <>
            <h1>{t('payment.initialize.redirecting')}</h1>
            <p className="lede">{t('payment.initialize.redirectingBody')}</p>
          </>
        ) : (
          <>
            <h1>{t('payment.initialize.error')}</h1>
            <p className="lede">{state.message}</p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => navigate('/register')}
            >
              {t('payment.initialize.back')}
            </button>
          </>
        )}
      </section>
    </main>
  );
}

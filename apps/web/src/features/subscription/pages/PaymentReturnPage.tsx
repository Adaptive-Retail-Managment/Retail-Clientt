import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession } from '../../../app/contexts/session';
import { apiVerifyPayment, type VerifyPaymentResponse } from '../../../lib/api-payments';
import type { TranslationKey } from '../../../lib/i18n/en';
import { ApiHttpError } from '../../../lib/api-client';
import '../subscription.css';

type ReturnState =
  | { kind: 'verifying' }
  | { kind: 'done'; status: VerifyPaymentResponse['status'] }
  | { kind: 'unauthenticated' }
  | { kind: 'error' };

/**
 * Chapa browser return URL (/payment/return?tx_ref=…). The query params are
 * NEVER trusted — the page calls POST /v1/payments/verify which confirms
 * the transaction with Chapa server-side before any subscription state
 * changes. Verification is idempotent, so refreshes and duplicate visits
 * are safe.
 */
export function PaymentReturnPage() {
  const { t } = useTranslation();
  const { session, refreshSession } = useSession();
  const [params] = useSearchParams();
  const txRef = params.get('tx_ref') ?? '';
  const [state, setState] = useState<ReturnState>({ kind: 'verifying' });
  const started = useRef(false);

  const authenticated = session.status === 'authenticated';

  useEffect(() => {
    if (started.current) return;
    if (!txRef) {
      setState({ kind: 'error' });
      return;
    }
    if (session.status === 'loading') return;
    if (!authenticated) {
      setState({ kind: 'unauthenticated' });
      return;
    }
    started.current = true;
    // Only tx_ref is known here — the API resolves which business the
    // attempt belongs to (owners may hold several businesses).
    apiVerifyPayment({ txRef })
      .then((res) => {
        setState({ kind: 'done', status: res.status });
        // A verified payment may have changed the plan — re-pull
        // memberships so plan entitlements reflect the new subscription.
        void refreshSession();
      })
      .catch((err) => {
        // 401/network → ask the user to sign in and retry from the app.
        setState({
          kind:
            err instanceof ApiHttpError && err.kind === 'unauthorized'
              ? 'unauthenticated'
              : 'error',
        });
      });
  }, [txRef, authenticated, session.status, refreshSession]);

  const statusKey =
    state.kind === 'done'
      ? (`payment.return.${state.status.toLowerCase()}` as TranslationKey)
      : null;

  return (
    <main className="status-page">
      <section className="card">
        {state.kind === 'verifying' ? (
          <>
            <h1>{t('payment.return.verifying')}</h1>
            <p className="lede">{t('payment.return.verifyingBody')}</p>
          </>
        ) : state.kind === 'done' && statusKey ? (
          <>
            <h1>{t(statusKey)}</h1>
            <p className="lede">
              {t(
                (state.status === 'SUCCESS'
                  ? 'payment.return.successBody'
                  : state.status === 'PENDING'
                    ? 'payment.return.pendingBody'
                    : 'payment.return.failedBody') as TranslationKey,
              )}
            </p>
            <p>
              <Link to="/app" className="btn btn--primary">
                {t('payment.return.goToApp')}
              </Link>
            </p>
          </>
        ) : state.kind === 'unauthenticated' ? (
          <>
            <h1>{t('payment.return.signInTitle')}</h1>
            <p className="lede">{t('payment.return.signInBody')}</p>
            <p>
              <Link to="/login" className="btn btn--primary">
                {t('auth.signIn')}
              </Link>
            </p>
          </>
        ) : (
          <>
            <h1>{t('payment.return.error')}</h1>
            <p className="lede">{t('payment.return.errorBody')}</p>
            <p>
              <Link to="/app" className="btn btn--primary">
                {t('payment.return.goToApp')}
              </Link>
            </p>
          </>
        )}
        {txRef ? <p className="subscription-pending__meta">{txRef}</p> : null}
      </section>
    </main>
  );
}

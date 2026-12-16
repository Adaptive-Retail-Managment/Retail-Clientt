import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useSubscription } from '../hooks/use-subscription';
import {
  SUBSCRIPTION_PLANS,
  findPlan,
  priceFor,
  type BillingCycle,
} from '../api/subscription-plans';
import type { SubscriptionStatus } from '../api/subscription.types';
import '../subscription.css';

const STATUS_TONE: Record<SubscriptionStatus, 'success' | 'info' | 'warning' | 'danger'> = {
  trialing: 'info',
  active: 'success',
  past_due: 'warning',
  cancelled: 'danger',
};

function fmtEtb(amount: number, locale: string): string {
  return `${amount.toLocaleString(locale)} ETB`;
}

function fmtDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Subscription & billing — owner-only. Shows the current plan, explicit
 * renewal via payment attempts (no auto-billing), plan comparison in ETB,
 * and payment history. Demo mode simulates payment confirmation.
 */
export function SubscriptionPage() {
  const { t, locale } = useTranslation();
  const { push } = useToast();
  const {
    status,
    snapshot,
    canManage,
    refresh,
    initiatePayment,
    confirmPayment,
    cancelAttempt,
    setCancelAtPeriodEnd,
  } = useSubscription();

  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [payPlanId, setPayPlanId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sub = snapshot?.subscription ?? null;
  const pending = snapshot?.pendingAttempt ?? null;
  const currentPlan = sub ? findPlan(sub.planId) : undefined;

  const planDialogPlan = payPlanId ? findPlan(payPlanId) : undefined;

  const startPayment = async (planId: string, c: BillingCycle) => {
    setBusy(true);
    try {
      const attempt = await initiatePayment(planId, c);
      setPayPlanId(null);
      push(t('subscription.toast.paymentCreated', { ref: attempt.reference }), 'success');
    } catch {
      push(t('subscription.error.paymentPending'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmPending = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await confirmPayment(pending.id);
      push(t('subscription.toast.confirmed'), 'success');
    } catch {
      push(t('subscription.error.generic'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancelPending = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await cancelAttempt(pending.id);
      push(t('subscription.toast.cancelled'), 'info');
    } catch {
      push(t('subscription.error.generic'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleCancel = async () => {
    if (!sub) return;
    setBusy(true);
    try {
      await setCancelAtPeriodEnd(!sub.cancelAtPeriodEnd);
      push(
        t(sub.cancelAtPeriodEnd ? 'subscription.toast.renewalOn' : 'subscription.toast.renewalOff'),
        'info',
      );
    } catch {
      push(t('subscription.error.generic'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const history = useMemo(() => snapshot?.history ?? [], [snapshot]);

  if (!canManage) {
    return (
      <main className="subscription-page">
        <header className="page-header">
          <div>
            <h1>{t('subscription.title')}</h1>
            <p className="page-header__sub">{t('subscription.subtitle')}</p>
          </div>
        </header>
        <EmptyState
          title={t('subscription.forbidden.title')}
          description={t('subscription.forbidden.sub')}
        />
      </main>
    );
  }

  return (
    <main className="subscription-page">
      <header className="page-header">
        <div>
          <h1>{t('subscription.title')}</h1>
          <p className="page-header__sub">{t('subscription.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Button variant="ghost" onClick={refresh}>
            {t('reports.filters.refresh')}
          </Button>
        </div>
      </header>

      {status === 'idle' || status === 'loading' ? (
        <div className="subscription-state" aria-busy="true">
          <Spinner label={t('subscription.loading')} />
        </div>
      ) : status === 'error' || !snapshot ? (
        <EmptyState title={t('subscription.error.generic')} />
      ) : (
        <>
          {pending ? (
            <section className="ui-card subscription-pending">
              <div>
                <h2>{t('subscription.pending.title')}</h2>
                <p className="subscription-pending__meta">
                  {pending.reference} · {fmtEtb(pending.amountEtb, locale)} ·{' '}
                  {t(`subscription.cycle.${pending.cycle}` as TranslationKey)} ·{' '}
                  {t(`subscription.plan.${pending.planId}.name` as TranslationKey)}
                </p>
                <p className="subscription-pending__instructions">
                  {t('subscription.pay.instructions')}
                </p>
              </div>
              <div className="subscription-pending__actions">
                <Button variant="secondary" onClick={() => void cancelPending()} disabled={busy}>
                  {t('subscription.pay.cancel')}
                </Button>
                <Button onClick={() => void confirmPending()} disabled={busy}>
                  {t('subscription.pay.confirm')}
                </Button>
              </div>
            </section>
          ) : null}

          {sub ? (
            <section className="ui-card subscription-current">
              <div className="subscription-current__head">
                <div>
                  <h2>{t('subscription.current.title')}</h2>
                  <p className="subscription-current__plan">
                    {currentPlan ? t(currentPlan.nameKey as TranslationKey) : sub.planId}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[sub.status]}>
                  {t(`subscription.status.${sub.status}` as TranslationKey)}
                </Badge>
              </div>
              <dl className="subscription-current__grid">
                <div>
                  <dt>{t('subscription.current.cycle')}</dt>
                  <dd>{t(`subscription.cycle.${sub.billingCycle}` as TranslationKey)}</dd>
                </div>
                <div>
                  <dt>{t('subscription.current.periodStart')}</dt>
                  <dd>{fmtDate(sub.currentPeriodStart, locale)}</dd>
                </div>
                <div>
                  <dt>
                    {sub.status === 'trialing'
                      ? t('subscription.current.trialEnd')
                      : t('subscription.current.renewsOn')}
                  </dt>
                  <dd>{fmtDate(sub.currentPeriodEnd, locale)}</dd>
                </div>
                <div>
                  <dt>{t('subscription.current.branches')}</dt>
                  <dd>
                    {currentPlan
                      ? t('subscription.current.branchLimit', {
                          max: currentPlan.maxBranches,
                        })
                      : '—'}
                  </dd>
                </div>
              </dl>
              {sub.cancelAtPeriodEnd ? (
                <p className="subscription-current__warn">
                  {t('subscription.current.cancelling', {
                    date: fmtDate(sub.currentPeriodEnd, locale),
                  })}
                </p>
              ) : null}
              <div className="subscription-current__actions">
                {!pending ? (
                  <Button onClick={() => setPayPlanId(sub.planId)}>
                    {t('subscription.actions.renew')}
                  </Button>
                ) : null}
                <Button
                  variant={sub.cancelAtPeriodEnd ? 'secondary' : 'ghost'}
                  onClick={() => void toggleCancel()}
                  disabled={busy || sub.status === 'cancelled'}
                >
                  {t(
                    sub.cancelAtPeriodEnd
                      ? 'subscription.actions.keepPlan'
                      : 'subscription.actions.cancelPlan',
                  )}
                </Button>
              </div>
            </section>
          ) : null}

          <section className="subscription-section">
            <div className="subscription-section__head">
              <div>
                <h2>{t('subscription.plans.title')}</h2>
                <p className="subscription-section__sub">{t('subscription.plans.sub')}</p>
              </div>
              <div
                className="subscription-cycle-toggle"
                role="group"
                aria-label={t('subscription.cycle.label')}
              >
                {(['monthly', 'yearly'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={cycle === c ? 'is-active' : ''}
                    onClick={() => setCycle(c)}
                  >
                    {t(`subscription.cycle.${c}` as TranslationKey)}
                  </button>
                ))}
              </div>
            </div>
            <div className="subscription-plans">
              {SUBSCRIPTION_PLANS.map((p) => {
                const isCurrent = sub?.planId === p.id;
                return (
                  <article
                    key={p.id}
                    className={`subscription-plan${isCurrent ? ' subscription-plan--current' : ''}`}
                  >
                    <header>
                      <h3>{t(p.nameKey as TranslationKey)}</h3>
                      <p className="subscription-plan__tagline">
                        {t(p.taglineKey as TranslationKey)}
                      </p>
                      {isCurrent ? (
                        <Badge tone="success">{t('subscription.plan.current')}</Badge>
                      ) : null}
                    </header>
                    <p className="subscription-plan__price">
                      <strong>{fmtEtb(priceFor(p, cycle), locale)}</strong>
                      <span>
                        /{' '}
                        {t(
                          cycle === 'yearly'
                            ? 'subscription.cycle.perYear'
                            : 'subscription.cycle.perMonth',
                        )}
                      </span>
                    </p>
                    <ul className="subscription-plan__features">
                      {p.featureKeys.map((fk) => (
                        <li key={fk}>{t(fk as TranslationKey)}</li>
                      ))}
                      <li>{t('subscription.feature.branches', { max: p.maxBranches })}</li>
                    </ul>
                    <Button
                      variant={isCurrent ? 'secondary' : 'primary'}
                      disabled={!!pending || busy}
                      onClick={() => setPayPlanId(p.id)}
                    >
                      {t(isCurrent ? 'subscription.plan.renewCta' : 'subscription.plan.chooseCta')}
                    </Button>
                  </article>
                );
              })}
            </div>
            <p className="subscription-note">{t('subscription.plans.note')}</p>
          </section>

          <section className="subscription-section">
            <h2>{t('subscription.history.title')}</h2>
            {history.length === 0 ? (
              <EmptyState title={t('subscription.history.empty')} />
            ) : (
              <div className="ui-card subscription-table-wrap">
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('subscription.history.col.date')}</TH>
                      <TH>{t('subscription.history.col.type')}</TH>
                      <TH>{t('subscription.history.col.plan')}</TH>
                      <TH>{t('subscription.history.col.amount')}</TH>
                      <TH>{t('subscription.history.col.status')}</TH>
                      <TH>{t('subscription.history.col.ref')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {history.map((h) => (
                      <TR key={h.id}>
                        <TD>{fmtDate(h.at, locale)}</TD>
                        <TD>{t(`subscription.history.kind.${h.kind}` as TranslationKey)}</TD>
                        <TD>
                          {h.planId
                            ? t(`subscription.plan.${h.planId}.name` as TranslationKey)
                            : '—'}
                        </TD>
                        <TD>{h.amountEtb !== undefined ? fmtEtb(h.amountEtb, locale) : '—'}</TD>
                        <TD>
                          {h.status ? (
                            <Badge
                              tone={
                                h.status === 'paid'
                                  ? 'success'
                                  : h.status === 'pending'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {t(`subscription.payStatus.${h.status}` as TranslationKey)}
                            </Badge>
                          ) : (
                            '—'
                          )}
                        </TD>
                        <TD>
                          <code>{h.reference ?? '—'}</code>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}

      <Dialog
        open={payPlanId !== null}
        onClose={() => setPayPlanId(null)}
        title={t('subscription.pay.dialogTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayPlanId(null)}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button
              onClick={() => void startPayment(payPlanId!, cycle)}
              disabled={busy || !planDialogPlan}
            >
              {t('subscription.pay.confirmStart')}
            </Button>
          </>
        }
      >
        {planDialogPlan ? (
          <div className="subscription-pay-dialog">
            <p>
              {t(`subscription.plan.${planDialogPlan.id}.name` as TranslationKey)} ·{' '}
              {fmtEtb(priceFor(planDialogPlan, cycle), locale)} ·{' '}
              {t(`subscription.cycle.${cycle}` as TranslationKey)}
            </p>
            <div
              className="subscription-cycle-toggle"
              role="group"
              aria-label={t('subscription.cycle.label')}
            >
              {(['monthly', 'yearly'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={cycle === c ? 'is-active' : ''}
                  onClick={() => setCycle(c)}
                >
                  {t(`subscription.cycle.${c}` as TranslationKey)}
                </button>
              ))}
            </div>
            <p className="subscription-note">{t('subscription.pay.noAutoRenew')}</p>
          </div>
        ) : null}
      </Dialog>
    </main>
  );
}

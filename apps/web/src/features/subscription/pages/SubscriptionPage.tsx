import { useEffect, useMemo, useState } from 'react';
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
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import {
  SUBSCRIPTION_PLANS,
  findPlan,
  priceFor,
  type BillingCycle,
} from '../api/subscription-plans';
import {
  discountAmountFor,
  discountPercentFor,
  finalAmountFor,
} from '../api/multi-business-discounts';
import { apiGetSubscriptionPricing, type ApiPricingQuotes } from '../../../lib/api-payments';
import {
  PLAN_COMPARISON_ROWS,
  gainedFeatureKeys,
  lostFeatureKeys,
  planComparisonCell,
  planRank,
} from '../api/plan-comparison';
import type { SubscriptionStatus } from '../api/subscription.types';
import { getServiceMode } from '../../../lib/service-mode';
import { getBusinessContextService } from '../../../lib/service-factories';
import { ContextualHelp } from '../../help/components/ContextualHelp';
import '../subscription.css';

const STATUS_TONE: Record<
  SubscriptionStatus,
  'success' | 'info' | 'warning' | 'danger' | 'neutral'
> = {
  trialing: 'info',
  active: 'success',
  past_due: 'warning',
  suspended: 'danger',
  cancelled: 'danger',
  expired: 'neutral',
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
 * `embedded` renders the same surface inside the topbar plan dialog
 * (no page header — the dialog supplies the title).
 */
export function SubscriptionPage({ embedded = false }: { embedded?: boolean } = {}) {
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
    schedulePlanChange,
    cancelPlanChange,
    simulateCheckoutOutcome,
  } = useSubscription();

  const { workspace } = useWorkspace();
  const { session } = useSession();
  const businessId = workspace.activeBusinessId;
  const isApi = getServiceMode() === 'api';

  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  // API mode: server-authoritative price quotes incl. multi-business
  // discount. Demo mode computes the same math from the mirrored tiers.
  const [quotes, setQuotes] = useState<ApiPricingQuotes | null>(null);
  const [payPlanId, setPayPlanId] = useState<string | null>(null);
  const [downgradePlanId, setDowngradePlanId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoBranchCount, setDemoBranchCount] = useState<number | null>(null);

  const sub = snapshot?.subscription ?? null;
  const pending = snapshot?.pendingAttempt ?? null;
  const pendingChange = snapshot?.pendingPlanChange ?? null;
  const currentPlan = sub ? findPlan(sub.planId) : undefined;
  // Downgrades are scheduled, never paid immediately — only an ACTIVE,
  // non-cancelling subscription can hold a pending plan change.
  const canScheduleChange = sub?.status === 'active' && !sub.cancelAtPeriodEnd;

  // Usage against the only defined quota (active branches). API mode gets
  // real counts from the subscription overview; demo mode resolves the
  // seeded profile's branch list. No other quotas exist — none are shown.
  useEffect(() => {
    if (getServiceMode() !== 'demo' || !businessId) {
      setDemoBranchCount(null);
      return;
    }
    let cancelled = false;
    void getBusinessContextService()
      .listProfiles()
      .then((profiles) => {
        if (cancelled) return;
        const profile = profiles.find((p) => p.businessId === businessId);
        setDemoBranchCount(profile ? profile.branches.length : null);
      })
      .catch(() => setDemoBranchCount(null));
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const branchUsage =
    snapshot?.usage ??
    (demoBranchCount !== null && currentPlan
      ? { activeBranches: demoBranchCount, branchLimit: currentPlan.maxBranches }
      : null);

  const planDialogPlan = payPlanId ? findPlan(payPlanId) : undefined;
  const downgradeDialogPlan = downgradePlanId ? findPlan(downgradePlanId) : undefined;

  // Multi-business discount resolution for display. API: the pricing
  // endpoint returns per-plan breakdowns; demo: mirrored tier math over
  // the session's membership count.
  const demoEligible = session.memberships.length;
  const demoDiscountPercent = isApi ? 0 : discountPercentFor(demoEligible);

  useEffect(() => {
    if (!isApi || !businessId || !canManage) {
      setQuotes(null);
      return;
    }
    let cancelled = false;
    apiGetSubscriptionPricing(businessId, cycle === 'yearly' ? 'ANNUAL' : 'MONTHLY')
      .then((q) => {
        if (!cancelled) setQuotes(q);
      })
      .catch(() => {
        if (!cancelled) setQuotes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isApi, businessId, canManage, cycle]);

  const displayPrice = (
    planId: string,
  ): { final: number; list: number; percent: number; discountAmount: number } => {
    const plan = findPlan(planId);
    if (!plan) return { final: 0, list: 0, percent: 0, discountAmount: 0 };
    const list = priceFor(plan, cycle);
    const quote = quotes?.plans.find((p) => p.planCode === planId);
    if (quote) {
      return {
        final: quote.finalAmount,
        list: quote.listAmount,
        percent: quote.discountPercent,
        discountAmount: quote.discountAmount,
      };
    }
    const percent = demoDiscountPercent;
    return {
      final: finalAmountFor(list, percent),
      list,
      percent,
      discountAmount: discountAmountFor(list, percent),
    };
  };
  const discountBanner = isApi
    ? quotes && quotes.discountPercent > 0
      ? { count: quotes.eligibleBusinesses, percent: quotes.discountPercent }
      : null
    : demoDiscountPercent > 0
      ? { count: demoEligible, percent: demoDiscountPercent }
      : null;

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

  // Demo-only: resolve the simulated Chapa checkout with an explicit outcome.
  const simulateOutcome = async (outcome: 'success' | 'failed' | 'cancelled') => {
    if (!pending || !simulateCheckoutOutcome) return;
    setBusy(true);
    try {
      await simulateCheckoutOutcome(pending.id, outcome);
      push(
        outcome === 'success'
          ? t('subscription.toast.confirmed')
          : t('subscription.toast.cancelled'),
        outcome === 'success' ? 'success' : 'info',
      );
    } catch {
      push(t('subscription.error.generic'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmDowngrade = async () => {
    if (!downgradePlanId) return;
    setBusy(true);
    try {
      const change = await schedulePlanChange(downgradePlanId);
      setDowngradePlanId(null);
      push(
        t('subscription.toast.downgradeScheduled', { date: fmtDate(change.effectiveAt, locale) }),
        'success',
      );
    } catch {
      push(t('subscription.error.planChange'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancelScheduledChange = async () => {
    setBusy(true);
    try {
      await cancelPlanChange();
      push(t('subscription.toast.downgradeCancelled'), 'info');
    } catch {
      push(t('subscription.error.planChange'), 'error');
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
        {embedded ? null : (
          <header className="page-header">
            <div>
              <h1>{t('subscription.title')}</h1>
              <p className="page-header__sub">{t('subscription.subtitle')}</p>
            </div>
          </header>
        )}
        <EmptyState
          title={t('subscription.forbidden.title')}
          description={t('subscription.forbidden.sub')}
        />
      </main>
    );
  }

  return (
    <main className="subscription-page">
      {embedded ? (
        <div className="subscription-embedded__bar">
          <Button variant="ghost" onClick={refresh}>
            {t('reports.filters.refresh')}
          </Button>
        </div>
      ) : (
        <header className="page-header" data-tour="subscription-header">
          <div>
            <h1>
              {t('subscription.title')}
              <ContextualHelp termId="subscriptionPlan" />
            </h1>
            <p className="page-header__sub">{t('subscription.subtitle')}</p>
          </div>
          <div className="page-header__actions">
            <Button variant="ghost" onClick={refresh}>
              {t('reports.filters.refresh')}
            </Button>
          </div>
        </header>
      )}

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
                  {t(pending.instructionsKey as TranslationKey)}
                </p>
              </div>
              {pending.provider === 'chapa' && simulateCheckoutOutcome ? (
                <div className="subscription-pending__sim">
                  <span className="subscription-pending__sim-label">
                    {t('subscription.pay.simulated')}
                  </span>
                  <div className="subscription-pending__actions">
                    <Button
                      variant="secondary"
                      onClick={() => void simulateOutcome('cancelled')}
                      disabled={busy}
                    >
                      {t('subscription.pay.simCancel')}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => void simulateOutcome('failed')}
                      disabled={busy}
                    >
                      {t('subscription.pay.simFail')}
                    </Button>
                    <Button onClick={() => void simulateOutcome('success')} disabled={busy}>
                      {t('subscription.pay.simSuccess')}
                    </Button>
                  </div>
                </div>
              ) : null}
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
                  <dt>{t('subscription.current.price')}</dt>
                  <dd>
                    {currentPlan
                      ? `${fmtEtb(priceFor(currentPlan, sub.billingCycle), locale)} / ${t(
                          sub.billingCycle === 'yearly'
                            ? 'subscription.cycle.perYear'
                            : 'subscription.cycle.perMonth',
                        )}`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{t('subscription.current.cycle')}</dt>
                  <dd>{t(`subscription.cycle.${sub.billingCycle}` as TranslationKey)}</dd>
                </div>
                <div>
                  <dt>{t('subscription.current.startDate')}</dt>
                  <dd>{fmtDate(sub.createdAt, locale)}</dd>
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
                    {branchUsage?.branchLimit != null
                      ? t('subscription.current.branchUsage', {
                          used: branchUsage.activeBranches,
                          max: branchUsage.branchLimit,
                        })
                      : currentPlan
                        ? t('subscription.current.branchLimit', {
                            max: currentPlan.maxBranches,
                          })
                        : '—'}
                  </dd>
                </div>
              </dl>
              <p className="subscription-current__hint">
                {t(`subscription.statusHint.${sub.status}` as TranslationKey)}
              </p>
              {sub.cancelAtPeriodEnd ? (
                <p className="subscription-current__warn">
                  {t('subscription.current.cancelling', {
                    date: fmtDate(sub.currentPeriodEnd, locale),
                  })}
                </p>
              ) : null}
              {pendingChange ? (
                <div className="subscription-current__warn subscription-pending-change">
                  <strong>{t('subscription.downgrade.pendingTitle')}</strong>
                  <p>
                    {t('subscription.downgrade.pendingBody', {
                      plan: (() => {
                        const p = pendingChange.planCode
                          ? findPlan(pendingChange.planCode)
                          : undefined;
                        return p ? t(p.nameKey as TranslationKey) : pendingChange.planName;
                      })(),
                      date: fmtDate(pendingChange.effectiveAt, locale),
                      price:
                        pendingChange.renewalAmount != null
                          ? fmtEtb(pendingChange.renewalAmount, locale)
                          : '—',
                    })}
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => void cancelScheduledChange()}
                    disabled={busy}
                  >
                    {t('subscription.downgrade.cancelCta')}
                  </Button>
                </div>
              ) : null}
              <div className="subscription-current__actions">
                {!pending ? (
                  <Button onClick={() => setPayPlanId(pendingChange?.planCode ?? sub.planId)}>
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
          ) : (
            <section className="ui-card subscription-current">
              <h2>{t('subscription.none.title')}</h2>
              <p className="lede">{t('subscription.none.body')}</p>
              {!pending ? (
                <div className="subscription-current__actions">
                  <Button onClick={() => setPayPlanId(SUBSCRIPTION_PLANS[0]!.id)}>
                    {t('subscription.none.cta')}
                  </Button>
                </div>
              ) : null}
            </section>
          )}

          {discountBanner ? (
            <section className="ui-card subscription-discount-banner">
              <p>{t('subscription.discount.banner', discountBanner)}</p>
            </section>
          ) : null}

          <section className="subscription-section">
            <div className="subscription-section__head">
              <div>
                <h2>{t('subscription.compare.title')}</h2>
                <p className="subscription-section__sub">{t('subscription.compare.sub')}</p>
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
            <div className="ui-card subscription-table-wrap">
              <Table>
                <THead>
                  <TR>
                    <TH>{t('subscription.compare.col.feature')}</TH>
                    {SUBSCRIPTION_PLANS.map((p) => (
                      <TH
                        key={p.id}
                        className={sub?.planId === p.id ? 'subscription-compare__current' : ''}
                      >
                        <div className="subscription-compare__plan">
                          <span>{t(p.nameKey as TranslationKey)}</span>
                          {sub?.planId === p.id ? (
                            <Badge tone="success">{t('subscription.plan.current')}</Badge>
                          ) : null}
                          <span className="subscription-compare__price">
                            {(() => {
                              const dp = displayPrice(p.id);
                              return dp.percent > 0 ? (
                                <>
                                  <s>{fmtEtb(dp.list, locale)}</s>{' '}
                                  <strong>{fmtEtb(dp.final, locale)}</strong>
                                  <Badge tone="success">
                                    {t('subscription.discount.applied', { percent: dp.percent })}
                                  </Badge>
                                </>
                              ) : (
                                fmtEtb(dp.final, locale)
                              );
                            })()}
                            {' / '}
                            {t(
                              cycle === 'yearly'
                                ? 'subscription.cycle.perYear'
                                : 'subscription.cycle.perMonth',
                            )}
                          </span>
                        </div>
                      </TH>
                    ))}
                  </TR>
                </THead>
                <TBody>
                  {PLAN_COMPARISON_ROWS.map((row) => (
                    <TR key={row.key}>
                      <TD>{t(row.labelKey)}</TD>
                      {SUBSCRIPTION_PLANS.map((p) => {
                        const cell = planComparisonCell(p, row);
                        return (
                          <TD
                            key={p.id}
                            className={sub?.planId === p.id ? 'subscription-compare__current' : ''}
                          >
                            {row.kind === 'limit' ? (
                              <strong>{cell}</strong>
                            ) : cell ? (
                              <span
                                className="subscription-compare__yes"
                                aria-label={t('subscription.compare.included')}
                              >
                                ✓
                              </span>
                            ) : (
                              <span
                                className="subscription-compare__no"
                                aria-label={t('subscription.compare.notIncluded')}
                              >
                                —
                              </span>
                            )}
                          </TD>
                        );
                      })}
                    </TR>
                  ))}
                  <TR>
                    <TD />
                    {SUBSCRIPTION_PLANS.map((p) => {
                      const isCurrent = sub?.planId === p.id;
                      const isLower = sub ? planRank(p.id) < planRank(sub.planId) : false;
                      return (
                        <TD key={p.id} className={isCurrent ? 'subscription-compare__current' : ''}>
                          <Button
                            variant={isCurrent ? 'secondary' : 'primary'}
                            disabled={!!pending || busy || (isLower && !canScheduleChange)}
                            onClick={() =>
                              isLower && canScheduleChange
                                ? setDowngradePlanId(p.id)
                                : setPayPlanId(p.id)
                            }
                          >
                            {t(
                              isCurrent
                                ? 'subscription.plan.renewCta'
                                : isLower
                                  ? 'subscription.plan.downgradeCta'
                                  : 'subscription.plan.chooseCta',
                            )}
                          </Button>
                        </TD>
                      );
                    })}
                  </TR>
                </TBody>
              </Table>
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
            <dl className="subscription-pay-summary">
              <div>
                <dt>{t('subscription.pay.currentPlan')}</dt>
                <dd>
                  {currentPlan
                    ? `${t(currentPlan.nameKey as TranslationKey)} · ${fmtEtb(priceFor(currentPlan, cycle), locale)}`
                    : t('subscription.none.title')}
                </dd>
              </div>
              <div>
                <dt>{t('subscription.pay.selectedPlan')}</dt>
                <dd>
                  {t(planDialogPlan.nameKey as TranslationKey)} ·{' '}
                  {fmtEtb(displayPrice(planDialogPlan.id).final, locale)} ·{' '}
                  {t(`subscription.cycle.${cycle}` as TranslationKey)}
                </dd>
              </div>
              {displayPrice(planDialogPlan.id).percent > 0 ? (
                <>
                  <div>
                    <dt>{t('subscription.discount.listPrice')}</dt>
                    <dd>
                      <s>{fmtEtb(displayPrice(planDialogPlan.id).list, locale)}</s>
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t('subscription.discount.applied', {
                        percent: displayPrice(planDialogPlan.id).percent,
                      })}
                    </dt>
                    <dd>−{fmtEtb(displayPrice(planDialogPlan.id).discountAmount, locale)}</dd>
                  </div>
                </>
              ) : null}
              {currentPlan && currentPlan.id !== planDialogPlan.id ? (
                <div>
                  <dt>{t('subscription.pay.priceDiff')}</dt>
                  <dd>
                    {fmtEtb(
                      displayPrice(planDialogPlan.id).final - displayPrice(currentPlan.id).final,
                      locale,
                    )}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>{t('subscription.pay.branchCapacity')}</dt>
                <dd>
                  {currentPlan
                    ? `${currentPlan.maxBranches} → ${planDialogPlan.maxBranches}`
                    : `${planDialogPlan.maxBranches}`}
                </dd>
              </div>
            </dl>
            {currentPlan && planRank(planDialogPlan.id) > planRank(currentPlan.id) ? (
              <div className="subscription-pay__gains">
                <strong>{t('subscription.pay.newEntitlements')}</strong>
                <ul>
                  {gainedFeatureKeys(currentPlan, planDialogPlan).map((fk) => (
                    <li key={fk}>{t(fk as TranslationKey)}</li>
                  ))}
                  {planDialogPlan.maxBranches > currentPlan.maxBranches ? (
                    <li>
                      {t('subscription.feature.branches', { max: planDialogPlan.maxBranches })}
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : null}
            {currentPlan && planRank(planDialogPlan.id) < planRank(currentPlan.id) ? (
              <div className="subscription-pay__downgrade">
                <strong>{t('subscription.pay.downgradeTitle')}</strong>
                <p>{t('subscription.pay.downgradeBody')}</p>
                <ul>
                  {lostFeatureKeys(currentPlan, planDialogPlan).map((fk) => (
                    <li key={fk}>{t(fk as TranslationKey)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="subscription-note">{t('subscription.pay.noAutoRenew')}</p>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={downgradePlanId !== null}
        onClose={() => setDowngradePlanId(null)}
        title={t('subscription.downgrade.dialogTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDowngradePlanId(null)}>
              {t('ui.dialog.cancel')}
            </Button>
            <Button onClick={() => void confirmDowngrade()} disabled={busy || !downgradeDialogPlan}>
              {t('subscription.downgrade.confirmCta')}
            </Button>
          </>
        }
      >
        {downgradeDialogPlan && currentPlan && sub ? (
          <div className="subscription-pay-dialog">
            <dl className="subscription-pay-summary">
              <div>
                <dt>{t('subscription.pay.currentPlan')}</dt>
                <dd>{t(currentPlan.nameKey as TranslationKey)}</dd>
              </div>
              <div>
                <dt>{t('subscription.downgrade.targetPlan')}</dt>
                <dd>{t(downgradeDialogPlan.nameKey as TranslationKey)}</dd>
              </div>
              <div>
                <dt>{t('subscription.downgrade.effectiveDate')}</dt>
                <dd>{fmtDate(sub.currentPeriodEnd, locale)}</dd>
              </div>
              <div>
                <dt>{t('subscription.downgrade.renewalPrice')}</dt>
                <dd>
                  {fmtEtb(priceFor(downgradeDialogPlan, sub.billingCycle), locale)} /{' '}
                  {t(
                    sub.billingCycle === 'yearly'
                      ? 'subscription.cycle.perYear'
                      : 'subscription.cycle.perMonth',
                  )}
                </dd>
              </div>
            </dl>
            <div className="subscription-pay__downgrade">
              <strong>{t('subscription.pay.downgradeTitle')}</strong>
              <p>{t('subscription.pay.downgradeBody')}</p>
              <ul>
                {lostFeatureKeys(currentPlan, downgradeDialogPlan).map((fk) => (
                  <li key={fk}>{t(fk as TranslationKey)}</li>
                ))}
              </ul>
            </div>
            <p className="subscription-note">{t('subscription.downgrade.noRefund')}</p>
          </div>
        ) : null}
      </Dialog>
    </main>
  );
}

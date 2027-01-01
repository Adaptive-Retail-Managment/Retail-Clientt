import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  SelectField,
  Table,
  TBody,
  TD,
  THead,
  TH,
  TR,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import { formatDate, formatDateTime, formatETB } from '../../../lib/format';
import {
  apiPlatformEntitlements,
  apiPlatformPlans,
  apiPlatformSetSubscriptionCancel,
  apiPlatformSubscriptionDetail,
  apiPlatformSubscriptions,
  type Paged,
  type PlatformEntitlementPlan,
  type PlatformPlan,
  type PlatformSubscriptionDetail,
  type PlatformSubscriptionRow,
} from '../api/platform-admin.service';
import { PaDetailGrid, PaDetailItem, PaPager, ViewerDialog, statusTone } from './platform-ui';
import '../platform-admin.css';

const PAGE_SIZE = 15;
const SUB_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELLED',
  'EXPIRED',
] as const;
const BILLING_CYCLES = ['MONTHLY', 'YEARLY'] as const;

type LoadState = 'loading' | 'ready' | 'error';

function useSubscriptions(params: {
  status?: string;
  billingCycle?: string;
  plan?: string;
  page: number;
  enabled: boolean;
}) {
  const [state, setState] = useState<LoadState>('loading');
  const [result, setResult] = useState<Paged<PlatformSubscriptionRow> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!params.enabled) return;
    let cancelled = false;
    setState('loading');
    apiPlatformSubscriptions({ ...params, pageSize: PAGE_SIZE })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.enabled, params.status, params.billingCycle, params.plan, params.page, nonce]);

  return { state, result, reload: () => setNonce((n) => n + 1) };
}

export function SubscriptionsTable({
  rows,
  onOpen,
}: {
  rows: PlatformSubscriptionRow[];
  onOpen: (sub: PlatformSubscriptionRow) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-card pa-scroll-table">
      <Table>
        <THead>
          <TR>
            <TH>{t('platform.subscriptions.col.business')}</TH>
            <TH>{t('platform.subscriptions.col.plan')}</TH>
            <TH>{t('platform.subscriptions.col.cycle')}</TH>
            <TH>{t('platform.subscriptions.col.periodStart')}</TH>
            <TH>{t('platform.subscriptions.col.periodEnd')}</TH>
            <TH>{t('platform.subscriptions.col.trialEnd')}</TH>
            <TH>{t('platform.subscriptions.col.status')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {rows.map((s) => (
            <TR key={s.id}>
              <TD>
                <strong>{s.business.name}</strong>
                <div className="platform-muted">{s.business.slug}</div>
              </TD>
              <TD>{s.plan.name}</TD>
              <TD>{s.billingCycle}</TD>
              <TD>{s.currentPeriodStart ? formatDate(s.currentPeriodStart) : '—'}</TD>
              <TD>{s.currentPeriodEnd ? formatDate(s.currentPeriodEnd) : '—'}</TD>
              <TD>{s.trialEndsAt ? formatDate(s.trialEndsAt) : '—'}</TD>
              <TD>
                <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                {s.cancelAtPeriodEnd ? (
                  <div className="platform-muted">{t('platform.subscriptions.cancelAtEnd')}</div>
                ) : null}
              </TD>
              <TD>
                <Button variant="secondary" className="btn--sm" onClick={() => onOpen(s)}>
                  {t('platform.common.view')}
                </Button>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

/** Subscription detail + lifecycle viewer (read + cancel-at-period-end action). */
export function SubscriptionDetailDialog({
  subscriptionId,
  onClose,
  onChanged,
}: {
  subscriptionId: string | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [detail, setDetail] = useState<PlatformSubscriptionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!subscriptionId) return;
    let cancelled = false;
    setState('loading');
    setConfirming(false);
    setError(null);
    apiPlatformSubscriptionDetail(subscriptionId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [subscriptionId, nonce]);

  const canToggleCancel =
    detail !== null && !['CANCELLED', 'EXPIRED', 'SUSPENDED'].includes(detail.status);

  const toggleCancel = async () => {
    if (!detail) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiPlatformSetSubscriptionCancel(detail.id, !detail.cancelAtPeriodEnd);
      setConfirming(false);
      setNonce((n) => n + 1);
      onChanged?.();
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ViewerDialog
      open={subscriptionId !== null}
      onClose={onClose}
      title={detail ? `${detail.business.name} — ${detail.plan.name}` : ''}
      description={detail ? `${detail.id}` : undefined}
      state={state}
      onRefresh={() => setNonce((n) => n + 1)}
      footer={
        canToggleCancel ? (
          <Button
            variant={detail?.cancelAtPeriodEnd ? 'secondary' : 'danger'}
            className="btn--sm"
            onClick={toggleCancel}
            loading={busy}
            disabled={busy}
          >
            {confirming
              ? t('platform.common.confirm')
              : detail?.cancelAtPeriodEnd
                ? t('platform.subs.unscheduleCancel')
                : t('platform.subs.scheduleCancel')}
          </Button>
        ) : undefined
      }
    >
      {detail ? (
        <div className="pa-detail-layout">
          {confirming ? (
            <Alert tone="warning" title={t('platform.subs.cancelConfirmTitle')}>
              {detail.cancelAtPeriodEnd
                ? t('platform.subs.unscheduleConfirmBody')
                : t('platform.subs.scheduleConfirmBody')}
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="danger" title={t('platform.error.title')}>
              {error}
            </Alert>
          ) : null}
          <section className="ui-card pa-detail-section">
            <h3>{t('platform.subs.currentSection')}</h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.businesses.col.name')}>
                {detail.business.name}
              </PaDetailItem>
              <PaDetailItem label={t('platform.businesses.col.status')}>
                <Badge tone={statusTone(detail.business.status)}>{detail.business.status}</Badge>
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.plan')}>
                {detail.plan.name} ({detail.plan.code})
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.cycle')}>
                {detail.billingCycle}
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.status')}>
                <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.cancelAtEnd')}>
                {detail.cancelAtPeriodEnd ? t('platform.common.yes') : t('platform.common.no')}
              </PaDetailItem>
              {detail.pendingPlan ? (
                <PaDetailItem label={t('platform.subs.pendingPlan')}>
                  {detail.pendingPlan.name} (
                  {detail.pendingPlanEffectiveAt ? formatDate(detail.pendingPlanEffectiveAt) : '—'})
                </PaDetailItem>
              ) : null}
              <PaDetailItem label={t('platform.subscriptions.col.periodStart')}>
                {detail.currentPeriodStart ? formatDate(detail.currentPeriodStart) : '—'}
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.periodEnd')}>
                {detail.currentPeriodEnd ? formatDate(detail.currentPeriodEnd) : '—'}
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.trialEnd')}>
                {detail.trialEndsAt ? formatDate(detail.trialEndsAt) : '—'}
              </PaDetailItem>
              {detail.graceEndsAt ? (
                <PaDetailItem label={t('platform.subs.graceEnds')}>
                  {formatDate(detail.graceEndsAt)}
                </PaDetailItem>
              ) : null}
              {detail.cancelledAt ? (
                <PaDetailItem label={t('platform.subs.cancelledAt')}>
                  {formatDateTime(detail.cancelledAt)}
                </PaDetailItem>
              ) : null}
              <PaDetailItem label={t('platform.businesses.col.registered')}>
                {formatDateTime(detail.createdAt)}
              </PaDetailItem>
            </PaDetailGrid>
          </section>

          <section className="ui-card pa-detail-section">
            <h3>{t('platform.subs.entitlements')}</h3>
            {detail.plan.features.length === 0 ? (
              <p className="platform-muted">{t('platform.plans.noFeatures')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.plans.col.feature')}</TH>
                    <TH>{t('platform.plans.col.limit')}</TH>
                    <TH>{t('platform.plans.col.unit')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {detail.plan.features.map((f) => (
                    <TR key={f.featureKey}>
                      <TD>{f.featureKey}</TD>
                      <TD>
                        {f.isUnlimited ? t('platform.plans.unlimited') : (f.limitValue ?? '—')}
                      </TD>
                      <TD>{f.unit ?? '—'}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </section>

          <section className="ui-card pa-detail-section">
            <h3>
              {t('platform.subs.history')} ({detail.history.length})
            </h3>
            {detail.history.length === 0 ? (
              <p className="platform-muted">{t('platform.subs.noHistory')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.subs.col.event')}</TH>
                    <TH>{t('platform.subscriptions.col.plan')}</TH>
                    <TH>{t('platform.subs.col.effective')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {detail.history.map((h) => (
                    <TR key={h.id}>
                      <TD>{h.eventType}</TD>
                      <TD>
                        {h.fromPlan ? `${h.fromPlan.name} → ` : ''}
                        {h.toPlan?.name ?? '—'}
                      </TD>
                      <TD>{formatDateTime(h.effectiveAt)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </section>

          <section className="ui-card pa-detail-section">
            <h3>
              {t('platform.business.invoices')} ({detail.invoices.length})
            </h3>
            {detail.invoices.length === 0 ? (
              <p className="platform-muted">{t('platform.business.noInvoices')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.payments.col.ref')}</TH>
                    <TH>{t('platform.payments.col.status')}</TH>
                    <TH>{t('platform.payments.col.amount')}</TH>
                    <TH>{t('platform.payments.col.date')}</TH>
                    <TH>{t('platform.payments.col.paidAt')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {detail.invoices.map((inv) => (
                    <TR key={inv.id}>
                      <TD>{inv.number}</TD>
                      <TD>
                        <Badge tone={statusTone(inv.status)}>{inv.status}</Badge>
                      </TD>
                      <TD>
                        {formatETB(Number(inv.total))} {inv.currency}
                      </TD>
                      <TD>{formatDate(inv.issuedAt)}</TD>
                      <TD>{inv.paidAt ? formatDate(inv.paidAt) : '—'}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </section>
        </div>
      ) : null}
    </ViewerDialog>
  );
}

/** Action Viewer: all subscriptions with plan/status/cycle filters. */
export function SubscriptionsViewer({
  open,
  onClose,
  onOpenDetail,
  initialStatus,
}: {
  open: boolean;
  onClose: () => void;
  onOpenDetail?: (id: string) => void;
  /** Pre-applied subscription status filter. */
  initialStatus?: string;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const [billingCycle, setBillingCycle] = useState('');
  const [plan, setPlan] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PlatformSubscriptionRow | null>(null);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);

  const query = useSubscriptions({
    status: status || undefined,
    billingCycle: billingCycle || undefined,
    plan: plan || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    apiPlatformPlans()
      .then(setPlans)
      .catch(() => setPlans([]));
    setStatus(initialStatus ?? '');
    setBillingCycle('');
    setPlan('');
    setPage(1);
  }, [open, initialStatus]);

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open}
        onClose={onClose}
        title={t('platform.subs.card.overview')}
        description={t('platform.subs.overviewDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.subscriptions.empty')}
        onRefresh={query.reload}
        toolbar={
          <div className="pa-filters">
            <SelectField
              label={t('platform.subscriptions.col.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...SUB_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.subscriptions.col.cycle')}
              value={billingCycle}
              onChange={(e) => {
                setBillingCycle(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...BILLING_CYCLES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.subscriptions.col.plan')}
              value={plan}
              onChange={(e) => {
                setPlan(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...plans.map((p) => ({ value: p.code, label: p.name })),
              ]}
            />
          </div>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <SubscriptionsTable
          rows={rows}
          onOpen={(s) => {
            if (onOpenDetail) {
              onOpenDetail(s.id);
              onClose();
            } else {
              setSelected(s);
            }
          }}
        />
      </ViewerDialog>
      {onOpenDetail ? null : (
        <SubscriptionDetailDialog
          subscriptionId={selected?.id ?? null}
          onClose={() => setSelected(null)}
          onChanged={query.reload}
        />
      )}
    </>
  );
}

/** Action Viewer: plan catalogue — plans, prices and entitlements (read-only; backend has no plan mutation). */
export function PlansViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [plans, setPlans] = useState<PlatformPlan[]>([]);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState('loading');
    apiPlatformPlans()
      .then((data) => {
        if (cancelled) return;
        setPlans(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [open, nonce]);

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      title={t('platform.subs.card.plans')}
      description={t('platform.subs.plansDesc')}
      state={state}
      empty={state === 'ready' && plans.length === 0}
      emptyTitle={t('platform.plans.empty')}
      onRefresh={() => setNonce((n) => n + 1)}
    >
      <div className="pa-detail-layout">
        {plans.map((p) => (
          <section key={p.id} className="ui-card pa-detail-section">
            <h3>
              {p.name} <Badge tone={statusTone(p.status)}>{p.status}</Badge>{' '}
              <span className="platform-muted">{p.code}</span>
            </h3>
            {p.description ? <p className="platform-muted">{p.description}</p> : null}
            <PaDetailGrid>
              {p.prices.map((price) => (
                <PaDetailItem key={price.billingCycle} label={price.billingCycle}>
                  {price.isActive
                    ? `${formatETB(Number(price.amount))} ${price.currency}`
                    : t('platform.plans.priceInactive')}
                </PaDetailItem>
              ))}
            </PaDetailGrid>
            {p.features.length > 0 ? (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.plans.col.feature')}</TH>
                    <TH>{t('platform.plans.col.limit')}</TH>
                    <TH>{t('platform.plans.col.unit')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {p.features.map((f) => (
                    <TR key={f.featureKey}>
                      <TD>{f.featureKey}</TD>
                      <TD>
                        {f.isUnlimited ? t('platform.plans.unlimited') : (f.limitValue ?? '—')}
                      </TD>
                      <TD>{f.unit ?? '—'}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : null}
          </section>
        ))}
      </div>
    </ViewerDialog>
  );
}

/** Action Form + Viewer: inspect a subscription and manage its lifecycle. */
export function SubscriptionManagementPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);

  const query = useSubscriptions({
    status: status || undefined,
    plan: plan || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    apiPlatformPlans()
      .then(setPlans)
      .catch(() => setPlans([]));
    setStatus('');
    setPlan('');
    setPage(1);
    setSelectedId(null);
  }, [open]);

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open && !selectedId}
        onClose={onClose}
        title={t('platform.subs.card.manage')}
        description={t('platform.subs.manageDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.subscriptions.empty')}
        onRefresh={query.reload}
        toolbar={
          <div className="pa-filters">
            <SelectField
              label={t('platform.subscriptions.col.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...SUB_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.subscriptions.col.plan')}
              value={plan}
              onChange={(e) => {
                setPlan(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...plans.map((p) => ({ value: p.code, label: p.name })),
              ]}
            />
          </div>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <SubscriptionsTable rows={rows} onOpen={(s) => setSelectedId(s.id)} />
      </ViewerDialog>
      <SubscriptionDetailDialog
        subscriptionId={selectedId}
        onClose={() => setSelectedId(null)}
        onChanged={query.reload}
      />
    </>
  );
}

/** Action Viewer: entitlements & usage — plan limits vs actual branch usage. */
export function EntitlementsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [plans, setPlans] = useState<PlatformEntitlementPlan[]>([]);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState('loading');
    apiPlatformEntitlements()
      .then((data) => {
        if (cancelled) return;
        setPlans(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [open, nonce]);

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      title={t('platform.subs.card.entitlements')}
      description={t('platform.subs.entitlementsDesc')}
      state={state}
      empty={state === 'ready' && plans.length === 0}
      emptyTitle={t('platform.entitlements.empty')}
      onRefresh={() => setNonce((n) => n + 1)}
    >
      <div className="pa-detail-layout">
        {plans.map((p) => (
          <section key={p.planId} className="ui-card pa-detail-section">
            <h3>
              {p.name} <Badge tone={statusTone(p.planStatus)}>{p.planStatus}</Badge>
            </h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.entitlements.subscribers')}>
                {p.subscriberCount}
              </PaDetailItem>
              <PaDetailItem label={t('platform.entitlements.branchLimit')}>
                {p.branchLimitUnlimited ? t('platform.plans.unlimited') : (p.branchLimit ?? '—')}
              </PaDetailItem>
              <PaDetailItem label={t('platform.entitlements.branchesUsed')}>
                {p.activeBranchesUsed}
              </PaDetailItem>
            </PaDetailGrid>
            {p.businesses.length > 0 ? (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.businesses.col.name')}</TH>
                    <TH>{t('platform.subscriptions.col.status')}</TH>
                    <TH>{t('platform.entitlements.activeBranches')}</TH>
                    <TH>{t('platform.entitlements.withinLimit')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {p.businesses.map((b) => (
                    <TR key={b.subscriptionId}>
                      <TD>{b.businessName}</TD>
                      <TD>
                        <Badge tone={statusTone(b.subscriptionStatus)}>
                          {b.subscriptionStatus}
                        </Badge>
                      </TD>
                      <TD>{b.activeBranches}</TD>
                      <TD>
                        {b.exceedsLimit ? (
                          <Badge tone="danger">{t('platform.entitlements.exceeded')}</Badge>
                        ) : (
                          <Badge tone="success">{t('platform.entitlements.ok')}</Badge>
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : null}
          </section>
        ))}
      </div>
    </ViewerDialog>
  );
}

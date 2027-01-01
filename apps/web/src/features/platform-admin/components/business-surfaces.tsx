import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Form,
  FormSection,
  SelectField,
  Table,
  TBody,
  TD,
  THead,
  TH,
  TR,
  TextAreaField,
  TextField,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import { formatDate, formatDateTime, formatETB } from '../../../lib/format';
import {
  apiPlatformBusinessDetail,
  apiPlatformBusinessStatus,
  apiPlatformBusinesses,
  apiPlatformPlans,
  type Paged,
  type PlatformBusinessDetail,
  type PlatformBusinessRow,
  type PlatformPlan,
} from '../api/platform-admin.service';
import {
  FormDialog,
  PaDetailGrid,
  PaDetailItem,
  PaFormActions,
  PaFormGrid,
  PaPager,
  ViewerDialog,
  statusTone,
} from './platform-ui';
import '../platform-admin.css';

const PAGE_SIZE = 15;

const BUSINESS_TYPES = ['GROCERY', 'FASHION', 'PHARMACY', 'COSMETICS'] as const;
const BUSINESS_STATUSES = ['ACTIVE', 'SUSPENDED', 'ARCHIVED'] as const;
const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELLED',
  'EXPIRED',
] as const;

type BizState = 'loading' | 'ready' | 'error';

function useBusinesses(params: {
  q?: string;
  type?: string;
  status?: string;
  subscriptionStatus?: string;
  plan?: string;
  setup?: 'INCOMPLETE';
  from?: string;
  to?: string;
  page: number;
  enabled: boolean;
}) {
  const [state, setState] = useState<BizState>('loading');
  const [result, setResult] = useState<Paged<PlatformBusinessRow> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!params.enabled) return;
    let cancelled = false;
    setState('loading');
    apiPlatformBusinesses({ ...params, pageSize: PAGE_SIZE })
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
  }, [params.enabled, params.q, params.type, params.status, params.subscriptionStatus, params.plan, params.setup, params.from, params.to, params.page, nonce]);

  return { state, result, reload: () => setNonce((n) => n + 1) };
}

function businessTypeLabel(
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string,
  type: string,
): string {
  const key = `platform.industry.${type}` as TranslationKey;
  const label = t(key);
  return label === key ? type : label;
}

export function BusinessesTable({
  rows,
  onOpen,
  showSetup,
  actionLabel,
}: {
  rows: PlatformBusinessRow[];
  onOpen: (business: PlatformBusinessRow) => void;
  showSetup?: boolean;
  actionLabel?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-card pa-scroll-table">
      <Table>
        <THead>
          <TR>
            <TH>{t('platform.businesses.col.name')}</TH>
            <TH>{t('platform.businesses.col.industry')}</TH>
            <TH>{t('platform.businesses.col.owner')}</TH>
            <TH>{t('platform.businesses.col.registered')}</TH>
            <TH>{t('platform.businesses.col.branches')}</TH>
            <TH>{t('platform.businesses.col.subscription')}</TH>
            <TH>{t('platform.businesses.col.status')}</TH>
            {showSetup ? <TH>{t('platform.biz.setup')}</TH> : null}
            <TH />
          </TR>
        </THead>
        <TBody>
          {rows.map((b) => (
            <TR key={b.id}>
              <TD>
                <strong>{b.name}</strong>
                <div className="platform-muted">{b.slug}</div>
              </TD>
              <TD>{businessTypeLabel(t, b.type)}</TD>
              <TD>{b.owner ? b.owner.fullName || b.owner.email : '—'}</TD>
              <TD>{formatDate(b.createdAt)}</TD>
              <TD>{b.branchCount}</TD>
              <TD>
                {b.subscription ? (
                  <>
                    {b.subscription.plan.name}{' '}
                    <Badge tone={statusTone(b.subscription.status)}>
                      {b.subscription.status}
                    </Badge>
                  </>
                ) : (
                  '—'
                )}
              </TD>
              <TD>
                <Badge tone={statusTone(b.status)}>{b.status}</Badge>
              </TD>
              {showSetup ? (
                <TD>
                  {!b.owner || !b.subscription ? (
                    <Badge tone="warning">{t('platform.biz.incomplete')}</Badge>
                  ) : (
                    <Badge tone="success">{t('platform.biz.complete')}</Badge>
                  )}
                </TD>
              ) : null}
              <TD>
                <Button variant="secondary" className="btn--sm" onClick={() => onOpen(b)}>
                  {actionLabel ?? t('platform.common.view')}
                </Button>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

/** Full business detail body — shared by the detail dialog and the details panel. */
export function BusinessDetailBody({ detail }: { detail: PlatformBusinessDetail }) {
  const { t } = useTranslation();
  return (
    <div className="pa-detail-layout">
      <section className="ui-card pa-detail-section">
        <h3>{t('platform.business.identity')}</h3>
        <PaDetailGrid>
          <PaDetailItem label={t('platform.businesses.col.name')}>
            {detail.name} ({detail.slug})
          </PaDetailItem>
          <PaDetailItem label={t('platform.businesses.col.industry')}>
            {businessTypeLabel(t, detail.type)}
          </PaDetailItem>
          <PaDetailItem label={t('platform.businesses.col.status')}>
            <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
          </PaDetailItem>
          <PaDetailItem label={t('platform.business.currency')}>{detail.defaultCurrency}</PaDetailItem>
          <PaDetailItem label={t('platform.business.timezone')}>{detail.timezone}</PaDetailItem>
          <PaDetailItem label={t('platform.businesses.col.registered')}>
            {formatDateTime(detail.createdAt)}
          </PaDetailItem>
          <PaDetailItem label={t('platform.business.updated')}>
            {formatDateTime(detail.updatedAt)}
          </PaDetailItem>
          {detail.archivedAt ? (
            <PaDetailItem label={t('platform.business.archivedAt')}>
              {formatDateTime(detail.archivedAt)}
            </PaDetailItem>
          ) : null}
        </PaDetailGrid>
      </section>

      <section className="ui-card pa-detail-section">
        <h3>{t('platform.business.owner')}</h3>
        {detail.ownerMembership ? (
          <PaDetailGrid>
            <PaDetailItem label={t('platform.users.col.name')}>
              {detail.ownerMembership.user.fullName}
            </PaDetailItem>
            <PaDetailItem label={t('platform.users.col.email')}>
              {detail.ownerMembership.user.email}
            </PaDetailItem>
            <PaDetailItem label={t('platform.users.col.status')}>
              <Badge tone={statusTone(detail.ownerMembership.user.status)}>
                {detail.ownerMembership.user.status}
              </Badge>
            </PaDetailItem>
          </PaDetailGrid>
        ) : (
          <p className="platform-muted">{t('platform.business.noOwner')}</p>
        )}
      </section>

      <section className="ui-card pa-detail-section">
        <h3>
          {t('platform.business.branches')} ({detail._count.branches})
        </h3>
        {detail.branches.length === 0 ? (
          <p className="platform-muted">{t('platform.business.noBranches')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.business.col.branchName')}</TH>
                <TH>{t('platform.business.col.branchCode')}</TH>
                <TH>{t('platform.businesses.col.status')}</TH>
                <TH>{t('platform.businesses.col.registered')}</TH>
              </TR>
            </THead>
            <TBody>
              {detail.branches.map((br) => (
                <TR key={br.id}>
                  <TD>{br.name}</TD>
                  <TD>{br.code}</TD>
                  <TD>
                    <Badge tone={br.isActive ? 'success' : 'neutral'}>
                      {br.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </TD>
                  <TD>{formatDate(br.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      <section className="ui-card pa-detail-section">
        <h3>{t('platform.business.subscription')}</h3>
        {detail.subscription ? (
          <PaDetailGrid>
            <PaDetailItem label={t('platform.subscriptions.col.plan')}>
              {detail.subscription.plan.name} ({detail.subscription.plan.code})
            </PaDetailItem>
            <PaDetailItem label={t('platform.businesses.col.status')}>
              <Badge tone={statusTone(detail.subscription.status)}>
                {detail.subscription.status}
              </Badge>
            </PaDetailItem>
            <PaDetailItem label={t('platform.subscriptions.col.cycle')}>
              {detail.subscription.billingCycle}
            </PaDetailItem>
            <PaDetailItem label={t('platform.subscriptions.col.periodEnd')}>
              {detail.subscription.currentPeriodEnd
                ? formatDate(detail.subscription.currentPeriodEnd)
                : '—'}
            </PaDetailItem>
            {detail.subscription.trialEndsAt ? (
              <PaDetailItem label={t('platform.subscriptions.col.trialEnd')}>
                {formatDate(detail.subscription.trialEndsAt)}
              </PaDetailItem>
            ) : null}
            {detail.subscription.cancelAtPeriodEnd ? (
              <PaDetailItem label={t('platform.subscriptions.col.cancelAtEnd')}>
                {t('platform.common.yes')}
              </PaDetailItem>
            ) : null}
          </PaDetailGrid>
        ) : (
          <p className="platform-muted">{t('platform.business.noSubscription')}</p>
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

      <section className="ui-card pa-detail-section">
        <h3>
          {t('platform.business.paymentAttempts')} ({detail.paymentAttempts.length})
        </h3>
        {detail.paymentAttempts.length === 0 ? (
          <p className="platform-muted">{t('platform.business.noPayments')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.payments.col.txRef')}</TH>
                <TH>{t('platform.payments.col.status')}</TH>
                <TH>{t('platform.payments.col.amount')}</TH>
                <TH>{t('platform.payments.col.date')}</TH>
              </TR>
            </THead>
            <TBody>
              {detail.paymentAttempts.map((p) => (
                <TR key={p.id}>
                  <TD>{p.txRef}</TD>
                  <TD>
                    <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                  </TD>
                  <TD>
                    {formatETB(Number(p.amount))} {p.currency}
                  </TD>
                  <TD>{formatDateTime(p.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      <section className="ui-card pa-detail-section">
        <h3>
          {t('platform.business.auditHistory')} ({detail.auditEvents.length})
        </h3>
        {detail.auditEvents.length === 0 ? (
          <p className="platform-muted">{t('platform.business.noAudit')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.audit.col.action')}</TH>
                <TH>{t('platform.audit.col.actor')}</TH>
                <TH>{t('platform.audit.col.outcome')}</TH>
                <TH>{t('platform.audit.col.time')}</TH>
              </TR>
            </THead>
            <TBody>
              {detail.auditEvents.map((e) => (
                <TR key={e.id}>
                  <TD>{e.action}</TD>
                  <TD className="platform-muted">{e.actorUserId ?? e.actorType}</TD>
                  <TD>
                    <Badge tone={statusTone(e.outcome)}>{e.outcome}</Badge>
                  </TD>
                  <TD>{formatDateTime(e.occurredAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>
    </div>
  );
}

function useBusinessDetail(businessId: string | null, enabled: boolean) {
  const [state, setState] = useState<BizState>('loading');
  const [detail, setDetail] = useState<PlatformBusinessDetail | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled || !businessId) return;
    let cancelled = false;
    setState('loading');
    apiPlatformBusinessDetail(businessId)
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
  }, [businessId, enabled, nonce]);

  return { state, detail, reload: () => setNonce((n) => n + 1) };
}

/** Action Viewer: full business record — profile, owner, branches, subscription, payments, audit. */
export function BusinessDetailDialog({
  business,
  onClose,
}: {
  business: PlatformBusinessRow | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { state, detail } = useBusinessDetail(business?.id ?? null, business !== null);
  return (
    <ViewerDialog
      open={business !== null}
      onClose={onClose}
      title={business ? business.name : ''}
      description={business ? `${business.slug} — ${businessTypeLabel(t, business.type)}` : undefined}
      state={state}
    >
      {detail ? <BusinessDetailBody detail={detail} /> : null}
    </ViewerDialog>
  );
}

/** Action Viewer: all businesses with search + filters + paging + detail access. */
export function BusinessesViewer({
  open,
  onClose,
  preset,
  initialStatus,
}: {
  open: boolean;
  onClose: () => void;
  /** 'registrations' presets recent-first ordering intent + setup column. */
  preset?: 'all' | 'registrations';
  /** Pre-applied business status filter (e.g. 'ACTIVE' from an overview card). */
  initialStatus?: string;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [qInput, setQInput] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [subStatus, setSubStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [setup, setSetup] = useState<'' | 'INCOMPLETE'>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PlatformBusinessRow | null>(null);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);

  const isRegistrations = preset === 'registrations';

  const query = useBusinesses({
    q: q || undefined,
    type: type || undefined,
    status: status || undefined,
    subscriptionStatus: subStatus || undefined,
    plan: plan || undefined,
    setup: setup || undefined,
    from: from || undefined,
    to: to || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    apiPlatformPlans()
      .then(setPlans)
      .catch(() => setPlans([]));
  }, [open]);

  const reset = useCallback(() => {
    setQ('');
    setQInput('');
    setType('');
    setStatus('');
    setSubStatus('');
    setPlan('');
    setSetup('');
    setFrom('');
    setTo('');
    setPage(1);
  }, []);

  useEffect(() => {
    if (open) {
      reset();
      if (initialStatus) setStatus(initialStatus);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialStatus]);

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open}
        onClose={onClose}
        title={t(isRegistrations ? 'platform.biz.card.registrations' : 'platform.biz.card.all')}
        description={t(
          isRegistrations ? 'platform.biz.registrationsDesc' : 'platform.biz.allDesc',
        )}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.businesses.empty')}
        onRefresh={query.reload}
        toolbar={
          <form
            className="pa-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput);
              setPage(1);
            }}
          >
            <TextField
              label={t('platform.common.search')}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={t('platform.businesses.searchPlaceholder')}
            />
            <SelectField
              label={t('platform.businesses.industry')}
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...BUSINESS_TYPES.map((v) => ({
                  value: v,
                  label: businessTypeLabel(t, v),
                })),
              ]}
            />
            <SelectField
              label={t('platform.businesses.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...BUSINESS_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.businesses.subscription')}
              value={subStatus}
              onChange={(e) => {
                setSubStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...SUBSCRIPTION_STATUSES.map((v) => ({ value: v, label: v })),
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
            {isRegistrations ? (
              <SelectField
                label={t('platform.biz.setup')}
                value={setup}
                onChange={(e) => {
                  setSetup(e.target.value as '' | 'INCOMPLETE');
                  setPage(1);
                }}
                options={[
                  { value: '', label: t('platform.common.all') },
                  { value: 'INCOMPLETE', label: t('platform.biz.incomplete') },
                ]}
              />
            ) : null}
            <TextField
              label={t('platform.biz.from')}
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <TextField
              label={t('platform.biz.to')}
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <div className="pa-filters__actions">
              <Button type="submit">{t('platform.common.apply')}</Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  reset();
                  query.reload();
                }}
              >
                {t('platform.common.cancel')}
              </Button>
            </div>
          </form>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <BusinessesTable
          rows={rows}
          showSetup={isRegistrations}
          onOpen={setSelected}
        />
      </ViewerDialog>
      <BusinessDetailDialog business={selected} onClose={() => setSelected(null)} />
    </>
  );
}

interface StatusFormState {
  businessId: string;
  action: 'SUSPEND' | 'ACTIVATE' | 'REACTIVATE';
  reason: string;
}

/** Action Form + Viewer: activate / suspend / restore a business with reason + confirmation. */
export function BusinessStatusPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<StatusFormState | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const query = useBusinesses({
    q: q || undefined,
    status: statusFilter || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setQ('');
      setStatusFilter('');
      setPage(1);
      setForm(null);
      setConfirming(false);
    }
  }, [open]);

  const openForm = (b: PlatformBusinessRow) => {
    setForm({
      businessId: b.id,
      action: b.status === 'SUSPENDED' ? 'REACTIVATE' : b.status === 'ACTIVE' ? 'SUSPEND' : 'ACTIVATE',
      reason: '',
    });
    setReason('');
    setError(null);
    setConfirming(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.action === 'SUSPEND' && !reason.trim()) {
      setError(t('platform.biz.reasonRequired'));
      return;
    }
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiPlatformBusinessStatus(form.businessId, {
        action: form.action,
        reason: reason.trim() || undefined,
      });
      setForm(null);
      setConfirming(false);
      query.reload();
    } catch (err) {
      setError(
        err instanceof ApiHttpError ? err.message : t('platform.error.generic'),
      );
    } finally {
      setBusy(false);
    }
  };

  const rows = query.result?.data ?? [];
  const target = rows.find((b) => b.id === form?.businessId) ?? null;

  return (
    <>
      <ViewerDialog
        open={open && !form}
        onClose={onClose}
        title={t('platform.biz.card.status')}
        description={t('platform.biz.statusDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.businesses.empty')}
        onRefresh={query.reload}
        toolbar={
          <form
            className="pa-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(q);
              setPage(1);
            }}
          >
            <TextField
              label={t('platform.common.search')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('platform.businesses.searchPlaceholder')}
            />
            <SelectField
              label={t('platform.businesses.status')}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...BUSINESS_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <div className="pa-filters__actions">
              <Button type="submit">{t('platform.common.apply')}</Button>
            </div>
          </form>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <BusinessesTable
          rows={rows}
          actionLabel={t('platform.common.manage')}
          onOpen={(b) => openForm(b)}
        />
      </ViewerDialog>

      <FormDialog
        open={form !== null}
        onClose={() => {
          setForm(null);
          setConfirming(false);
        }}
        title={
          form?.action === 'SUSPEND'
            ? t('platform.business.suspendTitle')
            : form?.action === 'REACTIVATE'
              ? t('platform.business.reactivateTitle')
              : t('platform.biz.activateTitle')
        }
        description={target ? `${target.name} — ${target.status}` : undefined}
      >
        {form ? (
          <Form onSubmit={submit}>
            <FormSection title={t('platform.biz.statusSection')}>
              <PaFormGrid>
                <PaDetailItem label={t('platform.businesses.col.name')}>
                  {target?.name ?? '—'}
                </PaDetailItem>
                <PaDetailItem label={t('platform.businesses.col.status')}>
                  <Badge tone={statusTone(target?.status ?? '')}>{target?.status}</Badge>
                </PaDetailItem>
                <PaDetailItem label={t('platform.biz.action')}>
                  {form.action}
                </PaDetailItem>
              </PaFormGrid>
              <p className="platform-muted">
                {form.action === 'SUSPEND'
                  ? t('platform.business.suspendBody')
                  : form.action === 'REACTIVATE'
                    ? t('platform.business.reactivateBody')
                    : t('platform.biz.activateBody')}
              </p>
              {form.action === 'SUSPEND' ? (
                <TextAreaField
                  label={t('platform.business.reason')}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                />
              ) : null}
              {confirming ? (
                <Alert tone="warning" title={t('platform.biz.confirmTitle')}>
                  {t('platform.biz.confirmBody')}
                </Alert>
              ) : null}
              {error ? (
                <Alert tone="danger" title={t('platform.error.title')}>
                  {error}
                </Alert>
              ) : null}
            </FormSection>
            <PaFormActions>
              <Button
                variant="secondary"
                onClick={() => {
                  setForm(null);
                  setConfirming(false);
                }}
                disabled={busy}
              >
                {t('platform.common.cancel')}
              </Button>
              <Button
                type="submit"
                variant={form.action === 'SUSPEND' ? 'danger' : 'primary'}
                loading={busy}
                disabled={busy || (form.action === 'SUSPEND' && !reason.trim())}
              >
                {confirming ? t('platform.common.confirm') : t('platform.common.continue')}
              </Button>
            </PaFormActions>
          </Form>
        ) : null}
      </FormDialog>
    </>
  );
}

/** Action Viewer: pick a business and inspect its full record (read-only). */
export function BusinessDetailsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<PlatformBusinessRow[]>([]);
  const [businessId, setBusinessId] = useState('');
  const { state, detail } = useBusinessDetail(businessId || null, open && !!businessId);

  useEffect(() => {
    if (!open) return;
    setBusinessId('');
    apiPlatformBusinesses({ page: 1, pageSize: 100 })
      .then((r) => setOptions(r.data))
      .catch(() => setOptions([]));
  }, [open]);

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      title={t('platform.biz.card.details')}
      description={t('platform.biz.detailsDesc')}
      state={businessId ? state : 'ready'}
      toolbar={
        <div className="pa-filters">
          <SelectField
            label={t('platform.biz.selectBusiness')}
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
            options={[
              { value: '', label: t('platform.biz.selectBusinessPlaceholder') },
              ...options.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        </div>
      }
    >
      {!businessId ? (
        <p className="platform-muted">{t('platform.biz.selectHint')}</p>
      ) : detail ? (
        <BusinessDetailBody detail={detail} />
      ) : null}
    </ViewerDialog>
  );
}

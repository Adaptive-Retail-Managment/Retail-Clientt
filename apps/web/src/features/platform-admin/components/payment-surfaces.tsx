import { useEffect, useState, type ReactNode } from 'react';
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
  TextField,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import { formatDate, formatDateTime, formatETB } from '../../../lib/format';
import {
  apiPlatformPaymentDetail,
  apiPlatformPayments,
  apiPlatformPlans,
  apiPlatformVerifyPayment,
  type Paged,
  type PlatformPaymentDetail,
  type PlatformPaymentRow,
  type PlatformPlan,
} from '../api/platform-admin.service';
import { PaDetailGrid, PaDetailItem, PaPager, ViewerDialog, statusTone } from './platform-ui';
import '../platform-admin.css';

const PAGE_SIZE = 15;
const PAYMENT_STATUSES = ['PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'] as const;

type LoadState = 'loading' | 'ready' | 'error';

function usePayments(params: {
  status?: string;
  q?: string;
  plan?: string;
  from?: string;
  to?: string;
  page: number;
  enabled: boolean;
}) {
  const [state, setState] = useState<LoadState>('loading');
  const [result, setResult] = useState<Paged<PlatformPaymentRow> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!params.enabled) return;
    let cancelled = false;
    setState('loading');
    apiPlatformPayments({ ...params, pageSize: PAGE_SIZE })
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
  }, [
    params.enabled,
    params.status,
    params.q,
    params.plan,
    params.from,
    params.to,
    params.page,
    nonce,
  ]);

  return { state, result, reload: () => setNonce((n) => n + 1) };
}

export function PaymentsTable({
  rows,
  onOpen,
  extra,
}: {
  rows: PlatformPaymentRow[];
  onOpen: (payment: PlatformPaymentRow) => void;
  extra?: (p: PlatformPaymentRow) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-card pa-scroll-table">
      <Table>
        <THead>
          <TR>
            <TH>{t('platform.payments.col.txRef')}</TH>
            <TH>{t('platform.businesses.col.name')}</TH>
            <TH>{t('platform.payments.col.plan')}</TH>
            <TH>{t('platform.payments.col.amount')}</TH>
            <TH>{t('platform.payments.col.status')}</TH>
            <TH>{t('platform.payments.col.date')}</TH>
            <TH>{t('platform.payments.col.paidAt')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {rows.map((p) => (
            <TR key={p.id}>
              <TD>
                <strong>{p.txRef}</strong>
                <div className="platform-muted">{p.provider}</div>
              </TD>
              <TD>{p.business.name}</TD>
              <TD>{p.plan.name}</TD>
              <TD>
                {formatETB(Number(p.amount))} {p.currency}
              </TD>
              <TD>
                <Badge tone={statusTone(p.status)}>{p.status}</Badge>
              </TD>
              <TD>{formatDateTime(p.createdAt)}</TD>
              <TD>{p.verifiedAt ? formatDateTime(p.verifiedAt) : '—'}</TD>
              <TD>
                <div className="pa-row-actions">
                  {extra ? extra(p) : null}
                  <Button variant="secondary" className="btn--sm" onClick={() => onOpen(p)}>
                    {t('platform.common.view')}
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

/** Payment detail viewer — transaction, verification, webhooks, invoice, subscription. */
export function PaymentDetailDialog({
  paymentId,
  onClose,
}: {
  paymentId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [detail, setDetail] = useState<PlatformPaymentDetail | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!paymentId) return;
    let cancelled = false;
    setState('loading');
    apiPlatformPaymentDetail(paymentId)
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
  }, [paymentId, nonce]);

  return (
    <ViewerDialog
      open={paymentId !== null}
      onClose={onClose}
      title={detail ? detail.txRef : ''}
      description={detail ? `${detail.business.name} — ${detail.plan.name}` : undefined}
      state={state}
      onRefresh={() => setNonce((n) => n + 1)}
    >
      {detail ? (
        <div className="pa-detail-layout">
          <section className="ui-card pa-detail-section">
            <h3>{t('platform.pay.detail.transaction')}</h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.payments.col.txRef')}>{detail.txRef}</PaDetailItem>
              <PaDetailItem label={t('platform.payments.col.provider')}>
                {detail.provider}
                {detail.providerReference ? ` (${detail.providerReference})` : ''}
              </PaDetailItem>
              <PaDetailItem label={t('platform.payments.col.amount')}>
                {formatETB(Number(detail.amount))} {detail.currency}
              </PaDetailItem>
              <PaDetailItem label={t('platform.payments.col.status')}>
                <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
              </PaDetailItem>
              <PaDetailItem label={t('platform.payments.col.date')}>
                {formatDateTime(detail.createdAt)}
              </PaDetailItem>
              <PaDetailItem label={t('platform.payments.col.paidAt')}>
                {detail.verifiedAt ? formatDateTime(detail.verifiedAt) : '—'}
              </PaDetailItem>
              <PaDetailItem label={t('platform.pay.expiresAt')}>
                {detail.expiresAt ? formatDateTime(detail.expiresAt) : '—'}
              </PaDetailItem>
              <PaDetailItem label={t('platform.pay.billingCycle')}>
                {detail.billingCycle}
              </PaDetailItem>
              {detail.failureReason ? (
                <PaDetailItem label={t('platform.pay.failureReason')}>
                  {detail.failureReason}
                </PaDetailItem>
              ) : null}
            </PaDetailGrid>
          </section>

          <section className="ui-card pa-detail-section">
            <h3>{t('platform.pay.detail.associated')}</h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.businesses.col.name')}>
                {detail.business.name} ({detail.business.slug})
              </PaDetailItem>
              <PaDetailItem label={t('platform.businesses.col.status')}>
                <Badge tone={statusTone(detail.business.status)}>{detail.business.status}</Badge>
              </PaDetailItem>
              <PaDetailItem label={t('platform.payments.col.plan')}>
                {detail.plan.name} ({detail.plan.code})
              </PaDetailItem>
              <PaDetailItem label={t('platform.pay.subscriptionStatus')}>
                <Badge tone={statusTone(detail.subscription.status)}>
                  {detail.subscription.status}
                </Badge>
              </PaDetailItem>
              <PaDetailItem label={t('platform.subscriptions.col.periodEnd')}>
                {detail.subscription.currentPeriodEnd
                  ? formatDate(detail.subscription.currentPeriodEnd)
                  : '—'}
              </PaDetailItem>
            </PaDetailGrid>
            {detail.invoice ? (
              <PaDetailGrid>
                <PaDetailItem label={t('platform.pay.invoice')}>
                  {detail.invoice.number} — {detail.invoice.status}
                </PaDetailItem>
                <PaDetailItem label={t('platform.payments.col.amount')}>
                  {formatETB(Number(detail.invoice.total))} {detail.invoice.currency}
                </PaDetailItem>
              </PaDetailGrid>
            ) : null}
          </section>

          <section className="ui-card pa-detail-section">
            <h3>
              {t('platform.pay.webhooks')} ({detail.webhooks.length})
            </h3>
            {detail.webhooks.length === 0 ? (
              <p className="platform-muted">{t('platform.pay.noWebhooks')}</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>{t('platform.pay.col.event')}</TH>
                    <TH>{t('platform.pay.col.webhookStatus')}</TH>
                    <TH>{t('platform.pay.signature')}</TH>
                    <TH>{t('platform.payments.col.date')}</TH>
                    <TH>{t('platform.pay.processedAt')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {detail.webhooks.map((w) => (
                    <TR key={w.id}>
                      <TD>{w.eventType}</TD>
                      <TD>
                        <Badge tone={statusTone(w.status)}>{w.status}</Badge>
                      </TD>
                      <TD>
                        {w.signatureValid ? t('platform.common.yes') : t('platform.common.no')}
                      </TD>
                      <TD>{formatDateTime(w.receivedAt)}</TD>
                      <TD>{w.processedAt ? formatDateTime(w.processedAt) : '—'}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </section>

          {detail.reconciliationTask ? (
            <section className="ui-card pa-detail-section">
              <h3>{t('platform.pay.reconciliation')}</h3>
              <PaDetailGrid>
                <PaDetailItem label={t('platform.pay.reconReason')}>
                  {detail.reconciliationTask.reason}
                </PaDetailItem>
                <PaDetailItem label={t('platform.payments.col.status')}>
                  <Badge tone={statusTone(detail.reconciliationTask.status)}>
                    {detail.reconciliationTask.status}
                  </Badge>
                </PaDetailItem>
                <PaDetailItem label={t('platform.payments.col.date')}>
                  {formatDateTime(detail.reconciliationTask.createdAt)}
                </PaDetailItem>
              </PaDetailGrid>
            </section>
          ) : null}
        </div>
      ) : null}
    </ViewerDialog>
  );
}

/** Action Viewer: all payments with search + filters + detail access. */
export function PaymentsViewer({
  open,
  onClose,
  initialStatus,
}: {
  open: boolean;
  onClose: () => void;
  /** Pre-applied payment status filter. */
  initialStatus?: string;
}) {
  const { t } = useTranslation();
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);

  const query = usePayments({
    q: q || undefined,
    status: status || undefined,
    plan: plan || undefined,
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
    setQInput('');
    setQ('');
    setStatus(initialStatus ?? '');
    setPlan('');
    setFrom('');
    setTo('');
    setPage(1);
    setSelectedId(null);
  }, [open, initialStatus]);

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open}
        onClose={onClose}
        title={t('platform.pay.card.all')}
        description={t('platform.pay.allDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.payments.empty')}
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
              label={t('platform.pay.searchPlaceholder')}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={t('platform.pay.searchPlaceholder')}
            />
            <SelectField
              label={t('platform.payments.col.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...PAYMENT_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <SelectField
              label={t('platform.payments.col.plan')}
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
            </div>
          </form>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <PaymentsTable rows={rows} onOpen={(p) => setSelectedId(p.id)} />
      </ViewerDialog>
      <PaymentDetailDialog paymentId={selectedId} onClose={() => setSelectedId(null)} />
    </>
  );
}

/** Action Viewer: pick a payment and inspect its full record. */
export function PaymentDetailPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = usePayments({
    q: q || undefined,
    status: status || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setQInput('');
      setQ('');
      setStatus('');
      setPage(1);
      setSelectedId(null);
    }
  }, [open]);

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open && !selectedId}
        onClose={onClose}
        title={t('platform.pay.card.details')}
        description={t('platform.pay.detailsDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.payments.empty')}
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
              label={t('platform.pay.searchPlaceholder')}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={t('platform.pay.searchPlaceholder')}
            />
            <SelectField
              label={t('platform.payments.col.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('platform.common.all') },
                ...PAYMENT_STATUSES.map((v) => ({ value: v, label: v })),
              ]}
            />
            <div className="pa-filters__actions">
              <Button type="submit">{t('platform.common.apply')}</Button>
            </div>
          </form>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        <PaymentsTable rows={rows} onOpen={(p) => setSelectedId(p.id)} />
      </ViewerDialog>
      <PaymentDetailDialog paymentId={selectedId} onClose={() => setSelectedId(null)} />
    </>
  );
}

/**
 * Action Viewer: reconciliation — pending / failed / unverified transactions.
 * Re-verification goes through the existing secure backend verify endpoint;
 * payments are never marked successful manually.
 */
export function ReconciliationPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'PENDING' | 'FAILED' | ''>('PENDING');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<{ id: string; ok: boolean; text: string } | null>(
    null,
  );

  const query = usePayments({
    status: status || undefined,
    page,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setStatus('PENDING');
      setPage(1);
      setSelectedId(null);
      setVerifyMsg(null);
    }
  }, [open]);

  const verify = async (p: PlatformPaymentRow) => {
    setVerifying(p.id);
    setVerifyMsg(null);
    try {
      const res = await apiPlatformVerifyPayment(p.id);
      setVerifyMsg({
        id: p.id,
        ok: true,
        text: t('platform.pay.verifyResult', { status: res.status, txRef: res.txRef }),
      });
      query.reload();
    } catch (err) {
      setVerifyMsg({
        id: p.id,
        ok: false,
        text: err instanceof ApiHttpError ? err.message : t('platform.error.generic'),
      });
    } finally {
      setVerifying(null);
    }
  };

  const rows = query.result?.data ?? [];

  return (
    <>
      <ViewerDialog
        open={open && !selectedId}
        onClose={onClose}
        title={t('platform.pay.card.recon')}
        description={t('platform.pay.reconDesc')}
        state={query.state}
        empty={query.state === 'ready' && rows.length === 0}
        emptyTitle={t('platform.pay.reconEmpty')}
        onRefresh={query.reload}
        toolbar={
          <div className="pa-filters">
            <SelectField
              label={t('platform.payments.col.status')}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as 'PENDING' | 'FAILED' | '');
                setPage(1);
              }}
              options={[
                { value: 'PENDING', label: 'PENDING' },
                { value: 'FAILED', label: 'FAILED' },
                { value: '', label: t('platform.common.all') },
              ]}
            />
          </div>
        }
        footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
      >
        {verifyMsg ? (
          <Alert tone={verifyMsg.ok ? 'info' : 'danger'} title={t('platform.pay.verifyTitle')}>
            {verifyMsg.text}
          </Alert>
        ) : null}
        <PaymentsTable
          rows={rows}
          onOpen={(p) => setSelectedId(p.id)}
          extra={(p) =>
            p.status === 'PENDING' ? (
              <Button
                variant="secondary"
                className="btn--sm"
                onClick={() => verify(p)}
                loading={verifying === p.id}
                disabled={verifying !== null}
              >
                {t('platform.pay.verify')}
              </Button>
            ) : null
          }
        />
      </ViewerDialog>
      <PaymentDetailDialog paymentId={selectedId} onClose={() => setSelectedId(null)} />
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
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
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import {
  apiPlatformBusinessDetail,
  apiPlatformBusinessStatus,
  type PlatformBusinessDetail,
} from '../api/platform-admin.service';
import { statusTone } from './PlatformOverviewPage';
import '../platform-admin.css';

type LoadState = 'loading' | 'ready' | 'error';
type PendingAction = 'SUSPEND' | 'REACTIVATE' | null;

/**
 * Business administration detail. Status changes go through the platform
 * endpoint only — confirmation dialog, mandatory suspension reason, and the
 * server writes the audit event. Data is never deleted by these actions.
 */
export function PlatformBusinessDetailPage() {
  const { t } = useTranslation();
  const { businessId = '' } = useParams();
  const [state, setState] = useState<LoadState>('loading');
  const [detail, setDetail] = useState<PlatformBusinessDetail | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      setDetail(await apiPlatformBusinessDetail(businessId));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmAction = async () => {
    if (!pending || !detail) return;
    setBusy(true);
    setActionError(null);
    try {
      await apiPlatformBusinessStatus(detail.id, {
        action: pending === 'SUSPEND' ? 'SUSPEND' : 'REACTIVATE',
        reason: reason.trim() || undefined,
      });
      setPending(null);
      setReason('');
      await load();
    } catch (err) {
      setActionError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  if (state === 'loading') {
    return (
      <main className="platform-content" aria-busy="true">
        <Spinner />
      </main>
    );
  }
  if (state === 'error' || !detail) {
    return (
      <main className="platform-content">
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      </main>
    );
  }

  const sub = detail.subscription;
  const canSuspend = detail.status === 'ACTIVE';
  const canReactivate = detail.status === 'SUSPENDED';

  return (
    <main className="platform-content">
      <header className="page-header">
        <div>
          <h1>{detail.name}</h1>
          <p className="page-header__sub">
            {detail.slug} · {detail.type} ·{' '}
            <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
          </p>
        </div>
        <div className="page-header__actions">
          {canSuspend ? (
            <Button variant="danger" onClick={() => setPending('SUSPEND')}>
              {t('platform.business.suspend')}
            </Button>
          ) : null}
          {canReactivate ? (
            <Button variant="primary" onClick={() => setPending('REACTIVATE')}>
              {t('platform.business.reactivate')}
            </Button>
          ) : null}
          <Link to="/platform/businesses" className="btn btn--secondary">
            {t('platform.common.back')}
          </Link>
        </div>
      </header>

      {actionError ? (
        <Alert tone="danger" title={t('platform.error.title')}>
          {actionError}
        </Alert>
      ) : null}

      <div className="platform-detail-grid">
        <section className="ui-card platform-section">
          <header className="platform-section__header">
            <h2>{t('platform.business.identity')}</h2>
          </header>
          <dl className="platform-kv">
            <dt>{t('platform.business.col.name')}</dt>
            <dd>{detail.name}</dd>
            <dt>{t('platform.businesses.col.industry')}</dt>
            <dd>{detail.type}</dd>
            <dt>{t('platform.business.currency')}</dt>
            <dd>{detail.defaultCurrency}</dd>
            <dt>{t('platform.business.timezone')}</dt>
            <dd>{detail.timezone}</dd>
            <dt>{t('platform.businesses.col.registered')}</dt>
            <dd>{new Date(detail.createdAt).toLocaleString()}</dd>
            <dt>{t('platform.business.updated')}</dt>
            <dd>{new Date(detail.updatedAt).toLocaleString()}</dd>
            {detail.archivedAt ? (
              <>
                <dt>{t('platform.business.archivedAt')}</dt>
                <dd>{new Date(detail.archivedAt).toLocaleString()}</dd>
              </>
            ) : null}
          </dl>
        </section>

        <section className="ui-card platform-section">
          <header className="platform-section__header">
            <h2>{t('platform.business.owner')}</h2>
          </header>
          {detail.ownerMembership ? (
            <dl className="platform-kv">
              <dt>{t('platform.users.col.name')}</dt>
              <dd>{detail.ownerMembership.user.fullName}</dd>
              <dt>{t('platform.users.col.email')}</dt>
              <dd>{detail.ownerMembership.user.email}</dd>
              <dt>{t('platform.users.col.status')}</dt>
              <dd>
                <Badge tone={statusTone(detail.ownerMembership.user.status)}>
                  {detail.ownerMembership.user.status}
                </Badge>
              </dd>
            </dl>
          ) : (
            <EmptyState title={t('platform.business.noOwner')} />
          )}
        </section>

        <section className="ui-card platform-section">
          <header className="platform-section__header">
            <h2>
              {t('platform.business.subscription')}
              {sub ? ` — ${sub.plan.name}` : ''}
            </h2>
          </header>
          {sub ? (
            <dl className="platform-kv">
              <dt>{t('platform.users.col.status')}</dt>
              <dd>
                <Badge tone={statusTone(sub.status)}>{sub.status}</Badge>
              </dd>
              <dt>{t('platform.subscriptions.col.cycle')}</dt>
              <dd>{sub.billingCycle}</dd>
              <dt>{t('platform.subscriptions.col.periodEnd')}</dt>
              <dd>
                {sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString() : '—'}
              </dd>
              <dt>{t('platform.subscriptions.col.trialEnd')}</dt>
              <dd>{sub.trialEndsAt ? new Date(sub.trialEndsAt).toLocaleDateString() : '—'}</dd>
              <dt>{t('platform.subscriptions.col.cancelAtEnd')}</dt>
              <dd>{sub.cancelAtPeriodEnd ? t('platform.common.yes') : t('platform.common.no')}</dd>
            </dl>
          ) : (
            <EmptyState title={t('platform.business.noSubscription')} />
          )}
        </section>

        <section className="ui-card platform-section">
          <header className="platform-section__header">
            <h2>
              {t('platform.business.branches')} ({detail._count.branches}) ·{' '}
              {t('platform.business.members')} ({detail._count.memberships})
            </h2>
          </header>
          {detail.branches.length === 0 ? (
            <EmptyState title={t('platform.business.noBranches')} />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>{t('platform.business.col.branchName')}</TH>
                  <TH>{t('platform.business.col.branchCode')}</TH>
                  <TH>{t('platform.users.col.status')}</TH>
                </TR>
              </THead>
              <TBody>
                {detail.branches.map((b) => (
                  <TR key={b.id}>
                    <TD>{b.name}</TD>
                    <TD>{b.code}</TD>
                    <TD>
                      <Badge tone={b.isActive ? 'success' : 'neutral'}>
                        {b.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </section>
      </div>

      <section className="ui-card platform-section">
        <header className="platform-section__header">
          <h2>{t('platform.business.invoices')}</h2>
        </header>
        {detail.invoices.length === 0 ? (
          <EmptyState title={t('platform.business.noInvoices')} />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.payments.col.ref')}</TH>
                <TH>{t('platform.payments.col.amount')}</TH>
                <TH>{t('platform.payments.col.status')}</TH>
                <TH>{t('platform.payments.col.date')}</TH>
                <TH>{t('platform.payments.col.paidAt')}</TH>
              </TR>
            </THead>
            <TBody>
              {detail.invoices.map((i) => (
                <TR key={i.id}>
                  <TD>{i.number}</TD>
                  <TD>
                    {i.currency} {i.total}
                  </TD>
                  <TD>
                    <Badge tone={statusTone(i.status)}>{i.status}</Badge>
                  </TD>
                  <TD>{new Date(i.issuedAt).toLocaleDateString()}</TD>
                  <TD>{i.paidAt ? new Date(i.paidAt).toLocaleDateString() : '—'}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      <section className="ui-card platform-section">
        <header className="platform-section__header">
          <h2>{t('platform.business.paymentAttempts')}</h2>
        </header>
        {detail.paymentAttempts.length === 0 ? (
          <EmptyState title={t('platform.business.noPayments')} />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.payments.col.txRef')}</TH>
                <TH>{t('platform.payments.col.provider')}</TH>
                <TH>{t('platform.payments.col.amount')}</TH>
                <TH>{t('platform.payments.col.status')}</TH>
                <TH>{t('platform.payments.col.date')}</TH>
              </TR>
            </THead>
            <TBody>
              {detail.paymentAttempts.map((p) => (
                <TR key={p.id}>
                  <TD>{p.txRef}</TD>
                  <TD>{p.provider}</TD>
                  <TD>
                    {p.currency} {p.amount}
                  </TD>
                  <TD>
                    <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                  </TD>
                  <TD>{new Date(p.createdAt).toLocaleString()}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      <section className="ui-card platform-section">
        <header className="platform-section__header">
          <h2>{t('platform.business.auditHistory')}</h2>
        </header>
        {detail.auditEvents.length === 0 ? (
          <EmptyState title={t('platform.business.noAudit')} />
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
                    <Badge tone={e.outcome === 'SUCCESS' ? 'success' : 'danger'}>{e.outcome}</Badge>
                  </TD>
                  <TD>{new Date(e.occurredAt).toLocaleString()}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      <Dialog
        open={pending !== null}
        onClose={() => {
          if (!busy) {
            setPending(null);
            setReason('');
            setActionError(null);
          }
        }}
        title={
          pending === 'SUSPEND'
            ? t('platform.business.suspendTitle')
            : t('platform.business.reactivateTitle')
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>
              {t('platform.common.cancel')}
            </Button>
            <Button
              variant={pending === 'SUSPEND' ? 'danger' : 'primary'}
              onClick={() => void confirmAction()}
              disabled={busy || (pending === 'SUSPEND' && !reason.trim())}
            >
              {busy ? t('platform.common.working') : t('platform.common.confirm')}
            </Button>
          </>
        }
      >
        <p>
          {pending === 'SUSPEND'
            ? t('platform.business.suspendBody')
            : t('platform.business.reactivateBody')}
        </p>
        {pending === 'SUSPEND' ? (
          <div className="field">
            <label htmlFor="suspend-reason">{t('platform.business.reason')}</label>
            <textarea
              id="suspend-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              required
            />
          </div>
        ) : null}
        {actionError ? (
          <Alert tone="danger" title={t('platform.error.title')}>
            {actionError}
          </Alert>
        ) : null}
      </Dialog>
    </main>
  );
}

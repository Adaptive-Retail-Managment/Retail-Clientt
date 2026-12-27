import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  Tabs,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import { formatETB } from '../../dashboard/lib/format';
import type { OfflineTransaction } from '../../../lib/offline';
import type {
  ReconciliationException,
  RegisterSession,
  RegisterSessionDetail,
  Sale,
} from '../api/sales.types';
import {
  useExceptions,
  usePendingTransactions,
  useSales,
  useSalesService,
  useSessions,
} from '../hooks/use-sales';
import { RegisterConfigCard } from '../components/RegisterConfigCard';
import '../pos.css';
import '../../inventory/inventory.css';

const PAGE_SIZE = 10;

/**
 * Sales management — history, register sessions, offline pending queue and
 * reconciliation exceptions. Gated by sales.view (owner/admin/manager);
 * exception resolution and register closing additionally require physical
 * authority (inventory.manage|inventory.physical) inside the service.
 */
export function SalesPage() {
  const { t } = useTranslation();
  const ctx = useSalesService();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const [tab, setTab] = useState('sales');

  const tabs = [
    { id: 'sales', label: t('sales.tab.sales') },
    { id: 'registers', label: t('sales.tab.registers') },
    { id: 'pending', label: t('sales.tab.pending') },
    { id: 'exceptions', label: t('sales.tab.exceptions') },
  ];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('sales.title')}</h1>
          <p className="page-header__sub">{t('sales.subtitle')}</p>
        </div>
      </header>

      <Tabs tabs={tabs} active={tab} onChange={setTab} ariaLabel={t('sales.title')} />

      {tab === 'sales' ? (
        <SalesHistoryTab
          service={ctx.service}
          businessId={businessId}
          canViewSales={ctx.canViewSales}
        />
      ) : null}
      {tab === 'registers' ? (
        <RegistersTab
          service={ctx.service}
          businessId={businessId}
          canManage={ctx.can('branch.manage') || ctx.can('branch.operations')}
        />
      ) : null}
      {tab === 'pending' ? <PendingTab service={ctx.service} businessId={businessId} /> : null}
      {tab === 'exceptions' ? (
        <ExceptionsTab service={ctx.service} businessId={businessId} canResolve={ctx.canPhysical} />
      ) : null}
    </div>
  );
}

// -- Sales history ---------------------------------------------------------------

function SalesHistoryTab({
  service,
  businessId,
  canViewSales,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  canViewSales: boolean;
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [method, setMethod] = useState<'all' | 'cash' | 'card'>('all');
  const [status, setStatus] = useState<'all' | 'completed' | 'voided'>('all');
  const [branchFilter, setBranchFilter] = useState('');
  const [page, setPage] = useState(1);

  const query = useMemo(
    () => ({
      q: debounced || undefined,
      method,
      status,
      branchId: branchFilter || undefined,
      page,
      pageSize: PAGE_SIZE,
      sort: '-date' as const,
    }),
    [debounced, method, status, branchFilter, page],
  );
  const sales = useSales(service, businessId, query);

  if (!canViewSales) {
    return <EmptyState title={t('sales.noAccess')} />;
  }

  return (
    <section className="ui-card">
      <div className="inv-filters">
        <div className="field">
          <label className="field__label" htmlFor="sales-search">
            {t('sales.search')}
          </label>
          <input
            id="sales-search"
            className="field__input"
            placeholder={t('sales.searchHint')}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
              window.setTimeout(() => setDebounced(e.target.value), 300);
            }}
          />
        </div>
        <label className="field">
          <span className="field__label">{t('sales.method')}</span>
          <select
            className="field__input"
            value={method}
            onChange={(e) => {
              setMethod(e.target.value as typeof method);
              setPage(1);
            }}
          >
            <option value="all">{t('sales.allMethods')}</option>
            <option value="cash">{t('pos.cash')}</option>
            <option value="card">{t('pos.card')}</option>
          </select>
        </label>
        <label className="field">
          <span className="field__label">{t('sales.status')}</span>
          <select
            className="field__input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setPage(1);
            }}
          >
            <option value="all">{t('sales.allStatuses')}</option>
            <option value="completed">{t('sales.statusCompleted')}</option>
            <option value="voided">{t('sales.statusVoided')}</option>
          </select>
        </label>
        <label className="field">
          <span className="field__label">{t('sales.branch')}</span>
          <select
            className="field__input"
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('sales.allBranches')}</option>
            <option value={workspace.activeBranchId ?? ''}>{t('sales.activeBranch')}</option>
          </select>
        </label>
      </div>

      {sales.status === 'loading' || sales.status === 'idle' ? (
        <Skeleton height="18rem" />
      ) : sales.status === 'error' ? (
        <EmptyState title={t('sales.loadError')} />
      ) : !sales.data || sales.data.items.length === 0 ? (
        <EmptyState title={t('sales.empty')} />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>{t('sales.receiptNo')}</TH>
                <TH>{t('sales.date')}</TH>
                <TH>{t('sales.items')}</TH>
                <TH>{t('sales.cashier')}</TH>
                <TH>{t('sales.method')}</TH>
                <TH>{t('sales.total')}</TH>
                <TH>{t('sales.sync')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {sales.data.items.map((s) => (
                <SaleRow key={s.id} sale={s} />
              ))}
            </TBody>
          </Table>
          <Pagination
            page={sales.data.page}
            pageCount={Math.max(1, Math.ceil(sales.data.total / sales.data.pageSize))}
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}

function SaleRow({ sale }: { sale: Sale }) {
  const { t } = useTranslation();
  return (
    <TR>
      <TD>
        <Link to={`/app/sales/${sale.id}`}>{sale.receiptNo}</Link>
      </TD>
      <TD>{new Date(sale.createdAt).toLocaleString()}</TD>
      <TD>{sale.itemCount}</TD>
      <TD>{sale.cashierName}</TD>
      <TD>
        <Badge tone={sale.payment.method === 'cash' ? 'success' : 'info'}>
          {sale.payment.method === 'cash' ? t('pos.cash') : t('pos.card')}
        </Badge>
      </TD>
      <TD>{formatETB(sale.total)}</TD>
      <TD>
        <SyncBadge status={sale.syncStatus} />
      </TD>
      <TD>
        <Link className="btn btn--secondary btn--sm" to={`/app/sales/${sale.id}`}>
          {t('sales.view')}
        </Link>
      </TD>
    </TR>
  );
}

export function SyncBadge({ status }: { status: Sale['syncStatus'] }) {
  const { t } = useTranslation();
  const tone = status === 'synced' ? 'success' : status === 'pending_sync' ? 'warning' : 'danger';
  return <Badge tone={tone}>{t(`sales.sync.${status}` as never)}</Badge>;
}

// -- Register sessions --------------------------------------------------------------

function RegistersTab({
  service,
  businessId,
  canManage,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  canManage: boolean;
}) {
  const { t } = useTranslation();
  const sessions = useSessions(service, businessId);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getBusinessContextService()
      .listProfiles()
      .then((list) => {
        if (!cancelled) setProfiles(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const branchName = (id: string) =>
    profiles.flatMap((p) => p.branches).find((b) => b.branchId === id)?.branchName ?? id;

  if (sessions.status === 'loading' || sessions.status === 'idle')
    return <Skeleton height="14rem" />;
  if (sessions.status === 'error' || !sessions.data)
    return <EmptyState title={t('sales.loadError')} />;
  if (sessions.data.length === 0)
    return (
      <>
        {canManage && businessId ? (
          <RegisterConfigCard service={service} businessId={businessId} />
        ) : null}
        <EmptyState title={t('sales.noSessions')} />
      </>
    );

  // Open sessions first (longest-running on top), then recent history.
  const rows = [...sessions.data].sort((a, b) => {
    const openDiff = Number(b.status === 'open') - Number(a.status === 'open');
    return openDiff !== 0 ? openDiff : b.createdAt.localeCompare(a.createdAt);
  });

  return (
    <div className="page-stack">
      {canManage && businessId ? (
        <RegisterConfigCard service={service} businessId={businessId} />
      ) : null}
      <section className="ui-card">
        <Table>
          <THead>
            <TR>
              <TH>{t('sales.register')}</TH>
              <TH>{t('sales.branch')}</TH>
              <TH>{t('sales.opened')}</TH>
              <TH>{t('sales.openingFloat')}</TH>
              <TH>{t('sales.expectedCash')}</TH>
              <TH>{t('sales.actualCash')}</TH>
              <TH>{t('sales.difference')}</TH>
              <TH>{t('sales.closedBy')}</TH>
              <TH>{t('sales.status')}</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {rows.map((s) => (
              <SessionRow
                key={s.id}
                session={s}
                branchName={branchName(s.branchId)}
                onView={() => setDetailId(s.id)}
              />
            ))}
          </TBody>
        </Table>
      </section>

      <SessionDetailDialog
        service={service}
        businessId={businessId}
        sessionId={detailId}
        onClose={() => setDetailId(null)}
      />
    </div>
  );
}

function SessionRow({
  session,
  branchName,
  onView,
}: {
  session: RegisterSession;
  branchName: string;
  onView: () => void;
}) {
  const { t } = useTranslation();
  const diff = session.difference;
  const ageHours = session.openedAt
    ? (Date.now() - new Date(session.openedAt).getTime()) / 3_600_000
    : null;
  return (
    <TR>
      <TD>{session.registerName}</TD>
      <TD>{branchName}</TD>
      <TD>
        {session.openedByName} · {new Date(session.createdAt).toLocaleString()}
        {session.status === 'open' && ageHours !== null ? (
          <div className="muted">{t('sales.duration', { hours: Math.floor(ageHours) })}</div>
        ) : null}
      </TD>
      <TD>{formatETB(session.openingFloat)}</TD>
      <TD>{session.expectedCash !== undefined ? formatETB(session.expectedCash) : '—'}</TD>
      <TD>{session.actualCash !== undefined ? formatETB(session.actualCash) : '—'}</TD>
      <TD>
        {diff !== undefined ? (
          <Badge tone={diff === 0 ? 'success' : 'warning'}>{formatETB(diff)}</Badge>
        ) : (
          '—'
        )}
      </TD>
      <TD>{session.closedByName ?? '—'}</TD>
      <TD>
        <div className="pos-session__badges">
          <Badge tone={session.status === 'open' ? 'success' : 'neutral'}>
            {t(`sales.session.${session.status}` as never)}
          </Badge>
          {session.requiresReview ? <Badge tone="danger">{t('sales.reviewBadge')}</Badge> : null}
          {session.openingSource === 'HANDOVER' ? (
            <Badge tone="info">{t('sales.sourceHandover')}</Badge>
          ) : null}
        </div>
      </TD>
      <TD>
        <Button variant="secondary" onClick={onView}>
          {t('sales.view')}
        </Button>
      </TD>
    </TR>
  );
}

function SessionDetailDialog({
  service,
  businessId,
  sessionId,
  onClose,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  sessionId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<RegisterSessionDetail | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    if (!businessId || !sessionId) {
      setDetail(null);
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    service
      .getSessionDetail(businessId, sessionId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setStatus('idle');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [service, businessId, sessionId]);

  const s = detail?.session;
  return (
    <Dialog
      open={sessionId !== null}
      onClose={onClose}
      title={s ? `${s.registerName} — ${s.openedByName}` : t('sales.sessionDetail')}
    >
      {status === 'loading' ? (
        <Skeleton height="8rem" />
      ) : status === 'error' || !s ? (
        <EmptyState title={t('sales.loadError')} />
      ) : (
        <div className="inv-form">
          <div className="pos-totals__row">
            <span>{t('sales.opened')}</span>
            <span>
              {s.openedByName} · {new Date(s.createdAt).toLocaleString()}
            </span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.openingFloat')}</span>
            <span>{formatETB(s.openingFloat)}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.expectedCash')}</span>
            <span>{s.expectedCash !== undefined ? formatETB(s.expectedCash) : '—'}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.actualCash')}</span>
            <span>{s.actualCash !== undefined ? formatETB(s.actualCash) : '—'}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.difference')}</span>
            <span>{s.difference !== undefined ? formatETB(s.difference) : '—'}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.closedBy')}</span>
            <span>
              {s.closedByName ?? '—'}
              {s.closedAt ? ` · ${new Date(s.closedAt).toLocaleString()}` : ''}
            </span>
          </div>
          {s.closingNotes ? (
            <div className="pos-totals__row">
              <span>{t('sales.closingNotes')}</span>
              <span>{s.closingNotes}</span>
            </div>
          ) : null}
          {s.requiresReview ? <Badge tone="danger">{t('sales.reviewBadge')}</Badge> : null}

          <h3 className="ui-card__title">{t('sales.handoverHistory')}</h3>
          {detail && detail.handovers.length > 0 ? (
            <ul className="pos-handover-list">
              {detail.handovers.map((h) => (
                <li key={h.id}>
                  {h.fromMembershipId} → {h.toMembershipId} ·{' '}
                  {t('sales.handoverVariance', { amount: formatETB(h.variance) })} ·{' '}
                  {new Date(h.createdAt).toLocaleString()}
                  {h.notes ? <div className="muted">{h.notes}</div> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('sales.noHandovers')}</p>
          )}
        </div>
      )}
    </Dialog>
  );
}

// -- Pending offline transactions -------------------------------------------------------

function PendingTab({
  service,
  businessId,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const pending = usePendingTransactions(service, businessId);
  const [busy, setBusy] = useState(false);

  const sync = async () => {
    setBusy(true);
    try {
      const r = await service.syncPending();
      pending.refresh();
      push(
        t('pos.syncDone', { synced: r.synced, rejected: r.rejected, remaining: r.remaining }),
        r.rejected > 0 ? 'info' : 'success',
      );
    } catch (e) {
      push(e instanceof Error ? e.message : t('pos.syncFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const retry = async (tx: OfflineTransaction) => {
    setBusy(true);
    try {
      await service.retryTransaction(tx.clientTransactionId);
      pending.refresh();
      push(t('pos.retryDone'), 'success');
    } catch (e) {
      push(e instanceof Error ? e.message : t('pos.retryFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (pending.status === 'loading' || pending.status === 'idle') return <Skeleton height="14rem" />;
  if (pending.status === 'error') return <EmptyState title={t('sales.loadError')} />;
  const items = pending.data ?? [];
  if (items.length === 0) return <EmptyState title={t('sales.noPending')} />;

  return (
    <section className="ui-card">
      <div className="inv-toolbar">
        <p className="muted">{t('sales.pendingHint')}</p>
        <Button onClick={() => void sync()} loading={busy}>
          {t('pos.syncNow')}
        </Button>
      </div>
      <Table>
        <THead>
          <TR>
            <TH>{t('sales.txId')}</TH>
            <TH>{t('sales.branch')}</TH>
            <TH>{t('sales.created')}</TH>
            <TH>{t('sales.attempts')}</TH>
            <TH>{t('sales.state')}</TH>
            <TH>{t('sales.lastError')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {items.map((tx) => (
            <TR key={tx.clientTransactionId}>
              <TD>
                <code>{tx.clientTransactionId.slice(0, 18)}…</code>
              </TD>
              <TD>{tx.branchId}</TD>
              <TD>{new Date(tx.createdAt).toLocaleString()}</TD>
              <TD>{tx.attempts}</TD>
              <TD>
                <Badge
                  tone={
                    tx.state === 'synced'
                      ? 'success'
                      : tx.state === 'pending' || tx.state === 'syncing'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {tx.state}
                </Badge>
              </TD>
              <TD>{tx.lastError ?? '—'}</TD>
              <TD>
                {tx.state === 'rejected' || tx.state === 'conflict' ? (
                  <Button variant="secondary" onClick={() => void retry(tx)} loading={busy}>
                    {t('pos.retry')}
                  </Button>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </section>
  );
}

// -- Reconciliation exceptions --------------------------------------------------------------

function ExceptionsTab({
  service,
  businessId,
  canResolve,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  canResolve: boolean;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const exceptions = useExceptions(service, businessId);
  const [resolveTarget, setResolveTarget] = useState<ReconciliationException | null>(null);
  const [resolution, setResolution] = useState<'written_off' | 'stock_replenished'>('written_off');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const doResolve = async () => {
    if (!businessId || !resolveTarget) return;
    setBusy(true);
    try {
      await service.resolveException(businessId, resolveTarget.id, { resolution, notes });
      setResolveTarget(null);
      setNotes('');
      exceptions.refresh();
      push(t('sales.exceptionResolved'), 'success');
    } catch (e) {
      push(e instanceof Error ? e.message : t('sales.resolveFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (exceptions.status === 'loading' || exceptions.status === 'idle')
    return <Skeleton height="14rem" />;
  if (exceptions.status === 'error') return <EmptyState title={t('sales.loadError')} />;
  const items = exceptions.data ?? [];
  if (items.length === 0) return <EmptyState title={t('sales.noExceptions')} />;

  return (
    <section className="ui-card">
      <p className="muted inv-toolbar__hint">{t('sales.exceptionsHint')}</p>
      <Table>
        <THead>
          <TR>
            <TH>{t('sales.txId')}</TH>
            <TH>{t('sales.cashier')}</TH>
            <TH>{t('sales.summary')}</TH>
            <TH>{t('sales.requested')}</TH>
            <TH>{t('sales.availableNow')}</TH>
            <TH>{t('sales.reason')}</TH>
            <TH>{t('sales.status')}</TH>
            <TH />
          </TR>
        </THead>
        <TBody>
          {items.map((ex) => (
            <TR key={ex.id}>
              <TD>
                <code>{ex.clientTransactionId.slice(0, 14)}…</code>
              </TD>
              <TD>{ex.cashierName}</TD>
              <TD>{ex.summary}</TD>
              <TD>{ex.requestedQty}</TD>
              <TD>{ex.availableQty}</TD>
              <TD>{ex.reason}</TD>
              <TD>
                <Badge tone={ex.status === 'open' ? 'danger' : 'success'}>
                  {t(`sales.excStatus.${ex.status}` as never)}
                </Badge>
              </TD>
              <TD>
                {ex.status === 'open' && canResolve ? (
                  <Button variant="secondary" onClick={() => setResolveTarget(ex)}>
                    {t('sales.resolve')}
                  </Button>
                ) : ex.status === 'resolved' ? (
                  <span className="muted">
                    {ex.resolvedByName} · {ex.resolution}
                  </span>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>

      <Dialog
        open={resolveTarget !== null}
        onClose={() => setResolveTarget(null)}
        title={t('sales.resolveTitle')}
      >
        {resolveTarget ? (
          <div className="inv-form">
            <p>
              <strong>{resolveTarget.summary}</strong> — {resolveTarget.clientTransactionId}
            </p>
            <p className="muted">{resolveTarget.reason}</p>
            <label className="field">
              <span className="field__label">{t('sales.resolution')}</span>
              <select
                className="field__input"
                value={resolution}
                onChange={(e) =>
                  setResolution(e.target.value as 'written_off' | 'stock_replenished')
                }
              >
                <option value="written_off">{t('sales.resWrittenOff')}</option>
                <option value="stock_replenished">{t('sales.resReplenished')}</option>
              </select>
            </label>
            <label className="field">
              <span className="field__label">{t('sales.resolutionNotes')}</span>
              <input
                className="field__input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className="dialog__actions">
              <Button variant="secondary" onClick={() => setResolveTarget(null)} disabled={busy}>
                {t('inventory.common.cancel')}
              </Button>
              <Button onClick={() => void doResolve()} loading={busy}>
                {t('sales.resolve')}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}

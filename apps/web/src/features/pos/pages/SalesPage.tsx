import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  useExceptions,
  usePendingTransactions,
  useSales,
  useSalesService,
  useSessions,
} from '../hooks/use-sales';
import { formatETB } from '../../dashboard/lib/format';
import type { Sale } from '../api/sales.types';
import type { OfflineTransaction } from '../../../lib/offline';
import type { ReconciliationException } from '../api/sales.types';
import '../pos.css';
import '../../inventory/inventory.css';

const PAGE_SIZE = 10;

function SyncBadge({ status }: { status: Sale['syncStatus'] }) {
  const { t } = useTranslation();
  const tone = status === 'synced' ? 'success' : status === 'pending_sync' ? 'warning' : 'danger';
  return <Badge tone={tone}>{t(`sales.sync.${status}` as never)}</Badge>;
}

export function SalesPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const { service } = useSalesService();
  const canViewSales = true; // TODO: use permissions
  const canManage = true; // TODO: use permissions

  const sales = useSales(service, businessId, { page: 1, pageSize: 1 });
  const sessions = useSessions(service, businessId);
  const pending = usePendingTransactions(service, businessId);
  const exceptions = useExceptions(service, businessId);

  const salesCount = sales.data?.total ?? 0;
  const sessionCount = sessions.data?.length ?? 0;
  const pendingCount = pending.data?.length ?? 0;
  const exceptionCount = exceptions.data?.length ?? 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('sales.title')}</h1>
          <p className="page-header__sub">{t('sales.subtitle')}</p>
        </div>
        <Link to="/pos" className="button button--primary">
          {t('nav.pos')}
        </Link>
      </header>

      <div className="pos-stats-grid">
        <Card className="pos-stat-card">
          <span className="pos-stat-card__value">{salesCount}</span>
          <span className="pos-stat-card__label">{t('sales.stat.totalSales')}</span>
        </Card>
        <Card className="pos-stat-card">
          <span className="pos-stat-card__value">{sessionCount}</span>
          <span className="pos-stat-card__label">{t('sales.stat.activeRegisters')}</span>
        </Card>
        <Card className="pos-stat-card">
          <span className="pos-stat-card__value">{pendingCount}</span>
          <span className="pos-stat-card__label">{t('sales.stat.pendingSync')}</span>
        </Card>
        <Card className="pos-stat-card">
          <span className="pos-stat-card__value">{exceptionCount}</span>
          <span className="pos-stat-card__label">{t('sales.stat.exceptions')}</span>
        </Card>
      </div>

      <section className="pos-actions-section">
        <h2 className="pos-actions-section__title">{t('sales.quickActions')}</h2>
        <div className="pos-actions-grid">
          <Link to="#sales-history" className="pos-action-card">
            <div className="pos-action-card__content">
              <h3 className="pos-action-card__title">{t('sales.viewSalesHistory')}</h3>
              <p className="pos-action-card__description">{t('sales.viewSalesHistoryDesc')}</p>
            </div>
            <Badge tone="info" className="pos-action-card__badge">
              {salesCount}
            </Badge>
          </Link>
          <Link to="#registers" className="pos-action-card">
            <div className="pos-action-card__content">
              <h3 className="pos-action-card__title">{t('sales.manageRegisters')}</h3>
              <p className="pos-action-card__description">{t('sales.manageRegistersDesc')}</p>
            </div>
            <Badge tone="info" className="pos-action-card__badge">
              {sessionCount}
            </Badge>
          </Link>
          <Link to="#pending" className="pos-action-card">
            <div className="pos-action-card__content">
              <h3 className="pos-action-card__title">{t('sales.viewPending')}</h3>
              <p className="pos-action-card__description">{t('sales.viewPendingDesc')}</p>
            </div>
            <Badge tone={pendingCount > 0 ? 'warning' : 'info'} className="pos-action-card__badge">
              {pendingCount}
            </Badge>
          </Link>
          <Link to="#exceptions" className="pos-action-card">
            <div className="pos-action-card__content">
              <h3 className="pos-action-card__title">{t('sales.viewExceptions')}</h3>
              <p className="pos-action-card__description">{t('sales.viewExceptionsDesc')}</p>
            </div>
            <Badge tone={exceptionCount > 0 ? 'danger' : 'info'} className="pos-action-card__badge">
              {exceptionCount}
            </Badge>
          </Link>
        </div>
      </section>

      <section id="sales-history" className="pos-section">
        <h2 className="pos-section__title">{t('sales.tab.sales')}</h2>
        <SalesHistoryTab service={service} businessId={businessId} canViewSales={canViewSales} />
      </section>

      <section id="registers" className="pos-section">
        <h2 className="pos-section__title">{t('sales.tab.registers')}</h2>
        <RegistersTab service={service} businessId={businessId} canManage={canManage} />
      </section>

      <section id="pending" className="pos-section">
        <h2 className="pos-section__title">{t('sales.tab.pending')}</h2>
        <PendingTab service={service} businessId={businessId} />
      </section>

      <section id="exceptions" className="pos-section">
        <h2 className="pos-section__title">{t('sales.tab.exceptions')}</h2>
        <ExceptionsTab service={service} businessId={businessId} />
      </section>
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
            data-tour="sales-search"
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
          <Table data-tour="sales-table">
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

  if (!canManage) {
    return <EmptyState title={t('sales.noAccess')} />;
  }

  return (
    <section className="ui-card">
      <h2 className="ui-card__title">Register Sessions</h2>
      {sessions.status === 'loading' || sessions.status === 'idle' ? (
        <Skeleton height="18rem" />
      ) : sessions.status === 'error' ? (
        <EmptyState title={t('sales.loadError')} />
      ) : !sessions.data || sessions.data.length === 0 ? (
        <EmptyState title="No register sessions found" />
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Register</TH>
              <TH>Opened By</TH>
              <TH>Opened At</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {sessions.data.map((s) => (
              <TR key={s.id}>
                <TD>{s.registerName}</TD>
                <TD>{s.openedByName}</TD>
                <TD>{new Date(s.createdAt).toLocaleString()}</TD>
                <TD>
                  <Badge tone={s.closedAt ? 'success' : 'info'}>
                    {s.closedAt ? 'Closed' : 'Open'}
                  </Badge>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </section>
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
  const { push } = useToast();
  const pending = usePendingTransactions(service, businessId);
  const [syncing, setSyncing] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);

  const handleSyncAll = async () => {
    if (!businessId) return;
    setSyncing(true);
    try {
      const result = await service.syncPending();
      push(
        `Synced ${result.synced}, rejected ${result.rejected}, ${result.remaining} remaining`,
        result.rejected > 0 ? 'info' : 'success',
      );
      // Refresh the list
      await service.listPendingTransactions();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Sync failed';
      push(message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleRetry = async (clientTransactionId: string) => {
    if (!businessId) return;
    setRetryingId(clientTransactionId);
    try {
      await service.retryTransaction(clientTransactionId);
      push('Transaction queued for retry', 'success');
      // Refresh the list
      await service.listPendingTransactions();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Retry failed';
      push(message, 'error');
    } finally {
      setRetryingId(null);
    }
  };

  if (pending.status === 'loading' || pending.status === 'idle') {
    return <Skeleton height="18rem" />;
  }
  if (pending.status === 'error') {
    return <EmptyState title="Failed to load pending transactions" />;
  }
  if (!pending.data || pending.data.length === 0) {
    return <EmptyState title="No pending transactions" />;
  }

  return (
    <section className="ui-card">
      <div className="pos-section-header">
        <h2 className="ui-card__title">Pending Synchronization</h2>
        <Button variant="primary" disabled={syncing} onClick={handleSyncAll}>
          {syncing ? 'Syncing...' : 'Sync All'}
        </Button>
      </div>
      <Table>
        <THead>
          <TR>
            <TH>Transaction ID</TH>
            <TH>Date</TH>
            <TH>Branch</TH>
            <TH>Status</TH>
            <TH>Attempts</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {pending.data.map((tx) => (
            <TR key={tx.clientTransactionId}>
              <TD>
                <code>{tx.clientTransactionId}</code>
              </TD>
              <TD>{new Date(tx.createdAt).toLocaleString()}</TD>
              <TD>{tx.branchId}</TD>
              <TD>
                <SyncStateBadge state={tx.state} />
              </TD>
              <TD>{tx.attempts}</TD>
              <TD>
                <div className="button-group">
                  <Button variant="secondary" onClick={() => setViewId(tx.clientTransactionId)}>
                    View
                  </Button>
                  {(tx.state === 'rejected' || tx.state === 'conflict') && (
                    <Button
                      variant="primary"
                      disabled={retryingId === tx.clientTransactionId}
                      onClick={() => handleRetry(tx.clientTransactionId)}
                    >
                      {retryingId === tx.clientTransactionId ? 'Retrying...' : 'Retry'}
                    </Button>
                  )}
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      {viewId && (
        <TransactionDetailDialog
          tx={pending.data.find((t) => t.clientTransactionId === viewId) ?? null}
          onClose={() => setViewId(null)}
        />
      )}
    </section>
  );
}

function SyncStateBadge({ state }: { state: OfflineTransaction['state'] }) {
  const tone =
    state === 'synced'
      ? 'success'
      : state === 'syncing'
        ? 'info'
        : state === 'rejected' || state === 'conflict'
          ? 'danger'
          : 'neutral';
  return <Badge tone={tone}>{state}</Badge>;
}

function TransactionDetailDialog({
  tx,
  onClose,
}: {
  tx: OfflineTransaction | null;
  onClose: () => void;
}) {
  if (!tx) return null;

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog__header">
          <h3>Transaction Details</h3>
          <button className="dialog__close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="dialog__body">
          <div className="inv-form">
            <div className="pos-totals__row">
              <span>Transaction ID</span>
              <span>
                <code>{tx.clientTransactionId}</code>
              </span>
            </div>
            <div className="pos-totals__row">
              <span>Date</span>
              <span>{new Date(tx.createdAt).toLocaleString()}</span>
            </div>
            <div className="pos-totals__row">
              <span>Branch</span>
              <span>{tx.branchId}</span>
            </div>
            <div className="pos-totals__row">
              <span>Status</span>
              <span>
                <SyncStateBadge state={tx.state} />
              </span>
            </div>
            <div className="pos-totals__row">
              <span>Attempts</span>
              <span>{tx.attempts}</span>
            </div>
            {tx.lastError && (
              <div className="pos-totals__row">
                <span>Last Error</span>
                <span className="pos-error">{tx.lastError}</span>
              </div>
            )}
            {tx.serverTransactionId && (
              <div className="pos-totals__row">
                <span>Server Transaction ID</span>
                <span>
                  <code>{tx.serverTransactionId}</code>
                </span>
              </div>
            )}
            <div className="pos-totals__row">
              <span>Payload</span>
              <pre className="pos-payload">{JSON.stringify(tx.payload, null, 2)}</pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// -- Reconciliation exceptions -------------------------------------------------------

function ExceptionsTab({
  service,
  businessId,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
}) {
  const { push } = useToast();
  const exceptions = useExceptions(service, businessId);
  const [viewId, setViewId] = useState<string | null>(null);
  const [resolutionDialog, setResolutionDialog] = useState<{
    id: string;
    resolution: 'written_off' | 'stock_replenished';
  } | null>(null);

  const handleResolve = async (
    exceptionId: string,
    resolution: 'written_off' | 'stock_replenished',
    notes?: string,
  ) => {
    if (!businessId) return;
    try {
      await service.resolveException(businessId, exceptionId, { resolution, notes });
      push('Exception resolved', 'success');
      // Refresh the list
      await service.listExceptions(businessId);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to resolve exception';
      push(message, 'error');
    } finally {
      setResolutionDialog(null);
    }
  };

  if (exceptions.status === 'loading' || exceptions.status === 'idle') {
    return <Skeleton height="18rem" />;
  }
  if (exceptions.status === 'error') {
    return <EmptyState title="Failed to load exceptions" />;
  }
  if (!exceptions.data || exceptions.data.length === 0) {
    return <EmptyState title="No exceptions" />;
  }

  return (
    <section className="ui-card">
      <h2 className="ui-card__title">Reconciliation Exceptions</h2>
      <Table>
        <THead>
          <TR>
            <TH>Exception ID</TH>
            <TH>Date</TH>
            <TH>Summary</TH>
            <TH>Reason</TH>
            <TH>Status</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {exceptions.data.map((e) => (
            <TR key={e.id}>
              <TD>
                <code>{e.id}</code>
              </TD>
              <TD>{new Date(e.createdAt).toLocaleString()}</TD>
              <TD>{e.summary}</TD>
              <TD>{e.reason}</TD>
              <TD>
                <ExceptionStatusBadge status={e.status} />
              </TD>
              <TD>
                <div className="button-group">
                  <Button variant="secondary" onClick={() => setViewId(e.id)}>
                    View
                  </Button>
                  {e.status === 'open' && (
                    <>
                      <Button
                        variant="secondary"
                        onClick={() => setResolutionDialog({ id: e.id, resolution: 'written_off' })}
                      >
                        Write Off
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          setResolutionDialog({ id: e.id, resolution: 'stock_replenished' })
                        }
                      >
                        Replenish
                      </Button>
                    </>
                  )}
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      {viewId && (
        <ExceptionDetailDialog
          exception={exceptions.data.find((e) => e.id === viewId) ?? null}
          onClose={() => setViewId(null)}
        />
      )}
      {resolutionDialog && (
        <ResolutionDialog
          exception={exceptions.data.find((e) => e.id === resolutionDialog.id) ?? null}
          resolution={resolutionDialog.resolution}
          onResolve={(notes) =>
            handleResolve(resolutionDialog.id, resolutionDialog.resolution, notes)
          }
          onCancel={() => setResolutionDialog(null)}
        />
      )}
    </section>
  );
}

function ExceptionStatusBadge({ status }: { status: ReconciliationException['status'] }) {
  const tone = status === 'resolved' ? 'success' : status === 'open' ? 'danger' : 'neutral';
  return <Badge tone={tone}>{status}</Badge>;
}

function ExceptionDetailDialog({
  exception,
  onClose,
}: {
  exception: ReconciliationException | null;
  onClose: () => void;
}) {
  if (!exception) return null;

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog__header">
          <h3>Exception Details</h3>
          <button className="dialog__close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="dialog__body">
          <div className="inv-form">
            <div className="pos-totals__row">
              <span>Exception ID</span>
              <span>
                <code>{exception.id}</code>
              </span>
            </div>
            <div className="pos-totals__row">
              <span>Date</span>
              <span>{new Date(exception.createdAt).toLocaleString()}</span>
            </div>
            <div className="pos-totals__row">
              <span>Summary</span>
              <span>{exception.summary}</span>
            </div>
            <div className="pos-totals__row">
              <span>Product</span>
              <span>
                {exception.productName} {exception.variantName ? `(${exception.variantName})` : ''}
              </span>
            </div>
            <div className="pos-totals__row">
              <span>Requested Qty</span>
              <span>{exception.requestedQty}</span>
            </div>
            <div className="pos-totals__row">
              <span>Available Qty</span>
              <span>{exception.availableQty}</span>
            </div>
            <div className="pos-totals__row">
              <span>Reason</span>
              <span>{exception.reason}</span>
            </div>
            <div className="pos-totals__row">
              <span>Attempts</span>
              <span>{exception.attempts}</span>
            </div>
            <div className="pos-totals__row">
              <span>Status</span>
              <span>
                <ExceptionStatusBadge status={exception.status} />
              </span>
            </div>
            {exception.resolution && (
              <div className="pos-totals__row">
                <span>Resolution</span>
                <span>{exception.resolution}</span>
              </div>
            )}
            {exception.resolutionNotes && (
              <div className="pos-totals__row">
                <span>Resolution Notes</span>
                <span>{exception.resolutionNotes}</span>
              </div>
            )}
            {exception.resolvedByName && (
              <div className="pos-totals__row">
                <span>Resolved By</span>
                <span>{exception.resolvedByName}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ResolutionDialog({
  exception,
  resolution,
  onResolve,
  onCancel,
}: {
  exception: ReconciliationException | null;
  resolution: 'written_off' | 'stock_replenished';
  onResolve: (notes?: string) => void;
  onCancel: () => void;
}) {
  const [notes, setNotes] = useState('');

  if (!exception) return null;

  const resolutionText = resolution === 'written_off' ? 'Write Off' : 'Replenish Stock';

  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog__header">
          <h3>Resolve Exception</h3>
          <button className="dialog__close" onClick={onCancel}>
            ×
          </button>
        </div>
        <div className="dialog__body">
          <div className="inv-form">
            <p>
              Resolve exception "{exception.summary}" as {resolutionText}?
            </p>
            <div className="field">
              <label className="field__label">Resolution Notes</label>
              <textarea
                className="field__input"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes about this resolution..."
              />
            </div>
            <div className="dialog__actions">
              <Button variant="secondary" onClick={onCancel}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => onResolve(notes || undefined)}>
                Confirm
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

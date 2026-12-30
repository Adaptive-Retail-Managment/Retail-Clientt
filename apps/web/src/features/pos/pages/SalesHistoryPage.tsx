import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Badge,
  EmptyState,
  Pagination,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { formatETB } from '../../dashboard/lib/format';
import type { Sale } from '../api/sales.types';
import {
  useRegisterCashiers,
  useSales,
  useSalesService,
  useSessions,
} from '../hooks/use-sales';
import '../pos.css';
import '../../inventory/inventory.css';

const PAGE_SIZE = 10;

/**
 * Sales history — searchable, filterable list of completed and recorded
 * sales. Details, receipts, returns and voids live on the sale detail page.
 * Gated by sales.view (owner/admin/manager); the service scopes results to
 * the caller's branch permissions in both demo and API mode.
 */
export function SalesHistoryPage() {
  const { t } = useTranslation();
  const ctx = useSalesService();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [method, setMethod] = useState<'all' | 'cash' | 'card'>('all');
  const [status, setStatus] = useState<'all' | 'completed' | 'voided'>('all');
  const [branchFilter, setBranchFilter] = useState('');
  const [cashier, setCashier] = useState('');
  const [sync, setSync] = useState<'all' | Sale['syncStatus']>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  // Debounce the free-text search so each keystroke doesn't refetch.
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const query = useMemo(
    () => ({
      q: debounced || undefined,
      method,
      status,
      branchId: branchFilter || undefined,
      cashierId: cashier || undefined,
      syncStatus: sync,
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
      sort: '-date' as const,
    }),
    [debounced, method, status, branchFilter, cashier, sync, from, to, page],
  );
  const sales = useSales(ctx.service, businessId, query);

  // Cashier filter options: the register-cashier directory (API mode) plus
  // distinct session openers (demo mode has no member directory). Session
  // openedBy matches sale.cashierId in both service modes.
  const sessions = useSessions(ctx.service, businessId);
  const cashiers = useRegisterCashiers(ctx.service, businessId, ctx.branchId);
  const cashierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cashiers.data ?? []) map.set(c.membershipId, c.displayName);
    for (const s of sessions.data ?? []) {
      if (s.openedBy && !map.has(s.openedBy)) {
        map.set(s.openedBy, s.openedByName || s.openedBy);
      }
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cashiers.data, sessions.data]);

  if (!ctx.canViewSales) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <h1>{t('sales.history.title')}</h1>
            <p className="page-header__sub">{t('sales.history.subtitle')}</p>
          </div>
        </header>
        <EmptyState title={t('sales.noAccess')} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('sales.history.title')}</h1>
          <p className="page-header__sub">{t('sales.history.subtitle')}</p>
        </div>
      </header>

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
            <span className="field__label">{t('sales.cashier')}</span>
            <select
              className="field__input"
              value={cashier}
              onChange={(e) => {
                setCashier(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('sales.allCashiers')}</option>
              {cashierOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('sales.syncStatus')}</span>
            <select
              className="field__input"
              value={sync}
              onChange={(e) => {
                setSync(e.target.value as typeof sync);
                setPage(1);
              }}
            >
              <option value="all">{t('sales.allSyncStates')}</option>
              <option value="synced">{t('sales.sync.synced')}</option>
              <option value="pending_sync">{t('sales.sync.pending_sync')}</option>
              <option value="rejected">{t('sales.sync.rejected')}</option>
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
          <label className="field">
            <span className="field__label">{t('reports.filters.from')}</span>
            <input
              className="field__input"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="field">
            <span className="field__label">{t('reports.filters.to')}</span>
            <input
              className="field__input"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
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
    </div>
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

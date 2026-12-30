import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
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
  TextField,
} from '../../../components/ui';
import { formatETB } from '../../dashboard/lib/format';
import { useBusinessProfile } from '../../inventory/hooks/use-inventory';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useOrders, usePurchasingService, useSuppliers } from '../hooks/use-purchasing';
import type { PurchaseOrderStatus } from '../api/purchasing.types';
import { orderTone } from './PurchasingOverviewPage';

const STATUSES: PurchaseOrderStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'ordered',
  'partially_received',
  'received',
  'cancelled',
];

const PAGE_SIZE = 10;

/** Purchase order list with status/supplier/branch/date filters. */
export function PurchaseOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const ctx = usePurchasingService();
  const businessId = workspace.activeBusinessId;
  const profile = useBusinessProfile(businessId);

  const [status, setStatus] = useState<PurchaseOrderStatus | 'all'>('all');
  const [supplierId, setSupplierId] = useState('all');
  const [branchId, setBranchId] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const query = useMemo(
    () => ({
      status,
      supplierId: supplierId === 'all' ? undefined : supplierId,
      branchId: branchId === 'all' ? undefined : branchId,
      from: from || undefined,
      to: to || undefined,
      q: q || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [status, supplierId, branchId, from, to, q, page],
  );

  const orders = useOrders(ctx.service, businessId, query);
  const suppliers = useSuppliers(ctx.service, businessId, { pageSize: 50 });

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('purchasing.orders.title')}</h1>
          <p className="page-header__sub">{t('purchasing.orders.subtitle')}</p>
        </div>
        {ctx.canWriteOrders && businessId ? (
          <Button onClick={() => navigate('/app/purchasing/orders/new?modal=true')}>
            {t('purchasing.orders.new')}
          </Button>
        ) : null}
      </header>

      <Card>
        <div className="purchasing-filters">
          <TextField
            label={t('purchasing.common.search')}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <label className="field">
            <span className="field__label">{t('purchasing.common.status')}</span>
            <select
              className="field__input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as PurchaseOrderStatus | 'all');
                setPage(1);
              }}
            >
              <option value="all">{t('purchasing.common.all')}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`purchasing.orders.status.${s}` as TranslationKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('purchasing.common.supplier')}</span>
            <select
              className="field__input"
              value={supplierId}
              onChange={(e) => {
                setSupplierId(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">{t('purchasing.common.all')}</option>
              {(suppliers.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('purchasing.common.branch')}</span>
            <select
              className="field__input"
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">{t('purchasing.common.all')}</option>
              {(profile.data?.branches ?? []).map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.branchName}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('purchasing.orders.filter.from')}</span>
            <input
              type="date"
              className="field__input"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="field">
            <span className="field__label">{t('purchasing.orders.filter.to')}</span>
            <input
              type="date"
              className="field__input"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>

        {orders.status === 'loading' || orders.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : orders.status === 'error' ? (
          <EmptyState title={t('purchasing.common.error')} description="" />
        ) : !orders.data?.items.length ? (
          <EmptyState title={t('purchasing.orders.empty')} description="" />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{t('purchasing.orders.col.poNumber')}</TH>
                  <TH>{t('purchasing.orders.col.supplier')}</TH>
                  <TH>{t('purchasing.orders.col.branch')}</TH>
                  <TH>{t('purchasing.orders.col.status')}</TH>
                  <TH>{t('purchasing.orders.col.expected')}</TH>
                  <TH>{t('purchasing.orders.col.total')}</TH>
                  <TH>{t('purchasing.orders.col.created')}</TH>
                </TR>
              </THead>
              <TBody>
                {orders.data.items.map((o) => (
                  <TR key={o.id}>
                    <TD>
                      <Link to={`/app/purchasing/orders/${o.id}`}>{o.poNumber}</Link>
                    </TD>
                    <TD>{o.supplierName}</TD>
                    <TD>{branchName(o.branchId)}</TD>
                    <TD>
                      <Badge tone={orderTone(o.status)}>
                        {t(`purchasing.orders.status.${o.status}` as TranslationKey)}
                      </Badge>
                    </TD>
                    <TD>{o.expectedDeliveryDate ?? '—'}</TD>
                    <TD>{formatETB(o.total)}</TD>
                    <TD>{new Date(o.createdAt).toLocaleDateString()}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={orders.data.page}
              pageCount={Math.max(1, Math.ceil(orders.data.total / orders.data.pageSize))}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>
    </div>
  );
}

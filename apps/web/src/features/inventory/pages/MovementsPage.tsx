import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Card,
  Dialog,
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
import { useWorkspace } from '../../../app/contexts/workspace';
import { useBusinessProfile, useInventoryService, useMovements } from '../hooks/use-inventory';
import type { MovementQuery, StockMovement, StockMovementType } from '../api/inventory.types';

const PAGE_SIZE = 10;
const TYPES: (StockMovementType | 'all')[] = [
  'all',
  'initial',
  'receiving',
  'adjustment',
  'stocktake',
  'transfer_out',
  'transfer_in',
  'return',
  'quarantine',
  'release',
];

function typeTone(type: StockMovementType): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  if (type === 'transfer_out' || type === 'quarantine') return 'warning';
  if (type === 'adjustment' || type === 'stocktake') return 'info';
  return 'success';
}

function MovementDetail({
  movement,
  branchName,
  onClose,
}: {
  movement: StockMovement;
  branchName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const rows: [string, string][] = [
    [t('inventory.movement.col.date'), new Date(movement.createdAt).toLocaleString()],
    [
      t('inventory.movement.col.product'),
      `${movement.productName}${movement.variantName ? ` — ${movement.variantName}` : ''}`,
    ],
    [t('inventory.movement.col.sku'), movement.productSku],
    [t('inventory.movement.col.branch'), branchName],
    [
      t('inventory.movement.col.type'),
      t(`inventory.movement.type.${movement.type}` as TranslationKey),
    ],
    [t('inventory.movement.col.delta'), String(movement.qtyDelta)],
    [t('inventory.movement.col.before'), String(movement.onHandBefore)],
    [t('inventory.movement.col.after'), String(movement.onHandAfter)],
    [t('inventory.movement.col.reason'), movement.reason ?? '—'],
    [t('inventory.movement.col.reference'), movement.referenceId ?? '—'],
    [t('inventory.movement.col.performedBy'), movement.performedBy],
    [t('inventory.movement.col.notes'), movement.notes ?? '—'],
  ];
  return (
    <Dialog open onClose={onClose} title={t('inventory.movements.detailTitle')}>
      <dl className="inv-detail-list">
        {rows.map(([k, v]) => (
          <div key={k} className="inv-detail-row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

/**
 * Stock movement history — immutable audit log. Movements are append-only;
 * the UI intentionally offers no edit/delete actions.
 */
export function MovementsPage({
  service: serviceProp,
}: {
  service?: ReturnType<typeof useInventoryService>['service'];
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const businessId = workspace.activeBusinessId;

  const profile = useBusinessProfile(businessId);
  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<StockMovementType | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<StockMovement | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo<MovementQuery>(
    () => ({
      q: debounced || undefined,
      branchId: branchFilter || undefined,
      type: typeFilter,
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [debounced, branchFilter, typeFilter, from, to, page],
  );

  const movements = useMovements(service, businessId, query);
  const items = movements.data?.items ?? [];
  const total = movements.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.movements.title')}</h1>
          <p className="page-header__sub">{t('inventory.movements.subtitle')}</p>
        </div>
      </header>

      <Card>
        <div className="inv-filters">
          <TextField
            label={t('inventory.movements.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('inventory.movements.searchPlaceholder')}
          />
          <label className="field">
            <span className="field__label">{t('inventory.stock.branch')}</span>
            <select
              className="field__input"
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('inventory.stock.allBranches')}</option>
              {profile.data?.branches.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.branchName}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('inventory.movements.type')}</span>
            <select
              className="field__input"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as StockMovementType | 'all');
                setPage(1);
              }}
            >
              {TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {ty === 'all'
                    ? t('inventory.stock.allStatuses')
                    : t(`inventory.movement.type.${ty}` as TranslationKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('inventory.movements.from')}</span>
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
            <span className="field__label">{t('inventory.movements.to')}</span>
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

        {movements.status === 'loading' || movements.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : movements.status === 'error' ? (
          <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t('inventory.movements.empty')}
            description={t('inventory.movements.emptyHint')}
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{t('inventory.movement.col.date')}</TH>
                  <TH>{t('inventory.movement.col.product')}</TH>
                  <TH>{t('inventory.movement.col.branch')}</TH>
                  <TH>{t('inventory.movement.col.type')}</TH>
                  <TH>{t('inventory.movement.col.delta')}</TH>
                  <TH>{t('inventory.movement.col.before')}</TH>
                  <TH>{t('inventory.movement.col.after')}</TH>
                  <TH>{t('inventory.movement.col.performedBy')}</TH>
                </TR>
              </THead>
              <TBody>
                {items.map((m) => (
                  <TR key={m.id} className="inv-row-click" onClick={() => setDetail(m)}>
                    <TD>{new Date(m.createdAt).toLocaleString()}</TD>
                    <TD>
                      {m.productName}
                      {m.variantName ? <span className="muted"> — {m.variantName}</span> : null}
                    </TD>
                    <TD>{branchName(m.branchId)}</TD>
                    <TD>
                      <Badge tone={typeTone(m.type)}>
                        {t(`inventory.movement.type.${m.type}` as TranslationKey)}
                      </Badge>
                    </TD>
                    <TD>
                      <Badge tone={m.qtyDelta >= 0 ? 'success' : 'danger'}>
                        {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                      </Badge>
                    </TD>
                    <TD>{m.onHandBefore}</TD>
                    <TD>{m.onHandAfter}</TD>
                    <TD>{m.performedBy}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
          </>
        )}
      </Card>

      {detail ? (
        <MovementDetail
          movement={detail}
          branchName={branchName(detail.branchId)}
          onClose={() => setDetail(null)}
        />
      ) : null}
    </div>
  );
}

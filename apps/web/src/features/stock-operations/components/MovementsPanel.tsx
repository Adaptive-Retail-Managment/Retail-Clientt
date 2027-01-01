/**
 * Stock Movements panel — read-only Action Viewer over the unified stock
 * ledger. Covers receiving, transfers, adjustments, stocktake corrections,
 * POS sales and every other movement type. No second ledger is created;
 * this is a filtered view of InventoryService.listMovements.
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Dialog,
  EmptyState,
  Pagination,
  SearchableSelect,
  SelectField,
  Skeleton,
  Table,
  TBody,
  TD,
  TextField,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  useActiveProducts,
  useBusinessProfile,
  useInventoryService,
  useMovements,
} from '../../inventory/hooks/use-inventory';
import type { InventoryService } from '../../inventory/api/inventory.service';
import type {
  MovementQuery,
  StockMovement,
  StockMovementType,
} from '../../inventory/api/inventory.types';
import '../../inventory/inventory.css';
import '../stock-operations.css';

const PAGE_SIZE = 10;
const TYPES: (StockMovementType | 'all')[] = [
  'all',
  'initial',
  'receiving',
  'sale',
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
  if (type === 'sale') return 'neutral';
  return 'success';
}

function MovementDetailDialog({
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

export function MovementsPanel({
  open,
  onClose,
  service: serviceProp,
}: {
  open: boolean;
  onClose: () => void;
  service?: InventoryService;
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const businessId = workspace.activeBusinessId;

  const profile = useBusinessProfile(businessId);
  const products = useActiveProducts(businessId);
  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [productId, setProductId] = useState('');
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
      productId: productId || undefined,
      branchId: branchFilter || undefined,
      type: typeFilter,
      from: from || undefined,
      to: to || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [debounced, productId, branchFilter, typeFilter, from, to, page],
  );

  const movements = useMovements(service, businessId, query);
  const items = movements.data?.items ?? [];
  const total = movements.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const productOptions = useMemo(
    () =>
      (products.data ?? []).map((p) => ({
        value: p.id,
        label: `${p.name} (${p.sku})`,
      })),
    [products.data],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('stockOperations.movements.title')}
      description={t('stockOperations.movements.subtitle')}
      size="workspace"
    >
      <div className="inv-filters" data-tour="mov-filters">
        <TextField
          label={t('inventory.movements.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('inventory.movements.searchPlaceholder')}
        />
        <label className="field">
          <span className="field__label">{t('inventory.movement.col.product')}</span>
          <SearchableSelect
            aria-label={t('inventory.movement.col.product')}
            placeholder={t('inventory.transfer.pickProduct')}
            value={productId}
            options={productOptions}
            onChange={(v) => {
              setProductId(v);
              setPage(1);
            }}
          />
        </label>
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
        <SelectField
          label={t('inventory.movements.type')}
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as StockMovementType | 'all');
            setPage(1);
          }}
          options={TYPES.map((ty) => ({
            value: ty,
            label:
              ty === 'all'
                ? t('inventory.stock.allStatuses')
                : t(`inventory.movement.type.${ty}` as TranslationKey),
          }))}
        />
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
        <Skeleton height="18rem" />
      ) : movements.status === 'error' ? (
        <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t('inventory.movements.empty')}
          description={t('inventory.movements.emptyHint')}
        />
      ) : (
        <>
          <div className="so-scroll-table" data-tour="mov-list">
            <Table>
              <THead>
                <TR>
                  <TH>{t('inventory.movement.col.date')}</TH>
                  <TH>{t('inventory.movement.col.reference')}</TH>
                  <TH>{t('inventory.movement.col.product')}</TH>
                  <TH>{t('inventory.movement.col.branch')}</TH>
                  <TH>{t('inventory.movement.col.type')}</TH>
                  <TH>{t('inventory.movement.col.delta')}</TH>
                  <TH>{t('inventory.movement.col.performedBy')}</TH>
                </TR>
              </THead>
              <TBody>
                {items.map((m) => (
                  <TR key={m.id} className="inv-row-click" onClick={() => setDetail(m)}>
                    <TD>{new Date(m.createdAt).toLocaleString()}</TD>
                    <TD>{m.referenceId ?? '—'}</TD>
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
                    <TD>{m.performedBy}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}

      {detail ? (
        <MovementDetailDialog
          movement={detail}
          branchName={branchName(detail.branchId)}
          onClose={() => setDetail(null)}
        />
      ) : null}
    </Dialog>
  );
}

/**
 * Stock Adjustments panel — Action Viewer (auditable adjustment history from
 * the stock ledger) and Action Form (correct a recorded quantity).
 *
 * Every adjustment posts an ADJUSTMENT movement via adjustStock; negative
 * results are rejected before submit and again by the service.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Form,
  FormGrid,
  FormSection,
  Pagination,
  SearchableSelect,
  SelectField,
  Skeleton,
  Table,
  TBody,
  TD,
  TextAreaField,
  TextField,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import {
  useBalances,
  useBusinessProfile,
  useInventoryService,
  useMovements,
} from '../../inventory/hooks/use-inventory';
import type { InventoryService } from '../../inventory/api/inventory.service';
import { availableOf } from '../../inventory/api/inventory.types';
import type {
  AdjustmentReason,
  MovementQuery,
  StockBalance,
  StockMovement,
} from '../../inventory/api/inventory.types';
import '../../inventory/inventory.css';
import '../stock-operations.css';

function errMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

const ADJUSTMENT_REASONS: AdjustmentReason[] = [
  'damaged',
  'expired',
  'lost',
  'found',
  'internal_use',
  'correction',
  'other',
];

const PAGE_SIZE = 10;

function AdjustmentForm({
  businessId,
  branches,
  defaultBranchId,
  service,
  onCancel,
  onCreated,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultBranchId: string | null;
  service: InventoryService;
  onCancel: () => void;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const [branchId, setBranchId] = useState(defaultBranchId ?? branches[0]?.branchId ?? '');
  const [selection, setSelection] = useState('');
  const [mode, setMode] = useState<'delta' | 'corrected'>('delta');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<AdjustmentReason>('correction');
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const balances = useBalances(service, businessId, {
    branchId: branchId || undefined,
    pageSize: 100,
  });

  const balance: StockBalance | undefined = useMemo(() => {
    if (!selection) return undefined;
    const [productId, variantId] = selection.split('|');
    return balances.data?.items.find(
      (b) => b.productId === productId && (b.variantId ?? '-') === (variantId ?? '-'),
    );
  }, [selection, balances.data]);

  const options = useMemo(
    () =>
      (balances.data?.items ?? []).map((b) => ({
        value: `${b.productId}|${b.variantId ?? '-'}`,
        label: `${b.productName}${b.variantName ? ` — ${b.variantName}` : ''} (${b.productSku}) · ${b.onHand}`,
      })),
    [balances.data],
  );

  const entered = Number(qty);
  const qtyValid = Number.isInteger(entered);
  const qtyDelta = !balance
    ? NaN
    : mode === 'delta'
      ? entered
      : entered - balance.onHand;
  const resulting = balance ? balance.onHand + (Number.isFinite(qtyDelta) ? qtyDelta : 0) : NaN;
  const invalid =
    !balance ||
    qty.trim() === '' ||
    !qtyValid ||
    qtyDelta === 0 ||
    !Number.isFinite(resulting) ||
    resulting < 0;

  const branchName = branches.find((b) => b.branchId === branchId)?.branchName ?? '';

  const submit = async () => {
    if (invalid || !balance) {
      setError(t('inventory.adjust.error'));
      return;
    }
    setConfirming(true);
  };

  const confirm = async () => {
    if (!balance) return;
    setBusy(true);
    setError(null);
    try {
      await service.adjustStock(businessId, {
        branchId: balance.branchId,
        productId: balance.productId,
        variantId: balance.variantId,
        qtyDelta,
        reason,
        notes: notes.trim() || undefined,
      });
      push(t('inventory.adjust.toast'), 'success');
      onCreated();
    } catch (e) {
      setError(errMessage(e, t('inventory.adjust.error')));
      setConfirming(false);
      setBusy(false);
    }
  };

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      noValidate
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <FormSection>
        <FormGrid columns={2}>
          <SelectField
            label={t('inventory.stocktake.branch')}
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setSelection('');
              setQty('');
            }}
            required
            options={branches.map((b) => ({ value: b.branchId, label: b.branchName }))}
          />
          <SelectField
            label={t('inventory.adjust.reason')}
            value={reason}
            onChange={(e) => setReason(e.target.value as AdjustmentReason)}
            required
            options={ADJUSTMENT_REASONS.map((r) => ({
              value: r,
              label: t(`inventory.adjust.reason.${r}` as TranslationKey),
            }))}
          />
        </FormGrid>
        <SearchableSelect
          aria-label={t('inventory.stock.col.product')}
          placeholder={t('inventory.transfer.pickProduct')}
          value={selection}
          options={options}
          onChange={(v) => {
            setSelection(v);
            setQty('');
          }}
        />
        {balances.status === 'loading' || balances.status === 'idle' ? (
          <Skeleton height="4rem" />
        ) : null}
        {balance ? (
          <p className="muted">
            {t('inventory.adjust.current')}: <strong>{balance.onHand}</strong>{' '}
            {t('inventory.adjust.available')}: <strong>{availableOf(balance)}</strong> ·{' '}
            {branchName}
          </p>
        ) : null}
      </FormSection>

      <FormSection>
        <FormGrid columns={2}>
          <SelectField
            label={t('stockOperations.adjustments.mode.delta')}
            value={mode}
            onChange={(e) => setMode(e.target.value as 'delta' | 'corrected')}
            options={[
              { value: 'delta', label: t('stockOperations.adjustments.mode.delta') },
              { value: 'corrected', label: t('stockOperations.adjustments.mode.corrected') },
            ]}
          />
          <TextField
            label={
              mode === 'delta'
                ? t('inventory.adjust.qtyDelta')
                : t('stockOperations.adjustments.mode.corrected')
            }
            type="number"
            step={1}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder={t('inventory.adjust.qtyPlaceholder')}
            required
            hint={
              balance && Number.isFinite(resulting)
                ? t('stockOperations.adjustments.effect', {
                    before: balance.onHand,
                    after: resulting,
                    delta: Number.isFinite(qtyDelta)
                      ? `${qtyDelta >= 0 ? '+' : ''}${qtyDelta}`
                      : '—',
                  })
                : undefined
            }
            error={invalid && qty !== '' ? t('inventory.adjust.negative') : undefined}
          />
        </FormGrid>
        <TextAreaField
          label={t('inventory.adjust.notes')}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />
      </FormSection>

      <div className="so-dialog-actions">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {t('inventory.common.cancel')}
        </Button>
        <Button onClick={() => void submit()} disabled={busy || invalid}>
          {t('inventory.adjust.confirm')}
        </Button>
      </div>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('inventory.adjust.title')}
        size="sm"
      >
        {balance ? (
          <p>
            {balance.productName}
            {balance.variantName ? ` — ${balance.variantName}` : ''} · {branchName}
            <br />
            {t('stockOperations.adjustments.effect', {
              before: balance.onHand,
              after: resulting,
              delta: `${qtyDelta >= 0 ? '+' : ''}${qtyDelta}`,
            })}
            <br />
            <span className="muted">
              {t(`inventory.adjust.reason.${reason}` as TranslationKey)}
            </span>
          </p>
        ) : null}
        <div className="so-dialog-actions">
          <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
            {t('stockOperations.back')}
          </Button>
          <Button onClick={() => void confirm()} loading={busy}>
            {t('inventory.adjust.confirm')}
          </Button>
        </div>
      </Dialog>
    </Form>
  );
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
    [t('inventory.movement.col.type'), t(`inventory.movement.type.${movement.type}` as TranslationKey)],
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

type PanelView = 'list' | 'form';

export function AdjustmentsPanel({
  open,
  onClose,
  service: serviceProp,
  initialView = 'list',
}: {
  open: boolean;
  onClose: () => void;
  service?: InventoryService;
  initialView?: 'list' | 'form';
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const { can } = useActivePermissions();
  const canOperate = can('inventory.physical') || can('inventory.manage');
  const businessId = workspace.activeBusinessId;

  const [view, setView] = useState<PanelView>(initialView);
  const [branchFilter, setBranchFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<StockMovement | null>(null);

  const profile = useBusinessProfile(businessId);
  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const query = useMemo<MovementQuery>(
    () => ({
      type: 'adjustment',
      branchId: branchFilter || undefined,
      q: search || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [branchFilter, search, page],
  );
  const movements = useMovements(service, businessId, query);
  const items = movements.data?.items ?? [];
  const total = movements.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const close = () => {
    setView(initialView);
    setDetail(null);
    onClose();
  };

  const title =
    view === 'form'
      ? t('stockOperations.adjustments.newTitle')
      : t('stockOperations.adjustments.historyTitle');

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={view === 'list' ? t('productsInventory.adjustments.subtitle') : undefined}
      size="lg"
    >
      {view === 'list' ? (
        <>
          {canOperate && businessId ? (
            <div className="so-panel-toolbar">
              <div className="inv-filters" style={{ marginBottom: 0 }}>
                <TextField
                  label={t('inventory.movements.search')}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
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
              </div>
              <Button onClick={() => setView('form')}>
                {t('stockOperations.adjustments.new')}
              </Button>
            </div>
          ) : null}
          {movements.status === 'loading' || movements.status === 'idle' ? (
            <Skeleton height="16rem" />
          ) : movements.status === 'error' ? (
            <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
          ) : items.length === 0 ? (
            <EmptyState
              title={t('inventory.movements.empty')}
              description={t('inventory.movements.emptyHint')}
            />
          ) : (
            <>
              <div className="so-scroll-table">
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('inventory.movement.col.date')}</TH>
                      <TH>{t('inventory.movement.col.reference')}</TH>
                      <TH>{t('inventory.movement.col.product')}</TH>
                      <TH>{t('inventory.movement.col.branch')}</TH>
                      <TH>{t('inventory.movement.col.delta')}</TH>
                      <TH>{t('inventory.movement.col.reason')}</TH>
                      <TH>{t('inventory.movement.col.performedBy')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {items.map((m) => (
                      <TR
                        key={m.id}
                        className="inv-row-click"
                        onClick={() => setDetail(m)}
                      >
                        <TD>{new Date(m.createdAt).toLocaleString()}</TD>
                        <TD>{m.referenceId ?? '—'}</TD>
                        <TD>
                          {m.productName}
                          {m.variantName ? (
                            <span className="muted"> — {m.variantName}</span>
                          ) : null}
                        </TD>
                        <TD>{branchName(m.branchId)}</TD>
                        <TD>
                          <Badge tone={m.qtyDelta >= 0 ? 'success' : 'danger'}>
                            {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                          </Badge>
                        </TD>
                        <TD>{m.reason ?? '—'}</TD>
                        <TD>{m.performedBy}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
              <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
            </>
          )}
        </>
      ) : null}

      {view === 'form' && businessId && profile.data ? (
        <AdjustmentForm
          businessId={businessId}
          branches={profile.data.branches}
          defaultBranchId={workspace.activeBranchId}
          service={service}
          onCancel={() => setView('list')}
          onCreated={() => {
            setView('list');
            movements.refresh();
          }}
        />
      ) : null}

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

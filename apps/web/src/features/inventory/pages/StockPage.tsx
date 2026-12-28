import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Form,
  Pagination,
  SelectField,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TextAreaField,
  TextField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getCatalogService } from '../../../lib/service-factories';
import type { ProductCategory } from '../../catalog/api/catalog.types';
import { useBalances, useBusinessProfile, useInventoryService } from '../hooks/use-inventory';
import { availableOf, stockStatusOf } from '../api/inventory.types';
import type {
  AdjustmentReason,
  BalanceQuery,
  StockBalance,
  StockStatus,
} from '../api/inventory.types';
import { DemoInventoryError } from '../api/demo-inventory.service';
import { ContextualHelp } from '../../help/components/ContextualHelp';

const PAGE_SIZE = 10;
const ADJUSTMENT_REASONS: AdjustmentReason[] = [
  'damaged',
  'lost',
  'found',
  'correction',
  'expired',
  'other',
];
const STATUSES: (StockStatus | 'all')[] = [
  'all',
  'in_stock',
  'low_stock',
  'out_of_stock',
  'quarantined',
];
const SORTS = ['name', '-name', 'sku', 'qty', '-qty', 'updated', '-updated'] as const;

function StatusBadge({ balance }: { balance: StockBalance }) {
  const { t } = useTranslation();
  const status = stockStatusOf(balance);
  const tone =
    status === 'in_stock'
      ? 'success'
      : status === 'low_stock'
        ? 'warning'
        : status === 'quarantined'
          ? 'warning'
          : 'danger';
  return <Badge tone={tone}>{t(`inventory.stock.status.${status}` as TranslationKey)}</Badge>;
}

/** Adjustment dialog — pick delta + reason, review resulting balance, confirm. */
function AdjustDialog({
  balance,
  branchName,
  onClose,
  onConfirm,
}: {
  balance: StockBalance;
  branchName: string;
  onClose: () => void;
  onConfirm: (input: {
    qtyDelta: number;
    reason: AdjustmentReason;
    notes?: string;
  }) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<AdjustmentReason>('correction');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const delta = Number(qty);
  const validDelta = Number.isInteger(delta) && delta !== 0;
  const resulting = balance.onHand + (validDelta ? delta : 0);
  const wouldGoNegative = validDelta && resulting < 0;

  const submit = async () => {
    if (!validDelta || wouldGoNegative) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm({ qtyDelta: delta, reason, notes: notes.trim() || undefined });
      onClose();
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.adjust.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      title={t('inventory.adjust.title')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={busy || !validDelta || wouldGoNegative}
            loading={busy}
          >
            {t('inventory.adjust.confirm')}
          </Button>
        </>
      }
    >
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        noValidate
      >
        <div>
          <p style={{ margin: 0 }}>
            <strong>{balance.productName}</strong>
            {balance.variantName ? ` — ${balance.variantName}` : ''} · {branchName}
          </p>
          <p className="muted" style={{ margin: '0.25rem 0 0' }}>
            {t('inventory.adjust.current')}: <strong>{balance.onHand}</strong>{' '}
            {t('inventory.adjust.available')}: <strong>{availableOf(balance)}</strong>
          </p>
        </div>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <TextField
          label={t('inventory.adjust.qtyDelta')}
          type="number"
          step={1}
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder={t('inventory.adjust.qtyPlaceholder')}
          required
          hint={`${t('inventory.adjust.resulting')}: ${resulting}`}
          error={wouldGoNegative ? t('inventory.adjust.negative') : undefined}
          endAdornment={<ContextualHelp termId="stockAdjustment" />}
        />
        <SelectField
          label={t('inventory.adjust.reason')}
          value={reason}
          onChange={(e) => setReason(e.target.value as AdjustmentReason)}
          options={ADJUSTMENT_REASONS.map((r) => ({
            value: r,
            label: t(`inventory.adjust.reason.${r}` as TranslationKey),
          }))}
        />
        <TextAreaField
          label={t('inventory.adjust.notes')}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />
      </Form>
    </Dialog>
  );
}

/**
 * Stock overview — branch-aware balance list with search/filter/sort/
 * pagination and the adjustment workflow. Read-only for roles without
 * inventory.physical / inventory.manage.
 */
export function StockPage({
  service: serviceProp,
}: {
  service?: ReturnType<typeof useInventoryService>['service'];
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const { push } = useToast();
  const businessId = workspace.activeBusinessId;

  const profile = useBusinessProfile(businessId);
  const compactStock =
    profile.data?.industry === 'fashion' ||
    profile.data?.industry === 'cosmetics' ||
    profile.data?.industry === 'pharmacy' ||
    profile.data?.industry === 'grocery';
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  useEffect(() => {
    if (!businessId) return;
    void getCatalogService()
      .listCategories(businessId)
      .then(setCategories)
      .catch(() => {});
  }, [businessId]);

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<StockStatus | 'all'>('all');
  const [sort, setSort] = useState<string>('name');
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState<StockBalance | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo<BalanceQuery>(
    () => ({
      q: debounced || undefined,
      branchId: branchFilter || undefined,
      categoryId: categoryId || undefined,
      status,
      sort: sort as BalanceQuery['sort'],
      page,
      pageSize: PAGE_SIZE,
    }),
    [debounced, branchFilter, categoryId, status, sort, page],
  );

  const balances = useBalances(service, businessId, query);
  const items = balances.data?.items ?? [];
  const total = balances.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const confirmAdjust = async (input: {
    qtyDelta: number;
    reason: AdjustmentReason;
    notes?: string;
  }) => {
    if (!adjusting || !businessId) return;
    await service.adjustStock(businessId, {
      branchId: adjusting.branchId,
      productId: adjusting.productId,
      variantId: adjusting.variantId,
      ...input,
    });
    push(t('inventory.adjust.toast'), 'success');
    balances.refresh();
  };

  return (
    <div className="page-stack">
      <header className="page-header" data-tour="stock-header">
        <div>
          <h1>{t('inventory.stock.title')}</h1>
          <p className="page-header__sub">{t('inventory.stock.subtitle')}</p>
        </div>
      </header>

      <Card>
        <div className="inv-filters">
          <TextField
            label={t('inventory.stock.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('inventory.stock.searchPlaceholder')}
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
            <span className="field__label">{t('inventory.stock.category')}</span>
            <select
              className="field__input"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('inventory.stock.allCategories')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('inventory.stock.statusFilter')}</span>
            <select
              className="field__input"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as StockStatus | 'all');
                setPage(1);
              }}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s === 'all'
                    ? t('inventory.stock.allStatuses')
                    : t(`inventory.stock.status.${s}` as TranslationKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('inventory.stock.sort')}</span>
            <select className="field__input" value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`inventory.stock.sort.${s.replace(/^-/, 'desc_')}` as TranslationKey)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {balances.status === 'loading' || balances.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : balances.status === 'error' ? (
          <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t('inventory.stock.empty')}
            description={t('inventory.stock.emptyHint')}
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>{t('inventory.stock.col.product')}</TH>
                  <TH>{t('inventory.stock.col.category')}</TH>
                  <TH>{t('inventory.stock.col.branch')}</TH>
                  {!compactStock ? <TH>{t('inventory.stock.col.onHand')}</TH> : null}
                  <TH>{t('inventory.stock.col.available')}</TH>
                  {!compactStock ? <TH>{t('inventory.stock.col.reorder')}</TH> : null}
                  <TH>{t('inventory.stock.col.status')}</TH>
                  <TH>{t('inventory.stock.col.updated')}</TH>
                  {ctx.canPhysical ? <TH /> : null}
                </TR>
              </THead>
              <TBody>
                {items.map((b) => (
                  <TR key={b.id}>
                    <TD>
                      <Link to={`/app/products/${b.productId}`} className="inv-product-link">
                        {b.productName}
                      </Link>
                      <div className="muted">
                        {b.variantName ? `${b.variantName} · ` : ''}
                        {b.productSku}
                        {b.variantSku ? ` / ${b.variantSku}` : ''}
                      </div>
                    </TD>
                    <TD>{categories.find((c) => c.id === b.categoryId)?.name ?? '—'}</TD>
                    <TD>{branchName(b.branchId)}</TD>
                    {!compactStock ? <TD>{b.onHand}</TD> : null}
                    <TD>
                      {availableOf(b)}
                      {compactStock ? (
                        <div className="muted">
                          {t('inventory.stock.col.onHand')}: {b.onHand}
                        </div>
                      ) : null}
                    </TD>
                    {!compactStock ? <TD>{b.reorderLevel ?? '—'}</TD> : null}
                    <TD>
                      <StatusBadge balance={b} />
                      {compactStock && b.reorderLevel != null ? (
                        <div className="muted">
                          {t('inventory.stock.col.reorder')}: {b.reorderLevel}
                        </div>
                      ) : null}
                      {b.quarantined > 0 ? (
                        <div className="muted">
                          {t('inventory.stock.quarantinedQty', { qty: b.quarantined })}
                        </div>
                      ) : null}
                    </TD>
                    <TD>{new Date(b.updatedAt).toLocaleDateString()}</TD>
                    {ctx.canPhysical ? (
                      <TD>
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          onClick={() => setAdjusting(b)}
                        >
                          {t('inventory.stock.adjust')}
                        </Button>
                      </TD>
                    ) : null}
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
          </>
        )}
      </Card>

      {adjusting ? (
        <AdjustDialog
          balance={adjusting}
          branchName={branchName(adjusting.branchId)}
          onClose={() => setAdjusting(null)}
          onConfirm={confirmAdjust}
        />
      ) : null}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  FormGrid,
  FormSection,
  SelectField,
  SearchableSelect,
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
import {
  useActiveProducts,
  useBusinessProfile,
  useInventoryService,
  useReceivingRecords,
} from '../hooks/use-inventory';
import type { ReceivingRecord, ReceivingStatus } from '../api/inventory.types';
import { DemoInventoryError } from '../api/demo-inventory.service';
import type { Product } from '../../catalog/api/catalog.types';
import { getCatalogService } from '../../../lib/service-factories';

export function receivingTone(status: ReceivingStatus) {
  return status === 'completed'
    ? ('success' as const)
    : status === 'inspected'
      ? ('info' as const)
      : ('warning' as const);
}

interface DraftLine {
  productId: string; // "productId" or "productId|variantId"
  expectedQty: string;
  deliveredQty: string;
  unitCost: string;
  batchNumber: string;
  expiryDate: string;
}

const RECEIVING_REASONS = [
  { value: 'new_stock', label: 'New Stock' },
  { value: 'restocking', label: 'Restocking' },
  { value: 'returned_stock', label: 'Returned Stock' },
  { value: 'opening_stock', label: 'Opening Stock' },
  { value: 'stock_correction', label: 'Stock Correction' },
  { value: 'other', label: 'Other' },
];

const EMPTY_LINE: DraftLine = {
  productId: '',
  expectedQty: '',
  deliveredQty: '',
  unitCost: '',
  batchNumber: '',
  expiryDate: '',
};

/** Product+variant preselection carried in from e.g. product creation. */
export interface ReceivingPreset {
  productId: string;
  variantId?: string;
}

function NewReceivingDialog({
  businessId,
  branches,
  defaultBranchId,
  products,
  preset,
  searchableProducts,
  onClose,
  onCreated,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultBranchId: string | null;
  products: Product[];
  preset?: ReceivingPreset | null;
  searchableProducts?: boolean;
  onClose: () => void;
  onCreated: (record: ReceivingRecord) => void;
}) {
  const { t } = useTranslation();
  const ctx = useInventoryService();
  const { push } = useToast();
  const [branchId, setBranchId] = useState(defaultBranchId ?? branches[0]?.branchId ?? '');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [receivingReason, setReceivingReason] = useState('new_stock');
  const [supplierReference, setSupplierReference] = useState('');
  const [otherExplanation, setOtherExplanation] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (!preset) return [{ ...EMPTY_LINE }];
    // Resolve the variant: explicit preset wins, otherwise the product's
    // first (default) variant — API products always carry one.
    const p = products.find((x) => x.id === preset.productId);
    const variantId = preset.variantId ?? p?.variants[0]?.id;
    return [
      {
        ...EMPTY_LINE,
        productId: variantId ? `${preset.productId}|${variantId}` : preset.productId,
      },
    ];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const productOptions = products.flatMap((p) =>
    p.variants.length > 0
      ? p.variants.map((v) => ({
          value: `${p.id}|${v.id}`,
          label: `${p.name} — ${v.name} (${v.sku})`,
        }))
      : [{ value: p.id, label: `${p.name} (${p.sku})` }],
  );

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const submit = async () => {
    setError(null);
    const payload = lines
      .filter((l) => l.productId)
      .map((l) => {
        const [productId, variantId] = l.productId.split('|');
        const unitCost = l.unitCost.trim() === '' ? undefined : Number(l.unitCost);
        const unitCostInvalid =
          unitCost !== undefined && (!Number.isFinite(unitCost) || unitCost < 0);
        return {
          productId: productId!,
          variantId: variantId || undefined,
          expectedQty: Number(l.expectedQty),
          deliveredQty: Number(l.deliveredQty),
          unitCost: unitCostInvalid ? Number.NaN : unitCost,
          batchNumber: l.batchNumber.trim() || undefined,
          expiryDate: l.expiryDate || undefined,
        };
      });
    if (!branchId || payload.length === 0) {
      setError(t('inventory.receiving.error.lines'));
      return;
    }
    if (
      payload.some(
        (l) =>
          !Number.isInteger(l.expectedQty) ||
          !Number.isInteger(l.deliveredQty) ||
          l.expectedQty < 0 ||
          l.deliveredQty < 0 ||
          Number.isNaN(l.unitCost),
      )
    ) {
      setError(t('inventory.receiving.error.qty'));
      return;
    }
    setBusy(true);
    try {
      const record = await ctx.service.createReceiving(businessId, {
        branchId,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        reason: receivingReason,
        supplierReference: supplierReference.trim() || undefined,
        otherExplanation:
          receivingReason === 'other' ? otherExplanation.trim() || undefined : undefined,
        lines: payload,
      });
      push(
        record.status === 'completed'
          ? t('inventory.receiving.toast.received')
          : t('inventory.receiving.toast.created'),
        'success',
      );
      onCreated(record);
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t('inventory.receiving.newTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('inventory.receiving.create')}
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
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <FormSection>
          <FormGrid columns={2}>
            <SelectField
              label={t('inventory.stocktake.branch')}
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              required
              options={branches.map((b) => ({ value: b.branchId, label: b.branchName }))}
            />
            <SelectField
              label="Receiving Reason"
              value={receivingReason}
              onChange={(e) => setReceivingReason(e.target.value)}
              required
              options={RECEIVING_REASONS}
            />
          </FormGrid>
          <FormGrid columns={2}>
            <TextField
              label="Supplier Reference (Optional)"
              value={supplierReference}
              onChange={(e) => setSupplierReference(e.target.value)}
              placeholder="Supplier name or invoice reference"
            />
            <TextField
              label={t('inventory.receiving.reference')}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Auto-generated if blank"
              disabled
            />
          </FormGrid>
          {receivingReason === 'other' ? (
            <TextAreaField
              label="Explanation"
              value={otherExplanation}
              onChange={(e) => setOtherExplanation(e.target.value)}
              placeholder="Please explain the reason for this receiving"
              required
              rows={2}
            />
          ) : null}
        </FormSection>

        <FormSection>
          <div className="inv-lines-editor">
            {lines.map((line, i) => (
              <div key={i} className="inv-line-group">
                <div className="inv-line-row inv-line-row--wide">
                  {searchableProducts ? (
                    <SearchableSelect
                      aria-label={t('inventory.transfer.pickProduct')}
                      placeholder={t('inventory.transfer.pickProduct')}
                      value={line.productId}
                      options={productOptions}
                      onChange={(productId) => setLine(i, { productId })}
                    />
                  ) : (
                    <select
                      className="field__input field__select"
                      value={line.productId}
                      onChange={(e) => setLine(i, { productId: e.target.value })}
                      aria-label={t('inventory.transfer.pickProduct')}
                    >
                      <option value="">{t('inventory.transfer.pickProduct')}</option>
                      {productOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    className="field__input inv-qty-input"
                    type="number"
                    min={0}
                    step={1}
                    value={line.expectedQty}
                    onChange={(e) => setLine(i, { expectedQty: e.target.value })}
                    placeholder={t('inventory.receiving.expected')}
                    aria-label={t('inventory.receiving.expected')}
                  />
                  <input
                    className="field__input inv-qty-input"
                    type="number"
                    min={0}
                    step={1}
                    value={line.deliveredQty}
                    onChange={(e) => setLine(i, { deliveredQty: e.target.value })}
                    placeholder={t('inventory.receiving.delivered')}
                    aria-label={t('inventory.receiving.delivered')}
                  />
                  <Button
                    variant="ghost"
                    className="btn--sm"
                    onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}
                    disabled={lines.length === 1}
                    aria-label="Remove line"
                  >
                    ×
                  </Button>
                </div>
                {line.productId ? (
                  <div className="inv-line-row inv-line-row--wide">
                    <input
                      className="field__input inv-qty-input"
                      type="number"
                      min={0}
                      step="0.01"
                      value={line.unitCost}
                      onChange={(e) => setLine(i, { unitCost: e.target.value })}
                      placeholder={t('inventory.receiving.unitCost')}
                      aria-label={`${t('inventory.receiving.unitCost')} — ${i + 1}`}
                    />
                    <input
                      className="field__input"
                      type="text"
                      value={line.batchNumber}
                      onChange={(e) => setLine(i, { batchNumber: e.target.value })}
                      placeholder={t('inventory.receiving.batchNumber')}
                      aria-label={`${t('inventory.receiving.batchNumber')} — ${i + 1}`}
                    />
                    <input
                      className="field__input"
                      type="date"
                      value={line.expiryDate}
                      onChange={(e) => setLine(i, { expiryDate: e.target.value })}
                      aria-label={`${t('inventory.receiving.expiryDate')} — ${i + 1}`}
                    />
                  </div>
                ) : null}
              </div>
            ))}
            <Button
              variant="secondary"
              className="btn--sm"
              onClick={() => setLines((ls) => [...ls, { ...EMPTY_LINE }])}
            >
              {t('inventory.transfer.addLine')}
            </Button>
          </div>
        </FormSection>

        <FormSection>
          <TextAreaField
            label={t('inventory.transfer.notes')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </FormSection>
      </Form>
    </Dialog>
  );
}

/** Inspection dialog — accepted + rejected must equal delivered per line. */
function InspectDialog({
  record,
  onClose,
  onDone,
}: {
  record: ReceivingRecord;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const ctx = useInventoryService();
  const { workspace } = useWorkspace();
  const { push } = useToast();
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const [rejected, setRejected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const lines = record.lines.map((l) => {
      const key = `${l.productId}|${l.variantId ?? '-'}`;
      return {
        productId: l.productId,
        variantId: l.variantId,
        acceptedQty: Number(accepted[key] ?? l.deliveredQty),
        rejectedQty: Number(rejected[key] ?? 0),
      };
    });
    setBusy(true);
    try {
      await ctx.service.inspectReceiving(workspace.activeBusinessId!, record.id, { lines });
      push(t('inventory.receiving.toast.inspected'), 'success');
      onDone();
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={t('inventory.receiving.inspectTitle')}>
      <div className="inv-form">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <p className="muted">{t('inventory.receiving.inspectHint')}</p>
        <Table>
          <THead>
            <TR>
              <TH>{t('inventory.receiving.col.product')}</TH>
              <TH>{t('inventory.receiving.col.delivered')}</TH>
              <TH>{t('inventory.receiving.col.accepted')}</TH>
              <TH>{t('inventory.receiving.col.rejected')}</TH>
            </TR>
          </THead>
          <TBody>
            {record.lines.map((l) => {
              const key = `${l.productId}|${l.variantId ?? '-'}`;
              return (
                <TR key={key}>
                  <TD>
                    {l.productName}
                    {l.variantName ? <span className="muted"> — {l.variantName}</span> : null}
                  </TD>
                  <TD>{l.deliveredQty}</TD>
                  <TD>
                    <input
                      className="field__input inv-qty-input"
                      type="number"
                      min={0}
                      step={1}
                      value={accepted[key] ?? String(l.deliveredQty)}
                      onChange={(e) => setAccepted((a) => ({ ...a, [key]: e.target.value }))}
                      aria-label={t('inventory.receiving.col.accepted')}
                    />
                  </TD>
                  <TD>
                    <input
                      className="field__input inv-qty-input"
                      type="number"
                      min={0}
                      step={1}
                      value={rejected[key] ?? '0'}
                      onChange={(e) => setRejected((r) => ({ ...r, [key]: e.target.value }))}
                      aria-label={t('inventory.receiving.col.rejected')}
                    />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        <div className="dialog__actions">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('inventory.receiving.completeInspection')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Receiving & inspection — pending deliveries await manager inspection. */
export function ReceivingPage({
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
  const records = useReceivingRecords(service, businessId);
  const products = useActiveProducts(businessId);
  const [searchParams, setSearchParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [inspecting, setInspecting] = useState<ReceivingRecord | null>(null);
  /** Product+variant preselect carried in via ?productId=&variantId= (e.g.
   *  the "Receive stock" action after creating a product). */
  const [dialogPreset, setDialogPreset] = useState<ReceivingPreset | null>(null);
  /** Products fetched on demand when the preset product is outside the
   *  first page of the active-products picker. */
  const [extraProducts, setExtraProducts] = useState<Product[]>([]);

  const preset = useMemo<ReceivingPreset | null>(() => {
    const productId = searchParams.get('productId');
    if (!productId) return null;
    return { productId, variantId: searchParams.get('variantId') ?? undefined };
  }, [searchParams]);

  // Deep link: /app/inventory/receiving?productId=…&variantId=… opens the
  // receiving dialog with that product/variant preselected, then the params
  // are consumed so a refresh doesn't reopen it.
  useEffect(() => {
    if (!preset || !businessId) return;
    let cancelled = false;
    void (async () => {
      const known =
        (products.data ?? []).some((p) => p.id === preset.productId) ||
        extraProducts.some((p) => p.id === preset.productId);
      if (!known) {
        try {
          const p = await getCatalogService().getProduct(businessId, preset.productId);
          if (p && !cancelled) {
            setExtraProducts((prev) => (prev.some((x) => x.id === p.id) ? prev : [...prev, p]));
          }
        } catch {
          // Product may be gone — open the dialog anyway; submit validates.
        }
      }
      if (cancelled) return;
      setDialogPreset(preset);
      setCreating(true);
      const next = new URLSearchParams(searchParams);
      next.delete('productId');
      next.delete('variantId');
      setSearchParams(next, { replace: true });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, businessId]);

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const items = records.data ?? [];
  const pending = items.filter((r) => r.status === 'pending');
  const done = items.filter((r) => r.status !== 'pending');

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.receiving.title')}</h1>
          <p className="page-header__sub">{t('inventory.receiving.subtitle')}</p>
        </div>
        {ctx.canPhysical && businessId ? (
          <Button
            onClick={() => {
              setDialogPreset(null);
              setCreating(true);
            }}
          >
            {t('inventory.receiving.new')}
          </Button>
        ) : null}
      </header>

      <Card>
        <h2 className="inv-card-title">{t('inventory.receiving.pendingTitle')}</h2>
        {records.status === 'loading' || records.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : records.status === 'error' ? (
          <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
        ) : pending.length === 0 ? (
          <p className="muted">{t('inventory.receiving.noPending')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('inventory.receiving.col.reference')}</TH>
                <TH>{t('inventory.receiving.col.branch')}</TH>
                <TH>{t('inventory.receiving.col.lines')}</TH>
                <TH>{t('inventory.receiving.col.status')}</TH>
                <TH>{t('inventory.receiving.col.created')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {pending.map((r) => (
                <TR key={r.id}>
                  <TD>
                    {r.reference ?? r.id}
                    {r.notes ? <div className="muted">{r.notes}</div> : null}
                  </TD>
                  <TD>{branchName(r.branchId)}</TD>
                  <TD>{r.lines.length}</TD>
                  <TD>
                    <Badge tone="warning">{t('inventory.receiving.status.pending')}</Badge>
                  </TD>
                  <TD>{new Date(r.createdAt).toLocaleDateString()}</TD>
                  <TD>
                    {ctx.canPhysical ? (
                      <Button
                        variant="secondary"
                        className="btn--sm"
                        onClick={() => setInspecting(r)}
                      >
                        {t('inventory.receiving.inspect')}
                      </Button>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Card>
        <h2 className="inv-card-title">{t('inventory.receiving.historyTitle')}</h2>
        {done.length === 0 ? (
          <p className="muted">{t('inventory.receiving.noHistory')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('inventory.receiving.col.reference')}</TH>
                <TH>{t('inventory.receiving.col.branch')}</TH>
                <TH>{t('inventory.receiving.col.lines')}</TH>
                <TH>{t('inventory.receiving.col.accepted')}</TH>
                <TH>{t('inventory.receiving.col.rejected')}</TH>
                <TH>{t('inventory.receiving.col.status')}</TH>
                <TH>{t('inventory.receiving.col.inspected')}</TH>
              </TR>
            </THead>
            <TBody>
              {done.map((r) => (
                <TR key={r.id}>
                  <TD>{r.reference ?? r.id}</TD>
                  <TD>{branchName(r.branchId)}</TD>
                  <TD>{r.lines.length}</TD>
                  <TD>{r.lines.reduce((s, l) => s + l.acceptedQty, 0)}</TD>
                  <TD>{r.lines.reduce((s, l) => s + l.rejectedQty, 0)}</TD>
                  <TD>
                    <Badge tone={receivingTone(r.status)}>
                      {t(`inventory.receiving.status.${r.status}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>{r.inspectedAt ? new Date(r.inspectedAt).toLocaleDateString() : '—'}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {creating && businessId && profile.data && products.data ? (
        <NewReceivingDialog
          businessId={businessId}
          branches={profile.data.branches}
          defaultBranchId={workspace.activeBranchId}
          products={[...products.data, ...extraProducts]}
          preset={dialogPreset}
          searchableProducts={
            profile.data.industry === 'fashion' ||
            profile.data.industry === 'cosmetics' ||
            profile.data.industry === 'pharmacy' ||
            profile.data.industry === 'grocery'
          }
          onClose={() => {
            setCreating(false);
            setDialogPreset(null);
          }}
          onCreated={() => {
            setCreating(false);
            setDialogPreset(null);
            records.refresh();
          }}
        />
      ) : null}

      {inspecting ? (
        <InspectDialog
          record={inspecting}
          onClose={() => setInspecting(null)}
          onDone={() => {
            setInspecting(null);
            records.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

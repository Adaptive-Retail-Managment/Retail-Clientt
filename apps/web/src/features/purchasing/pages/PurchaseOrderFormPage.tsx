import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Button,
  Card,
  Form,
  FormActions,
  FormGrid,
  FormSection,
  SelectField,
  SearchableSelect,
  Skeleton,
  TextAreaField,
  TextField,
  useToast,
} from '../../../components/ui';
import { formatETB } from '../../dashboard/lib/format';
import { useBusinessProfile, useActiveProducts } from '../../inventory/hooks/use-inventory';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useOrder, usePurchasingService, useSuppliers } from '../hooks/use-purchasing';
import { DemoPurchasingError } from '../api/demo-purchasing.service';
import type { Product } from '../../catalog/api/catalog.types';
import type { PurchaseOrderLineInput } from '../api/purchasing.types';
import { ContextualHelp } from '../../help/components/ContextualHelp';

interface DraftLine {
  /** 'productId' or 'productId|variantId' */
  key: string;
  orderedQty: string;
  unitCost: string;
}

function productOptions(products: Product[]) {
  return products
    .filter((p) => p.status === 'active')
    .flatMap((p) =>
      p.variants.length > 0
        ? p.variants.map((v) => ({
            key: `${p.id}|${v.id}`,
            label: `${p.name} — ${v.name} (${v.sku})`,
            cost: v.costPrice ?? p.costPrice,
          }))
        : [{ key: p.id, label: `${p.name} (${p.sku})`, cost: p.costPrice }],
    );
}

function defaultCostFor(key: string, options: ReturnType<typeof productOptions>): number {
  return options.find((o) => o.key === key)?.cost ?? 0;
}

interface PurchaseOrderFormPageProps {
  onClose?: () => void;
}

/** Create or edit (draft-only) a purchase order. */
export function PurchaseOrderFormPage({ onClose }: PurchaseOrderFormPageProps) {
  const { t } = useTranslation();
  const { orderId } = useParams<{ orderId: string }>();
  const isEdit = Boolean(orderId);
  const navigate = useNavigate();
  const { push } = useToast();
  const { workspace } = useWorkspace();
  const ctx = usePurchasingService();
  const businessId = workspace.activeBusinessId;

  const existing = useOrder(ctx.service, businessId, isEdit ? orderId! : null);
  const suppliers = useSuppliers(ctx.service, businessId, {
    status: 'active',
    pageSize: 50,
  });
  const profile = useBusinessProfile(businessId);
  const products = useActiveProducts(businessId);

  const [supplierId, setSupplierId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [expected, setExpected] = useState('');
  const [discount, setDiscount] = useState('');
  const [tax, setTax] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ key: '', orderedQty: '', unitCost: '' }]);
  const [hydrated, setHydrated] = useState(!isEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo(() => productOptions(products.data ?? []), [products.data]);

  // Hydrate the form once when editing an existing draft.
  if (isEdit && !hydrated && existing.data) {
    const po = existing.data;
    setSupplierId(po.supplierId);
    setBranchId(po.branchId);
    setExpected(po.expectedDeliveryDate ?? '');
    setDiscount(po.discount ? String(po.discount) : '');
    setTax(po.tax ? String(po.tax) : '');
    setNotes(po.notes ?? '');
    setLines(
      po.lines.map((l) => ({
        key: l.variantId ? `${l.productId}|${l.variantId}` : l.productId,
        orderedQty: String(l.orderedQty),
        unitCost: String(l.unitCost),
      })),
    );
    setHydrated(true);
  }

  const totals = useMemo(() => {
    const subtotal = lines.reduce((s, l) => {
      const cost = Number(l.unitCost) || defaultCostFor(l.key, options);
      return s + cost * (Number(l.orderedQty) || 0);
    }, 0);
    const disc = Number(discount) || 0;
    const tx = Number(tax) || 0;
    return { subtotal, total: Math.max(0, subtotal - disc + tx) };
  }, [lines, discount, tax, options]);

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const submit = async () => {
    setError(null);
    if (!businessId) return;
    const payload: PurchaseOrderLineInput[] = lines
      .filter((l) => l.key)
      .map((l) => {
        const [productId, variantId] = l.key.split('|');
        return {
          productId: productId!,
          variantId: variantId || undefined,
          orderedQty: Number(l.orderedQty),
          unitCost: l.unitCost.trim() === '' ? undefined : Number(l.unitCost),
        };
      });
    if (!supplierId || !branchId || payload.length === 0) {
      setError(t('purchasing.form.error.lines'));
      return;
    }
    if (payload.some((l) => !Number.isInteger(l.orderedQty) || l.orderedQty <= 0)) {
      setError(t('purchasing.form.error.qty'));
      return;
    }
    if (lines.some((l) => l.key && l.unitCost.trim() !== '' && Number(l.unitCost) < 0)) {
      setError(t('purchasing.form.error.cost'));
      return;
    }
    setBusy(true);
    try {
      const input = {
        branchId,
        supplierId,
        expectedDeliveryDate: expected || undefined,
        notes: notes.trim() || undefined,
        discount: discount.trim() === '' ? undefined : Number(discount),
        tax: tax.trim() === '' ? undefined : Number(tax),
        lines: payload,
      };
      if (isEdit && orderId) {
        await ctx.service.updateOrder(businessId, orderId, input);
        push(t('purchasing.form.toast.updated'), 'success');
      } else {
        await ctx.service.createOrder(businessId, input);
        push(t('purchasing.form.toast.created'), 'success');
      }
      if (onClose) {
        onClose();
      } else {
        navigate('/app/purchasing/orders');
      }
    } catch (e) {
      setError(e instanceof DemoPurchasingError ? e.message : t('purchasing.form.error.generic'));
      setBusy(false);
    }
  };

  if (isEdit && existing.status === 'loading') return <Skeleton height="30rem" />;
  if (isEdit && (existing.status === 'error' || !existing.data)) {
    return <EmptyStateCompat />;
  }
  if (isEdit && existing.data && existing.data.status !== 'draft') {
    return <EmptyStateCompat draftOnly />;
  }

  return (
    <div className="page-stack">
      <header className="page-header" data-tour="po-form-header" style={{ display: onClose ? 'none' : undefined }}>
        <div>
          <h1>
            {isEdit ? t('purchasing.form.title.edit') : t('purchasing.form.title.new')}
            <ContextualHelp termId="purchaseOrder" />
          </h1>
        </div>
      </header>
      <Card>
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
                label={t('purchasing.form.supplier')}
                labelAdornment={<ContextualHelp termId="supplier" />}
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                placeholder={t('purchasing.form.pickSupplier')}
                required
                options={(suppliers.data?.items ?? []).map((s) => ({
                  value: s.id,
                  label: s.name,
                }))}
              />
              <SelectField
                label={t('purchasing.common.branch')}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                placeholder={t('purchasing.form.pickBranch')}
                required
                options={(profile.data?.branches ?? []).map((b) => ({
                  value: b.branchId,
                  label: b.branchName,
                }))}
              />
            </FormGrid>
          </FormSection>

          <FormSection title={t('purchasing.form.linesTitle')}>
            <div className="inv-lines-editor">
              {lines.map((line, i) => (
                <div key={i} className="inv-line-row inv-line-row--wide">
                  {profile.data?.industry === 'fashion' ||
                  profile.data?.industry === 'grocery' ||
                  profile.data?.industry === 'cosmetics' ||
                  profile.data?.industry === 'pharmacy' ? (
                    <SearchableSelect
                      aria-label={t('purchasing.form.pickProduct')}
                      value={line.key}
                      placeholder={t('purchasing.form.pickProduct')}
                      options={options
                        .filter((o) => o.key === line.key || !lines.some((l) => l.key === o.key))
                        .map((o) => ({ value: o.key, label: o.label }))}
                      onChange={(key) =>
                        setLine(i, {
                          key,
                          unitCost: key ? String(defaultCostFor(key, options)) : '',
                        })
                      }
                    />
                  ) : (
                    <select
                      className="field__input field__select"
                      value={line.key}
                      onChange={(e) =>
                        setLine(i, {
                          key: e.target.value,
                          unitCost:
                            e.target.value && !line.unitCost
                              ? String(defaultCostFor(e.target.value, options))
                              : line.unitCost,
                        })
                      }
                      aria-label={t('purchasing.form.pickProduct')}
                    >
                      <option value="">{t('purchasing.form.pickProduct')}</option>
                      {options.map((o) => (
                        <option key={o.key} value={o.key}>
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
                    value={line.orderedQty}
                    onChange={(e) => setLine(i, { orderedQty: e.target.value })}
                    placeholder={t('purchasing.form.qty')}
                    aria-label={t('purchasing.form.qty')}
                  />
                  <input
                    className="field__input inv-qty-input"
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.unitCost}
                    onChange={(e) => setLine(i, { unitCost: e.target.value })}
                    placeholder={t('purchasing.form.unitCost')}
                    aria-label={t('purchasing.form.unitCost')}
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
              ))}
              <Button
                variant="secondary"
                className="btn--sm"
                onClick={() => setLines((ls) => [...ls, { key: '', orderedQty: '', unitCost: '' }])}
              >
                {t('purchasing.form.addLine')}
              </Button>
            </div>
          </FormSection>

          <FormSection>
            <FormGrid columns={3}>
              <TextField
                label={t('purchasing.form.discount')}
                type="number"
                min={0}
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
              <TextField
                label={t('purchasing.form.tax')}
                type="number"
                min={0}
                step="0.01"
                value={tax}
                onChange={(e) => setTax(e.target.value)}
              />
              <TextField
                label={t('purchasing.form.expectedDelivery')}
                type="date"
                value={expected}
                onChange={(e) => setExpected(e.target.value)}
              />
            </FormGrid>
            <TextAreaField
              label={t('purchasing.form.notes')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </FormSection>

          <FormSection title={t('purchasing.form.reviewTotals')}>
            <dl className="inv-detail-list">
              <div className="inv-detail-row">
                <dt>{t('purchasing.order.totals.subtotal')}</dt>
                <dd>{formatETB(totals.subtotal)}</dd>
              </div>
              <div className="inv-detail-row">
                <dt>{t('purchasing.order.totals.total')}</dt>
                <dd>
                  <strong>{formatETB(totals.total)}</strong>
                </dd>
              </div>
            </dl>
          </FormSection>

          <FormActions>
            <Button variant="secondary" onClick={() => onClose ? onClose() : navigate(-1)} disabled={busy}>
              {t('purchasing.common.cancel')}
            </Button>
            <Button type="submit" disabled={busy} loading={busy}>
              {t('purchasing.form.saveDraft')}
            </Button>
          </FormActions>
        </Form>
      </Card>
    </div>
  );
}

function EmptyStateCompat({ draftOnly }: { draftOnly?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="page-stack">
      <Alert tone="warning">
        {draftOnly ? t('purchasing.error.draftOnly') : t('purchasing.order.notFound')}
      </Alert>
    </div>
  );
}

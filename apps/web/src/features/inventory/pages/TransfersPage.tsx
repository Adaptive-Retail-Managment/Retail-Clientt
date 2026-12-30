import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TextAreaField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  useActiveProducts,
  useBalances,
  useBusinessProfile,
  useInventoryService,
  useTransfers,
} from '../hooks/use-inventory';
import type { StockTransfer, TransferStatus } from '../api/inventory.types';
import { DemoInventoryError } from '../api/demo-inventory.service';
import type { Product } from '../../catalog/api/catalog.types';

export function transferTone(status: TransferStatus) {
  switch (status) {
    case 'received':
      return 'success' as const;
    case 'in_transit':
      return 'info' as const;
    case 'approved':
      return 'warning' as const;
    case 'requested':
      return 'warning' as const;
    case 'cancelled':
      return 'neutral' as const;
    default:
      return 'neutral' as const;
  }
}

interface DraftLine {
  productId: string;
  variantId?: string;
  qty: string;
}

/** New-transfer dialog: source/destination + product lines. */
function NewTransferDialog({
  businessId,
  branches,
  defaultFrom,
  products,
  onClose,
  onCreated,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultFrom: string | null;
  products: Product[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { t } = useTranslation();
  const ctx = useInventoryService();
  const { push } = useToast();
  const [from, setFrom] = useState(defaultFrom ?? branches[0]?.branchId ?? '');
  const [to, setTo] = useState(branches.find((b) => b.branchId !== from)?.branchId ?? '');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ productId: '', qty: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Available stock at the source branch drives the qty hints.
  const sourceBalances = useBalances(ctx.service, businessId, {
    branchId: from || undefined,
    pageSize: 50,
  });
  const availableFor = (productId: string, variantId?: string) =>
    sourceBalances.data?.items.find(
      (b) => b.productId === productId && (b.variantId ?? undefined) === variantId,
    );

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const productOptions: {
    value: string;
    label: string;
    productId: string;
    variantId?: string;
  }[] = products.flatMap((p) =>
    p.variants.length > 0
      ? p.variants.map((v) => ({
          value: `${p.id}|${v.id}`,
          label: `${p.name} — ${v.name} (${v.sku})`,
          productId: p.id,
          variantId: v.id,
        }))
      : [{ value: p.id, label: `${p.name} (${p.sku})`, productId: p.id }],
  );

  const submit = async () => {
    setError(null);
    const payload = lines
      .filter((l) => l.productId)
      .map((l) => ({
        productId: l.productId.split('|')[0]!,
        variantId: l.productId.includes('|') ? l.productId.split('|')[1] : undefined,
        qty: Number(l.qty),
      }));
    if (!from || !to) {
      setError(t('inventory.transfer.error.branches'));
      return;
    }
    if (from === to) {
      setError(t('inventory.transfer.error.sameBranch'));
      return;
    }
    if (payload.length === 0 || payload.some((l) => !Number.isInteger(l.qty) || l.qty <= 0)) {
      setError(t('inventory.transfer.error.lines'));
      return;
    }
    setBusy(true);
    try {
      const tr = await ctx.service.createTransfer(businessId, {
        fromBranchId: from,
        toBranchId: to,
        notes: notes.trim() || undefined,
        lines: payload,
      });
      push(t('inventory.transfer.toast.created'), 'success');
      onCreated(tr.id);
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
      preventClose={busy}
      title={t('inventory.transfer.newTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('inventory.transfer.submit')}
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
              label={t('inventory.transfer.from')}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              required
              options={branches.map((b) => ({ value: b.branchId, label: b.branchName }))}
            />
            <SelectField
              label={t('inventory.transfer.to')}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
              options={branches
                .filter((b) => b.branchId !== from)
                .map((b) => ({ value: b.branchId, label: b.branchName }))}
            />
          </FormGrid>
        </FormSection>

        <FormSection>
          <div className="inv-lines-editor">
            {lines.map((line, i) => {
              const [pid, vid] = line.productId.split('|');
              const bal = pid ? availableFor(pid, vid || undefined) : undefined;
              return (
                <div key={i} className="inv-line-row">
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
                  <input
                    className="field__input inv-qty-input"
                    type="number"
                    min={1}
                    step={1}
                    value={line.qty}
                    onChange={(e) => setLine(i, { qty: e.target.value })}
                    placeholder={t('inventory.transfer.qty')}
                    aria-label={t('inventory.transfer.qty')}
                  />
                  <span className="muted inv-line-stock">
                    {bal ? t('inventory.transfer.available', { qty: bal.onHand }) : ''}
                  </span>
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
              );
            })}
            <Button
              variant="secondary"
              className="btn--sm"
              onClick={() => setLines((ls) => [...ls, { productId: '', qty: '' }])}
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

/** Inter-branch transfer list. `embedded` renders inside a combined section. */
export function TransfersPage({
  service: serviceProp,
  embedded = false,
}: {
  service?: ReturnType<typeof useInventoryService>['service'];
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const businessId = workspace.activeBusinessId;
  const navigate = useNavigate();

  const profile = useBusinessProfile(businessId);
  const transfers = useTransfers(service, businessId);
  const products = useActiveProducts(businessId);
  const [creating, setCreating] = useState(false);

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const items = transfers.data ?? [];

  return (
    <div className="page-stack">
      {embedded ? (
        ctx.canPhysical && businessId ? (
          <div className="inv-section-bar">
            <Button onClick={() => setCreating(true)}>{t('inventory.transfer.new')}</Button>
          </div>
        ) : null
      ) : (
        <header className="page-header">
          <div>
            <h1>{t('inventory.transfer.title')}</h1>
            <p className="page-header__sub">{t('inventory.transfer.subtitle')}</p>
          </div>
          {ctx.canPhysical && businessId ? (
            <Button onClick={() => setCreating(true)}>{t('inventory.transfer.new')}</Button>
          ) : null}
        </header>
      )}

      <Card>
        {transfers.status === 'loading' || transfers.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : transfers.status === 'error' ? (
          <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t('inventory.transfer.empty')}
            description={t('inventory.transfer.emptyHint')}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('inventory.transfer.col.id')}</TH>
                <TH>{t('inventory.transfer.col.route')}</TH>
                <TH>{t('inventory.transfer.col.lines')}</TH>
                <TH>{t('inventory.transfer.col.status')}</TH>
                <TH>{t('inventory.transfer.col.created')}</TH>
                <TH>{t('inventory.transfer.col.by')}</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((tr: StockTransfer) => (
                <TR
                  key={tr.id}
                  className="inv-row-click"
                  onClick={() => navigate(`/app/inventory/transfers/${tr.id}`)}
                >
                  <TD>
                    <Link to={`/app/inventory/transfers/${tr.id}`}>{tr.id}</Link>
                  </TD>
                  <TD>
                    {branchName(tr.fromBranchId)} → {branchName(tr.toBranchId)}
                  </TD>
                  <TD>{tr.lines.length}</TD>
                  <TD>
                    <Badge tone={transferTone(tr.status)}>
                      {t(`inventory.transfer.status.${tr.status}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>{new Date(tr.createdAt).toLocaleDateString()}</TD>
                  <TD>{tr.requestedBy}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {creating && businessId && profile.data && products.data ? (
        <NewTransferDialog
          businessId={businessId}
          branches={profile.data.branches}
          defaultFrom={workspace.activeBranchId}
          products={products.data}
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            navigate(`/app/inventory/transfers/${id}`);
          }}
        />
      ) : null}
    </div>
  );
}

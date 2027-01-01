/**
 * Stock Transfers panel — Action Viewer (transfer history + detail with the
 * approve → dispatch → receive workflow) and Action Form (new transfer).
 *
 * Stock only moves through the service lifecycle: dispatch deducts the source
 * branch, receive credits the destination — the ledger is never touched twice.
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
  SelectField,
  Skeleton,
  Table,
  TBody,
  TD,
  TextAreaField,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import {
  useActiveProducts,
  useBalances,
  useBusinessProfile,
  useInventoryService,
  useTransfer,
  useTransfers,
} from '../../inventory/hooks/use-inventory';
import type { InventoryService } from '../../inventory/api/inventory.service';
import { availableOf } from '../../inventory/api/inventory.types';
import type { StockTransfer } from '../../inventory/api/inventory.types';
import { transferTone } from '../../inventory/pages/TransfersPage';
import type { Product } from '../../catalog/api/catalog.types';
import '../../inventory/inventory.css';
import '../stock-operations.css';

function errMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

interface DraftLine {
  productId: string; // "productId|variantId"
  qty: string;
}

function TransferForm({
  businessId,
  branches,
  defaultFrom,
  products,
  onCancel,
  onCreated,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultFrom: string | null;
  products: Product[];
  onCancel: () => void;
  onCreated: (transfer: StockTransfer) => void;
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

  // Available stock at the source branch drives hints and validation.
  const sourceBalances = useBalances(ctx.service, businessId, {
    branchId: from || undefined,
    pageSize: 50,
  });
  const availableFor = (productId: string, variantId?: string) => {
    const bal = sourceBalances.data?.items.find(
      (b) => b.productId === productId && (b.variantId ?? undefined) === variantId,
    );
    return bal ? availableOf(bal) : undefined;
  };

  const options = useMemo(
    () =>
      products.flatMap((p) =>
        p.variants.length > 0
          ? p.variants.map((v) => ({
              value: `${p.id}|${v.id}`,
              label: `${p.name} — ${v.name} (${v.sku})`,
            }))
          : [{ value: p.id, label: `${p.name} (${p.sku})` }],
      ),
    [products],
  );

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const payload = lines
    .filter((l) => l.productId)
    .map((l) => {
      const [productId, variantId] = l.productId.split('|');
      return { productId: productId!, variantId: variantId || undefined, qty: Number(l.qty) };
    });

  const validate = (): string | null => {
    if (!from || !to) return t('inventory.transfer.error.branches');
    if (from === to) return t('inventory.transfer.error.sameBranch');
    if (payload.length === 0 || payload.some((l) => !Number.isInteger(l.qty) || l.qty <= 0)) {
      return t('inventory.transfer.error.lines');
    }
    for (const l of payload) {
      const available = availableFor(l.productId, l.variantId);
      if (available !== undefined && l.qty > available) {
        return t('inventory.transfer.error.insufficient');
      }
    }
    return null;
  };

  const submit = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const tr = await ctx.service.createTransfer(businessId, {
        fromBranchId: from,
        toBranchId: to,
        notes: notes.trim() || undefined,
        lines: payload,
      });
      push(t('inventory.transfer.toast.created'), 'success');
      onCreated(tr);
    } catch (e) {
      setError(errMessage(e, t('inventory.error.body')));
      setBusy(false);
    }
  };

  return (
    <Form
      data-tour="xfer-form"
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
            onChange={(e) => {
              setFrom(e.target.value);
              setTo((cur) => (cur === e.target.value ? '' : cur));
            }}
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
            const available = pid ? availableFor(pid, vid || undefined) : undefined;
            const qty = Number(line.qty);
            const over =
              Number.isInteger(qty) && qty > 0 && available !== undefined && qty > available;
            return (
              <div key={i} className="inv-line-row">
                <select
                  className="field__input field__select"
                  value={line.productId}
                  onChange={(e) => setLine(i, { productId: e.target.value })}
                  aria-label={t('inventory.transfer.pickProduct')}
                >
                  <option value="">{t('inventory.transfer.pickProduct')}</option>
                  {options.map((o) => (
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
                <span className={`muted inv-line-stock${over ? ' text-danger' : ''}`}>
                  {available !== undefined
                    ? t('inventory.transfer.available', { qty: available })
                    : ''}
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

      <div className="so-dialog-actions">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {t('inventory.common.cancel')}
        </Button>
        <Button
          onClick={() => void submit()}
          disabled={busy}
          loading={busy}
          data-tour="xfer-submit"
        >
          {t('inventory.transfer.submit')}
        </Button>
      </div>
    </Form>
  );
}

/** Transfer detail with the status workflow actions + confirmations. */
function TransferDetail({
  transferId,
  service,
  businessId,
  branchName,
  canPhysical,
  canApprove,
  onChanged,
}: {
  transferId: string;
  service: InventoryService;
  businessId: string;
  branchName: (id: string) => string;
  canPhysical: boolean;
  canApprove: boolean;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const transfer = useTransfer(service, businessId, transferId);
  const tr = transfer.data;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'approve' | 'dispatch' | 'receive' | 'cancel' | null>(
    null,
  );

  const run = async (action: 'approve' | 'dispatch' | 'receive' | 'cancel') => {
    if (!tr) return;
    setBusy(true);
    setError(null);
    try {
      const fn = {
        approve: () => service.approveTransfer(businessId, tr.id),
        dispatch: () => service.dispatchTransfer(businessId, tr.id),
        receive: () => service.receiveTransfer(businessId, tr.id),
        cancel: () => service.cancelTransfer(businessId, tr.id),
      }[action];
      await fn();
      push(t(`inventory.transfer.toast.${action}` as TranslationKey), 'success');
      setConfirm(null);
      transfer.refresh();
      onChanged();
    } catch (e) {
      setError(errMessage(e, t('inventory.error.body')));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  if (transfer.status === 'loading' || transfer.status === 'idle') {
    return <Skeleton height="16rem" />;
  }
  if (transfer.status === 'error' || !tr) {
    return (
      <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
    );
  }

  const canApproveAction = tr.status === 'requested' && canApprove;
  const canDispatch = tr.status === 'approved' && canPhysical;
  const canReceive = tr.status === 'in_transit' && canPhysical;
  const canCancel =
    ['requested', 'approved', 'draft'].includes(tr.status) && (canPhysical || canApprove);

  return (
    <>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {tr.notes ? <Alert tone="info">{tr.notes}</Alert> : null}
      <dl className="inv-detail-list">
        <div className="inv-detail-row">
          <dt>{t('inventory.transfer.col.id')}</dt>
          <dd>{tr.number ?? tr.id}</dd>
        </div>
        <div className="inv-detail-row">
          <dt>{t('inventory.transfer.col.route')}</dt>
          <dd>
            {branchName(tr.fromBranchId)} → {branchName(tr.toBranchId)}
          </dd>
        </div>
        <div className="inv-detail-row">
          <dt>{t('inventory.transfer.col.status')}</dt>
          <dd>
            <Badge tone={transferTone(tr.status)}>
              {t(`inventory.transfer.status.${tr.status}` as TranslationKey)}
            </Badge>
          </dd>
        </div>
        <div className="inv-detail-row">
          <dt>{t('inventory.transfer.col.created')}</dt>
          <dd>
            {new Date(tr.createdAt).toLocaleString()} — {tr.requestedBy}
          </dd>
        </div>
        {tr.approvedAt ? (
          <div className="inv-detail-row">
            <dt>{t('inventory.transfer.approvedAt')}</dt>
            <dd>
              {new Date(tr.approvedAt).toLocaleString()} — {tr.approvedBy}
            </dd>
          </div>
        ) : null}
        {tr.dispatchedAt ? (
          <div className="inv-detail-row">
            <dt>{t('inventory.transfer.dispatchedAt')}</dt>
            <dd>
              {new Date(tr.dispatchedAt).toLocaleString()} — {tr.dispatchedBy}
            </dd>
          </div>
        ) : null}
        {tr.receivedAt ? (
          <div className="inv-detail-row">
            <dt>{t('inventory.transfer.receivedAt')}</dt>
            <dd>
              {new Date(tr.receivedAt).toLocaleString()} — {tr.receivedBy}
            </dd>
          </div>
        ) : null}
      </dl>
      <Table>
        <THead>
          <TR>
            <TH>{t('inventory.transfer.col.product')}</TH>
            <TH>{t('inventory.transfer.col.qty')}</TH>
          </TR>
        </THead>
        <TBody>
          {tr.lines.map((l) => (
            <TR key={`${l.productId}|${l.variantId ?? '-'}`}>
              <TD>
                {l.productName}
                {l.variantName ? <span className="muted"> — {l.variantName}</span> : null}
                <div className="muted">{l.productSku}</div>
              </TD>
              <TD>{l.qty}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <div className="so-dialog-actions">
        {canApproveAction ? (
          <Button onClick={() => setConfirm('approve')} disabled={busy}>
            {t('inventory.transfer.approve')}
          </Button>
        ) : null}
        {canDispatch ? (
          <Button onClick={() => setConfirm('dispatch')} disabled={busy}>
            {t('inventory.transfer.dispatch')}
          </Button>
        ) : null}
        {canReceive ? (
          <Button onClick={() => setConfirm('receive')} disabled={busy}>
            {t('inventory.transfer.receive')}
          </Button>
        ) : null}
        {canCancel ? (
          <Button variant="ghost" onClick={() => setConfirm('cancel')} disabled={busy}>
            {t('inventory.transfer.cancel')}
          </Button>
        ) : null}
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t(`inventory.transfer.confirm.${confirm ?? 'cancel'}` as TranslationKey)}
        size="sm"
      >
        <p>{t(`inventory.transfer.confirmBody.${confirm ?? 'cancel'}` as TranslationKey)}</p>
        <div className="so-dialog-actions">
          <Button variant="secondary" onClick={() => setConfirm(null)}>
            {t('inventory.common.back')}
          </Button>
          <Button
            variant={confirm === 'cancel' ? 'danger' : 'primary'}
            onClick={() => confirm && void run(confirm)}
            loading={busy}
          >
            {t(`inventory.transfer.action.${confirm ?? 'cancel'}` as TranslationKey)}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

type PanelView = 'list' | 'form' | 'detail';

export function TransfersPanel({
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
  const canPhysical = can('inventory.physical') || can('inventory.manage');
  const canApprove = can('inventory.manage');
  const businessId = workspace.activeBusinessId;

  const [view, setView] = useState<PanelView>(initialView);
  const [detailId, setDetailId] = useState<string | null>(null);

  const profile = useBusinessProfile(businessId);
  const transfers = useTransfers(service, businessId);
  const products = useActiveProducts(businessId);

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const items = transfers.data ?? [];
  const title =
    view === 'form'
      ? t('stockOperations.transfers.newTitle')
      : view === 'detail'
        ? t('stockOperations.transfers.detailTitle')
        : t('stockOperations.transfers.historyTitle');

  const close = () => {
    setView(initialView);
    setDetailId(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={view === 'list' ? t('inventory.transfer.subtitle') : undefined}
      size="workspace"
    >
      {view === 'list' ? (
        <>
          {canPhysical && businessId ? (
            <div className="so-panel-toolbar">
              <span />
              <Button onClick={() => setView('form')} disabled={!profile.data || !products.data}>
                {t('stockOperations.new')} {t('inventory.transfer.new')}
              </Button>
            </div>
          ) : null}
          {transfers.status === 'loading' || transfers.status === 'idle' ? (
            <Skeleton height="16rem" />
          ) : transfers.status === 'error' ? (
            <EmptyState
              title={t('inventory.error.title')}
              description={t('inventory.error.body')}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title={t('inventory.transfer.empty')}
              description={t('inventory.transfer.emptyHint')}
            />
          ) : (
            <div className="so-scroll-table">
              <Table>
                <THead>
                  <TR>
                    <TH>{t('inventory.transfer.col.id')}</TH>
                    <TH>{t('inventory.transfer.col.route')}</TH>
                    <TH>{t('inventory.transfer.col.lines')}</TH>
                    <TH>{t('inventory.transfer.col.status')}</TH>
                    <TH>{t('inventory.transfer.col.created')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {items.map((tr) => (
                    <TR
                      key={tr.id}
                      className="inv-row-click"
                      onClick={() => {
                        setDetailId(tr.id);
                        setView('detail');
                      }}
                    >
                      <TD>{tr.number ?? tr.id}</TD>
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
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </>
      ) : null}

      {view === 'form' && businessId && profile.data && products.data ? (
        <TransferForm
          businessId={businessId}
          branches={profile.data.branches}
          defaultFrom={workspace.activeBranchId}
          products={products.data}
          onCancel={() => setView('list')}
          onCreated={(tr) => {
            setDetailId(tr.id);
            setView('detail');
            transfers.refresh();
          }}
        />
      ) : null}

      {view === 'detail' && detailId && businessId ? (
        <>
          <TransferDetail
            transferId={detailId}
            service={service}
            businessId={businessId}
            branchName={branchName}
            canPhysical={canPhysical}
            canApprove={canApprove}
            onChanged={() => transfers.refresh()}
          />
          <div className="so-dialog-actions">
            <Button variant="secondary" onClick={() => setView('list')}>
              {t('stockOperations.back')}
            </Button>
          </div>
        </>
      ) : null}
    </Dialog>
  );
}

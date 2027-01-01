import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Skeleton,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { formatETB } from '../../dashboard/lib/format';
import type { Sale } from '../api/sales.types';
import { useReturns, useSale, useSalesBusinessProfile, useSalesService } from '../hooks/use-sales';
import '../pos.css';
import '../../inventory/inventory.css';

function SyncBadge({ status }: { status: Sale['syncStatus'] }) {
  const { t } = useTranslation();
  const tone = status === 'synced' ? 'success' : status === 'pending_sync' ? 'warning' : 'danger';
  return <Badge tone={tone}>{t(`sales.sync.${status}` as never)}</Badge>;
}

/**
 * Sale detail — full receipt view (reprintable), return/exchange processing
 * for authorized physical roles, and the sale's return history.
 */
export function SaleDetailPage() {
  const { t } = useTranslation();
  const { push: toast } = useToast();
  const { saleId } = useParams<{ saleId: string }>();
  const ctx = useSalesService();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;

  const sale = useSale(ctx.service, businessId, saleId);
  const returns = useReturns(ctx.service, businessId);
  const profile = useSalesBusinessProfile(businessId);
  const [returnOpen, setReturnOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);

  const saleReturns = useMemo(
    () => (returns.data ?? []).filter((r) => r.saleId === saleId),
    [returns.data, saleId],
  );

  if (sale.status === 'loading' || sale.status === 'idle') {
    return (
      <div className="page-stack">
        <Skeleton height="20rem" />
      </div>
    );
  }
  if (sale.status === 'error' || !sale.data) {
    return (
      <div className="page-stack">
        <EmptyState
          title={t('sales.notFound')}
          action={<Link to="/app/sales">{t('sales.back')}</Link>}
        />
      </div>
    );
  }

  const s = sale.data;
  const branchName =
    profile.data?.branches.find((b) => b.branchId === s.branchId)?.branchName ?? s.branchId;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>
            {s.receiptNo} <SyncBadge status={s.syncStatus} />
          </h1>
          <p className="page-header__sub">
            {new Date(s.createdAt).toLocaleString()} · {branchName} · {s.cashierName}
          </p>
        </div>
        <div className="page-header__actions">
          {ctx.canViewSales && s.status === 'completed' ? (
            <Button variant="danger" onClick={() => setVoidOpen(true)}>
              {t('sales.voidSale')}
            </Button>
          ) : null}
          {ctx.canPhysical && s.status === 'completed' ? (
            <Button variant="secondary" onClick={() => setReturnOpen(true)}>
              {t('sales.processReturn')}
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => window.print()}>
            {t('pos.print')}
          </Button>
          <Link className="btn btn--ghost" to="/app/sales">
            {t('sales.back')}
          </Link>
        </div>
      </header>

      <div className="pos-receipt pos-receipt--page" id="pos-receipt">
        <div className="pos-receipt__head">
          <strong>{profile.data?.businessName ?? t('app.name')}</strong>
          <span>{branchName}</span>
          {profile.data?.contactPhone ? <span>{profile.data.contactPhone}</span> : null}
          {profile.data?.contactEmail ? <span>{profile.data.contactEmail}</span> : null}
        </div>
        <div className="pos-receipt__meta">
          <div>
            <span>{t('pos.receiptNo')}</span>
            <strong>{s.receiptNo}</strong>
          </div>
          <div>
            <span>{t('pos.receiptDate')}</span>
            <strong>{new Date(s.createdAt).toLocaleString()}</strong>
          </div>
          <div>
            <span>{t('pos.cashier')}</span>
            <strong>{s.cashierName}</strong>
          </div>
        </div>
        <table className="pos-receipt__table">
          <thead>
            <tr>
              <th>{t('pos.item')}</th>
              <th>{t('pos.qtyShort')}</th>
              <th>{t('pos.unitPrice')}</th>
              <th>{t('pos.lineTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {s.items.map((item, i) => (
              <tr key={i}>
                <td>
                  {item.productName}
                  {item.variantName ? ` — ${item.variantName}` : ''}
                </td>
                <td>{item.qty}</td>
                <td>{formatETB(item.unitPrice)}</td>
                <td>{formatETB(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pos-receipt__totals">
          <div>
            <span>{t('pos.subtotal')}</span>
            <span>{formatETB(s.subtotal)}</span>
          </div>
          {s.discount > 0 ? (
            <div>
              <span>{t('pos.discount')}</span>
              <span>-{formatETB(s.discount)}</span>
            </div>
          ) : null}
          <div>
            <span>{t('pos.tax')}</span>
            <span>{formatETB(s.tax)}</span>
          </div>
          <div className="pos-receipt__grand">
            <span>{t('pos.total')}</span>
            <strong>{formatETB(s.total)}</strong>
          </div>
          <div>
            <span>{t('pos.paymentMethod')}</span>
            <span>
              {s.payment.method === 'cash' ? t('pos.cash') : t('pos.card')}
              {s.payment.cardReference ? ` (${s.payment.cardReference})` : ''}
            </span>
          </div>
          {s.payment.method === 'cash' ? (
            <>
              <div>
                <span>{t('pos.amountTendered')}</span>
                <span>{formatETB(s.payment.amountTendered ?? 0)}</span>
              </div>
              <div>
                <span>{t('pos.changeDue')}</span>
                <span>{formatETB(s.payment.changeGiven ?? 0)}</span>
              </div>
            </>
          ) : null}
        </div>
        <p className="pos-receipt__thanks">{t('pos.thankYou')}</p>
      </div>

      {saleReturns.length > 0 ? (
        <section className="ui-card">
          <h2 className="inv-section__title">{t('sales.returnsForSale')}</h2>
          {saleReturns.map((r) => (
            <div key={r.id} className="inv-return">
              <div>
                <strong>{r.id}</strong> · {new Date(r.createdAt).toLocaleString()}
              </div>
              <div className="muted">
                {r.lines
                  .map(
                    (l) =>
                      `${l.qty}× ${l.productName}${l.variantName ? ` (${l.variantName})` : ''}`,
                  )
                  .join(', ')}
              </div>
              <div>
                <Badge tone={r.status === 'approved' ? 'success' : 'danger'}>{r.status}</Badge>{' '}
                <span>{formatETB(r.refundAmount)}</span> · {r.resolvedByName}
                {r.lines.some((l) => l.quarantineInstead) ? (
                  <Badge tone="warning">{t('sales.quarantinedNote')}</Badge>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <ReturnDialog
        open={returnOpen}
        sale={s}
        businessId={businessId}
        service={ctx.service}
        onClose={() => setReturnOpen(false)}
        onDone={() => {
          setReturnOpen(false);
          returns.refresh();
        }}
      />

      <Dialog open={voidOpen} onClose={() => setVoidOpen(false)} title={t('sales.voidSale')}>
        <div className="dialog__body">
          <p className="muted">{t('sales.voidConfirm')}</p>
          <label className="field">
            <span className="field__label">{t('sales.voidReason')}</span>
            <input
              className="field__input"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder={t('sales.voidReasonPlaceholder')}
            />
          </label>
        </div>
        <div className="dialog__actions">
          <Button variant="secondary" onClick={() => setVoidOpen(false)} disabled={voidBusy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!voidReason.trim()) {
                toast(t('sales.voidReasonRequired'), 'info');
                return;
              }
              setVoidBusy(true);
              try {
                await ctx.service.voidSale(businessId!, saleId!, voidReason);
                toast(t('sales.voidSuccess'), 'success');
                setVoidOpen(false);
                sale.refresh();
              } catch (_e) {
                toast(t('sales.voidError'), 'error');
              } finally {
                setVoidBusy(false);
              }
            }}
            disabled={voidBusy}
            loading={voidBusy}
          >
            {t('sales.confirmVoid')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

// -- Return dialog -----------------------------------------------------------------

interface ReturnLineDraft {
  productId: string;
  variantId?: string;
  productName: string;
  variantName?: string;
  soldQty: number;
  qty: number;
  reason: string;
  resellable: boolean;
}

function ReturnDialog({
  open,
  sale,
  businessId,
  service,
  onClose,
  onDone,
}: {
  open: boolean;
  sale: Sale;
  businessId: string | null;
  service: ReturnType<typeof useSalesService>['service'];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const [lines, setLines] = useState<ReturnLineDraft[]>([]);
  const [refundMethod, setRefundMethod] = useState<'cash' | 'card'>('cash');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Initialize drafts from sale items when opened.
  const drafts = lines.length
    ? lines
    : sale.items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId,
        productName: i.productName,
        variantName: i.variantName,
        soldQty: i.qty,
        qty: 0,
        reason: '',
        resellable: true,
      }));

  const active = drafts.filter((d) => d.qty > 0);
  const refundEstimate = active.reduce((sum, d) => {
    const item = sale.items.find((i) => i.productId === d.productId && i.variantId === d.variantId);
    return sum + d.qty * (item?.unitPrice ?? 0) * 1.15;
  }, 0);

  const submit = async () => {
    if (!businessId) return;
    setBusy(true);
    try {
      await service.createReturn(businessId, {
        saleId: sale.id,
        lines: active.map((d) => ({
          productId: d.productId,
          variantId: d.variantId,
          qty: d.qty,
          reason: d.reason || t('sales.returnDefaultReason'),
          resellable: d.resellable,
        })),
        refundMethod,
        inspectionNotes: notes || undefined,
      });
      push(t('sales.returnCreated'), 'success');
      onDone();
    } catch (e) {
      push(e instanceof Error ? e.message : t('sales.returnFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={t('sales.processReturn')}>
      <div className="inv-form">
        <Alert tone="info">{t('sales.returnPolicyHint')}</Alert>
        <div className="inv-return-lines">
          {drafts.map((d, i) => (
            <div key={`${d.productId}|${d.variantId ?? ''}`} className="inv-return-line">
              <div className="inv-return-line__info">
                <strong>
                  {d.productName}
                  {d.variantName ? ` — ${d.variantName}` : ''}
                </strong>
                <span className="muted">
                  {t('sales.soldQty')}: {d.soldQty}
                </span>
              </div>
              <input
                className="field__input inv-return-line__qty"
                type="number"
                min={0}
                max={d.soldQty}
                value={d.qty}
                aria-label={t('sales.returnQty')}
                onChange={(e) => {
                  const next = [...drafts];
                  next[i] = {
                    ...d,
                    qty: Math.max(0, Math.min(d.soldQty, Number(e.target.value) || 0)),
                  };
                  setLines(next);
                }}
              />
              <input
                className="field__input"
                placeholder={t('sales.returnReason')}
                value={d.reason}
                onChange={(e) => {
                  const next = [...drafts];
                  next[i] = { ...d, reason: e.target.value };
                  setLines(next);
                }}
              />
              <label className="inv-return-line__resell">
                <input
                  type="checkbox"
                  checked={d.resellable}
                  onChange={(e) => {
                    const next = [...drafts];
                    next[i] = { ...d, resellable: e.target.checked };
                    setLines(next);
                  }}
                />
                {t('sales.resellable')}
              </label>
            </div>
          ))}
        </div>
        <label className="field">
          <span className="field__label">{t('sales.inspectionNotes')}</span>
          <input
            className="field__input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">{t('pos.paymentMethod')}</span>
          <select
            className="field__input"
            value={refundMethod}
            onChange={(e) => setRefundMethod(e.target.value as 'cash' | 'card')}
          >
            <option value="cash">{t('pos.cash')}</option>
            <option value="card">{t('pos.card')}</option>
          </select>
        </label>
        <p className="pos-totals__row pos-totals__row--total">
          <span>{t('sales.refundEstimate')}</span>
          <strong>{formatETB(Math.round(refundEstimate * 100) / 100)}</strong>
        </p>
        <div className="dialog__actions">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={busy || active.length === 0}
            loading={busy}
          >
            {t('sales.approveReturn')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  Form,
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
import { formatETB } from '../../dashboard/lib/format';
import { useBusinessProfile } from '../../inventory/hooks/use-inventory';
import { useWorkspace } from '../../../app/contexts/workspace';
import {
  useOrder,
  useOrderDeliveries,
  useOrderEvents,
  usePurchasingService,
} from '../hooks/use-purchasing';
import { DemoPurchasingError } from '../api/demo-purchasing.service';
import { DemoInventoryError } from '../../inventory/api/demo-inventory.service';
import type { PurchaseOrder } from '../api/purchasing.types';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';
import { orderTone } from './PurchasingOverviewPage';

function CancelDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (reason?: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      title={t('purchasing.order.cancelTitle')}
      description={t('purchasing.order.cancelConfirm')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('purchasing.common.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(reason.trim() || undefined);
            }}
          >
            {t('purchasing.order.action.cancel')}
          </Button>
        </>
      }
    >
      <Form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          await onConfirm(reason.trim() || undefined);
        }}
        noValidate
      >
        <TextAreaField
          label={t('purchasing.order.cancelReason')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
        />
      </Form>
    </Dialog>
  );
}

function DeliveryDialog({
  order,
  onClose,
  onDone,
}: {
  order: PurchaseOrder;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const ctx = usePurchasingService();
  const { workspace } = useWorkspace();
  const { push } = useToast();
  const [qty, setQty] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!workspace.activeBusinessId) return;
    const lines = order.lines
      .map((l) => {
        const key = `${l.productId}|${l.variantId ?? '-'}`;
        const deliveredQty = Number(qty[key] ?? 0);
        return deliveredQty > 0
          ? { productId: l.productId, variantId: l.variantId, deliveredQty }
          : null;
      })
      .filter((l): l is NonNullable<typeof l> => l !== null);
    if (!lines.length) {
      setError(t('purchasing.form.error.lines'));
      return;
    }
    setBusy(true);
    try {
      await ctx.service.createDelivery(workspace.activeBusinessId, order.id, {
        lines,
        notes: notes.trim() || undefined,
      });
      push(t('purchasing.order.delivery.create'), 'success');
      onDone();
    } catch (e) {
      setError(
        e instanceof DemoPurchasingError || e instanceof DemoInventoryError
          ? e.message
          : t('purchasing.common.error'),
      );
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t('purchasing.order.delivery.newTitle')}
      description={t('purchasing.order.delivery.newHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('purchasing.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('purchasing.order.delivery.create')}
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
        <Table>
          <THead>
            <TR>
              <TH>{t('purchasing.order.col.product')}</TH>
              <TH>{t('purchasing.order.delivery.col.outstanding')}</TH>
              <TH>{t('purchasing.order.delivery.col.delivered')}</TH>
            </TR>
          </THead>
          <TBody>
            {order.lines.map((l) => {
              const key = `${l.productId}|${l.variantId ?? '-'}`;
              return (
                <TR key={key}>
                  <TD>
                    {l.productName}
                    {l.variantName ? <span className="muted"> — {l.variantName}</span> : null}
                  </TD>
                  <TD>{l.outstandingQty}</TD>
                  <TD>
                    <input
                      className="field__input inv-qty-input"
                      type="number"
                      min={0}
                      max={l.outstandingQty}
                      step={1}
                      value={qty[key] ?? ''}
                      onChange={(e) => setQty((q) => ({ ...q, [key]: e.target.value }))}
                      aria-label={t('purchasing.order.delivery.col.delivered')}
                    />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        <TextAreaField
          label={t('purchasing.order.delivery.col.note')}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />
      </Form>
    </Dialog>
  );
}

function InspectDialog({
  order,
  record,
  onClose,
  onDone,
}: {
  order: PurchaseOrder;
  record: ReceivingRecord;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const ctx = usePurchasingService();
  const { workspace } = useWorkspace();
  const { push } = useToast();
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const [rejected, setRejected] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!workspace.activeBusinessId) return;
    const lines = record.lines.map((l) => {
      const key = `${l.productId}|${l.variantId ?? '-'}`;
      return {
        productId: l.productId,
        variantId: l.variantId,
        acceptedQty: Number(accepted[key] ?? l.deliveredQty),
        rejectedQty: Number(rejected[key] ?? 0),
        note: notes[key] || undefined,
      };
    });
    setBusy(true);
    try {
      await ctx.service.inspectDelivery(workspace.activeBusinessId, order.id, record.id, {
        lines,
      });
      push(t('purchasing.order.delivery.complete'), 'success');
      onDone();
    } catch (e) {
      setError(
        e instanceof DemoPurchasingError || e instanceof DemoInventoryError
          ? e.message
          : t('purchasing.common.error'),
      );
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t('purchasing.order.delivery.inspectTitle')}
      description={t('purchasing.order.delivery.inspectHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('purchasing.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('purchasing.order.delivery.complete')}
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
        <Table>
          <THead>
            <TR>
              <TH>{t('purchasing.order.col.product')}</TH>
              <TH>{t('purchasing.order.delivery.col.delivered')}</TH>
              <TH>{t('purchasing.order.col.accepted')}</TH>
              <TH>{t('purchasing.order.col.rejected')}</TH>
              <TH>{t('purchasing.order.delivery.col.note')}</TH>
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
                      aria-label={t('purchasing.order.col.accepted')}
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
                      aria-label={t('purchasing.order.col.rejected')}
                    />
                  </TD>
                  <TD>
                    <input
                      className="field__input"
                      value={notes[key] ?? ''}
                      onChange={(e) => setNotes((n) => ({ ...n, [key]: e.target.value }))}
                      aria-label={t('purchasing.order.delivery.col.note')}
                    />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Form>
    </Dialog>
  );
}

/** Purchase order detail — lifecycle actions, lines, deliveries, history. */
export function PurchaseOrderDetailPage() {
  const { t } = useTranslation();
  const { orderId } = useParams<{ orderId: string }>();
  const { push } = useToast();
  const { workspace } = useWorkspace();
  const ctx = usePurchasingService();
  const businessId = workspace.activeBusinessId;

  const order = useOrder(ctx.service, businessId, orderId ?? null);
  const deliveries = useOrderDeliveries(ctx.service, businessId, orderId ?? null);
  const events = useOrderEvents(ctx.service, businessId, orderId ?? null);
  const profile = useBusinessProfile(businessId);

  const [cancelling, setCancelling] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [inspecting, setInspecting] = useState<ReceivingRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const po = order.data;
  const branchName = useMemo(
    () => (id: string) => profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id,
    [profile.data],
  );

  const run = async (fn: () => Promise<unknown>, key: string) => {
    setBusy(true);
    try {
      await fn();
      push(t(key as TranslationKey), 'success');
      order.refresh();
      deliveries.refresh();
    } catch (e) {
      push(e instanceof DemoPurchasingError ? e.message : t('purchasing.common.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (order.status === 'loading' || order.status === 'idle') {
    return <Skeleton height="30rem" />;
  }
  if (order.status === 'error' || !po || !businessId) {
    return (
      <div className="page-stack">
        <Alert tone="warning">{t('purchasing.order.notFound')}</Alert>
      </div>
    );
  }

  const canDeliver =
    ctx.canReceive && (po.status === 'ordered' || po.status === 'partially_received');

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>
            {po.poNumber}{' '}
            <Badge tone={orderTone(po.status)}>
              {t(`purchasing.orders.status.${po.status}` as TranslationKey)}
            </Badge>
          </h1>
          <p className="page-header__sub">
            {po.supplierName} · {branchName(po.branchId)}
          </p>
        </div>
        <div className="inv-actions">
          {po.status === 'draft' && ctx.canWriteOrders ? (
            <>
              <Link to={`/app/purchasing/orders/${po.id}/edit`}>
                <Button variant="secondary">{t('purchasing.order.action.edit')}</Button>
              </Link>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(
                    () => ctx.service.submitOrder(businessId, po.id),
                    'purchasing.order.action.submit',
                  )
                }
              >
                {t('purchasing.order.action.submit')}
              </Button>
            </>
          ) : null}
          {po.status === 'pending_approval' && ctx.canApprove ? (
            <Button
              disabled={busy}
              onClick={() =>
                void run(
                  () => ctx.service.approveOrder(businessId, po.id),
                  'purchasing.order.action.approve',
                )
              }
            >
              {t('purchasing.order.action.approve')}
            </Button>
          ) : null}
          {po.status === 'approved' && ctx.canPlace ? (
            <Button
              disabled={busy}
              onClick={() =>
                void run(
                  () => ctx.service.placeOrder(businessId, po.id),
                  'purchasing.order.action.place',
                )
              }
            >
              {t('purchasing.order.action.place')}
            </Button>
          ) : null}
          {canDeliver ? (
            <Button variant="secondary" onClick={() => setDelivering(true)}>
              {t('purchasing.order.action.recordDelivery')}
            </Button>
          ) : null}
          {['draft', 'pending_approval', 'approved', 'ordered'].includes(po.status) ? (
            <Button variant="ghost" onClick={() => setCancelling(true)}>
              {t('purchasing.order.action.cancel')}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="purchasing-detail-grid">
        <Card>
          <dl className="inv-detail-list">
            <div className="inv-detail-row">
              <dt>{t('purchasing.common.supplier')}</dt>
              <dd>{po.supplierName}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.common.branch')}</dt>
              <dd>{branchName(po.branchId)}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.order.expectedDelivery')}</dt>
              <dd>{po.expectedDeliveryDate ?? '—'}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.order.createdBy')}</dt>
              <dd>
                {po.createdByName}
                {po.submittedByName
                  ? ` · ${t('purchasing.order.submittedBy')}: ${po.submittedByName}`
                  : ''}
                {po.approvedByName
                  ? ` · ${t('purchasing.order.approvedBy')}: ${po.approvedByName}`
                  : ''}
              </dd>
            </div>
            {po.cancelReason ? (
              <div className="inv-detail-row">
                <dt>{t('purchasing.order.action.cancel')}</dt>
                <dd>{po.cancelReason}</dd>
              </div>
            ) : null}
          </dl>
          {po.notes ? <p className="muted">{po.notes}</p> : null}
        </Card>

        <Card>
          <dl className="inv-detail-list">
            <div className="inv-detail-row">
              <dt>{t('purchasing.order.totals.subtotal')}</dt>
              <dd>{formatETB(po.subtotal)}</dd>
            </div>
            {po.discount ? (
              <div className="inv-detail-row">
                <dt>{t('purchasing.order.totals.discount')}</dt>
                <dd>-{formatETB(po.discount)}</dd>
              </div>
            ) : null}
            {po.tax ? (
              <div className="inv-detail-row">
                <dt>{t('purchasing.order.totals.tax')}</dt>
                <dd>{formatETB(po.tax)}</dd>
              </div>
            ) : null}
            <div className="inv-detail-row">
              <dt>{t('purchasing.order.totals.total')}</dt>
              <dd>
                <strong>{formatETB(po.total)}</strong>
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <Card>
        <h2 className="inv-card-title">{t('purchasing.order.linesTitle')}</h2>
        <Table>
          <THead>
            <TR>
              <TH>{t('purchasing.order.col.product')}</TH>
              <TH>{t('purchasing.order.col.sku')}</TH>
              <TH>{t('purchasing.order.col.unitCost')}</TH>
              <TH>{t('purchasing.order.col.ordered')}</TH>
              <TH>{t('purchasing.order.col.accepted')}</TH>
              <TH>{t('purchasing.order.col.rejected')}</TH>
              <TH>{t('purchasing.order.col.outstanding')}</TH>
              <TH>{t('purchasing.order.col.lineTotal')}</TH>
            </TR>
          </THead>
          <TBody>
            {po.lines.map((l) => (
              <TR key={l.id}>
                <TD>
                  {l.productName}
                  {l.variantName ? <span className="muted"> — {l.variantName}</span> : null}
                </TD>
                <TD>{l.productSku}</TD>
                <TD>{formatETB(l.unitCost)}</TD>
                <TD>{l.orderedQty}</TD>
                <TD>{l.acceptedQty}</TD>
                <TD>{l.rejectedQty}</TD>
                <TD>{l.outstandingQty}</TD>
                <TD>{formatETB(l.unitCost * l.orderedQty)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>

      <Card>
        <h2 className="inv-card-title">{t('purchasing.order.deliveriesTitle')}</h2>
        {deliveries.status === 'loading' || deliveries.status === 'idle' ? (
          <Skeleton height="6rem" />
        ) : !deliveries.data?.length ? (
          <p className="muted">{t('purchasing.order.noDeliveries')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('purchasing.order.delivery.col.reference')}</TH>
                <TH>{t('purchasing.order.delivery.col.status')}</TH>
                <TH>{t('purchasing.order.delivery.col.created')}</TH>
                <TH>{t('purchasing.order.delivery.col.inspected')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {deliveries.data.map((d) => (
                <TR key={d.id}>
                  <TD>{d.reference ?? d.id}</TD>
                  <TD>
                    <Badge tone={d.status === 'completed' ? 'success' : 'warning'}>
                      {d.status}
                    </Badge>
                  </TD>
                  <TD>{new Date(d.createdAt).toLocaleDateString()}</TD>
                  <TD>{d.inspectedAt ? new Date(d.inspectedAt).toLocaleDateString() : '—'}</TD>
                  <TD>
                    {d.status === 'pending' && ctx.canReceive ? (
                      <Button
                        variant="secondary"
                        className="btn--sm"
                        onClick={() => setInspecting(d)}
                      >
                        {t('purchasing.order.delivery.inspect')}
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
        <h2 className="inv-card-title">{t('purchasing.order.historyTitle')}</h2>
        {events.status === 'loading' || events.status === 'idle' ? (
          <Skeleton height="6rem" />
        ) : !events.data?.length ? (
          <p className="muted">{t('purchasing.order.noHistory')}</p>
        ) : (
          <ul className="purchasing-event-list">
            {events.data.map((e) => (
              <li key={e.id} className="purchasing-event-item">
                <time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time>
                <span>{e.actorName}</span>
                <span>{t(`purchasing.order.history.action.${e.action}` as TranslationKey)}</span>
                {e.note ? <span className="muted">{e.note}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {cancelling ? (
        <CancelDialog
          onClose={() => setCancelling(false)}
          onConfirm={async (reason) => {
            try {
              await ctx.service.cancelOrder(businessId, po.id, reason);
              setCancelling(false);
              push(t('purchasing.order.action.cancel'), 'success');
              order.refresh();
            } catch (e) {
              push(
                e instanceof DemoPurchasingError ? e.message : t('purchasing.common.error'),
                'error',
              );
            }
          }}
        />
      ) : null}

      {delivering ? (
        <DeliveryDialog
          order={po}
          onClose={() => setDelivering(false)}
          onDone={() => {
            setDelivering(false);
            order.refresh();
            deliveries.refresh();
          }}
        />
      ) : null}

      {inspecting ? (
        <InspectDialog
          order={po}
          record={inspecting}
          onClose={() => setInspecting(null)}
          onDone={() => {
            setInspecting(null);
            order.refresh();
            deliveries.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

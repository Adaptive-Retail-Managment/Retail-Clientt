import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useBusinessProfile, useInventoryService, useTransfer } from '../hooks/use-inventory';
import { transferTone } from './TransfersPage';
import { DemoInventoryError } from '../api/demo-inventory.service';

/**
 * Transfer detail — requested → approved → in_transit → received.
 * Approval requires inventory.manage (owner); dispatch/receive/cancel need
 * inventory.physical scoped to the relevant branch.
 */
export function TransferDetailPage({
  service: serviceProp,
}: {
  service?: ReturnType<typeof useInventoryService>['service'];
}) {
  const { t } = useTranslation();
  const { transferId } = useParams<{ transferId: string }>();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const { push } = useToast();
  const businessId = workspace.activeBusinessId;

  const profile = useBusinessProfile(businessId);
  const transfer = useTransfer(service, businessId, transferId);
  const tr = transfer.data;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'approve' | 'dispatch' | 'receive' | 'cancel' | null>(
    null,
  );

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const run = async (action: 'approve' | 'dispatch' | 'receive' | 'cancel') => {
    if (!businessId || !tr) return;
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
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  if (transfer.status === 'loading' || transfer.status === 'idle') {
    return <Skeleton height="20rem" />;
  }
  if (transfer.status === 'error' || !tr) {
    return (
      <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
    );
  }

  const canApprove = tr.status === 'requested' && ctx.canApprove;
  const canDispatch = tr.status === 'approved' && ctx.canPhysical;
  const canReceive = tr.status === 'in_transit' && ctx.canPhysical;
  const canCancel =
    ['requested', 'approved'].includes(tr.status) && (ctx.canPhysical || ctx.canApprove);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>
            <Link to="/app/inventory/stock-flow?tab=transfer" className="inv-back-link">
              ← {t('inventory.transfer.back')}
            </Link>{' '}
            {tr.id}
          </h1>
          <p className="page-header__sub">
            {branchName(tr.fromBranchId)} → {branchName(tr.toBranchId)} ·{' '}
            <Badge tone={transferTone(tr.status)}>
              {t(`inventory.transfer.status.${tr.status}` as TranslationKey)}
            </Badge>
          </p>
        </div>
        <div className="inv-actions">
          {canApprove ? (
            <Button onClick={() => setConfirm('approve')}>{t('inventory.transfer.approve')}</Button>
          ) : null}
          {canDispatch ? (
            <Button onClick={() => setConfirm('dispatch')}>
              {t('inventory.transfer.dispatch')}
            </Button>
          ) : null}
          {canReceive ? (
            <Button onClick={() => setConfirm('receive')}>{t('inventory.transfer.receive')}</Button>
          ) : null}
          {canCancel ? (
            <Button variant="ghost" onClick={() => setConfirm('cancel')}>
              {t('inventory.transfer.cancel')}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {tr.notes ? <Alert tone="info">{tr.notes}</Alert> : null}

      <Card>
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
      </Card>

      <Card>
        <h2 className="inv-card-title">{t('inventory.transfer.timeline')}</h2>
        <dl className="inv-detail-list">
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
      </Card>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t(`inventory.transfer.confirm.${confirm ?? 'cancel'}` as TranslationKey)}
      >
        <p>{t(`inventory.transfer.confirmBody.${confirm ?? 'cancel'}` as TranslationKey)}</p>
        <div className="dialog__actions">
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

      <Button variant="ghost" onClick={() => navigate('/app/inventory/stock-flow?tab=transfer')}>
        {t('inventory.common.back')}
      </Button>
    </div>
  );
}

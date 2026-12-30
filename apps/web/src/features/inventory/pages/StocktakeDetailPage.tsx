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
import { useBusinessProfile, useInventoryService, useStocktake } from '../hooks/use-inventory';
import { stocktakeTone } from './StocktakesPage';
import { DemoInventoryError } from '../api/demo-inventory.service';

/**
 * Stocktake detail — expected vs counted quantities, variance review, and
 * the draft → in_progress → pending_review → completed lifecycle. Counting
 * and submission need inventory.physical; approval needs inventory.manage.
 */
export function StocktakeDetailPage({
  service: serviceProp,
}: {
  service?: ReturnType<typeof useInventoryService>['service'];
}) {
  const { t } = useTranslation();
  const { stocktakeId } = useParams<{ stocktakeId: string }>();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const ctx = useInventoryService();
  const service = serviceProp ?? ctx.service;
  const { push } = useToast();
  const businessId = workspace.activeBusinessId;

  const profile = useBusinessProfile(businessId);
  const stocktake = useStocktake(service, businessId, stocktakeId);
  const st = stocktake.data;

  const [counts, setCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const branchName = st
    ? (profile.data?.branches.find((b) => b.branchId === st.branchId)?.branchName ?? st.branchId)
    : '';

  const editable = st && ['draft', 'in_progress'].includes(st.status) && ctx.canPhysical;

  const run = async (fn: () => Promise<unknown>, okKey: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      push(t(okKey as TranslationKey), 'success');
      stocktake.refresh();
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
    } finally {
      setBusy(false);
    }
  };

  const saveCounts = () =>
    run(async () => {
      if (!st || !businessId) return;
      const payload = st.lines
        .filter((l) => counts[`${l.productId}|${l.variantId ?? '-'}`] !== undefined)
        .map((l) => {
          const key = `${l.productId}|${l.variantId ?? '-'}`;
          return {
            productId: l.productId,
            variantId: l.variantId,
            countedQty: Number(counts[key]),
            note: notes[key] || undefined,
          };
        });
      await service.submitStocktakeCounts(businessId, st.id, payload);
      setCounts({});
      setNotes({});
    }, 'inventory.stocktake.toast.countsSaved');

  const submitForReview = () =>
    run(
      () => (businessId && st ? service.submitStocktake(businessId, st.id) : Promise.resolve()),
      'inventory.stocktake.toast.submitted',
    );

  const approve = () =>
    run(async () => {
      if (!businessId || !st) return;
      await service.approveStocktake(businessId, st.id);
      setConfirmApprove(false);
    }, 'inventory.stocktake.toast.approved');

  const cancel = () =>
    run(async () => {
      if (!businessId || !st) return;
      await service.cancelStocktake(businessId, st.id);
      setConfirmCancel(false);
    }, 'inventory.stocktake.toast.cancelled');

  if (stocktake.status === 'loading' || stocktake.status === 'idle') {
    return <Skeleton height="20rem" />;
  }
  if (stocktake.status === 'error' || !st) {
    return (
      <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
    );
  }

  const varianceLines = st.lines.filter((l) => l.variance !== undefined && l.variance !== 0);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>
            <Link to="/app/inventory/adjustments?tab=count" className="inv-back-link">
              ← {t('inventory.stocktake.back')}
            </Link>{' '}
            {st.id}
          </h1>
          <p className="page-header__sub">
            {branchName} · {t(`inventory.stocktake.scope.${st.scope}` as TranslationKey)} ·{' '}
            <Badge tone={stocktakeTone(st.status)}>
              {t(`inventory.stocktake.status.${st.status}` as TranslationKey)}
            </Badge>
          </p>
        </div>
        <div className="inv-actions">
          {editable ? (
            <>
              <Button
                variant="secondary"
                onClick={() => void saveCounts()}
                disabled={busy}
                loading={busy}
              >
                {t('inventory.stocktake.saveCounts')}
              </Button>
              <Button onClick={() => void submitForReview()} disabled={busy}>
                {t('inventory.stocktake.submitReview')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmCancel(true)} disabled={busy}>
                {t('inventory.common.cancelStocktake')}
              </Button>
            </>
          ) : null}
          {st.status === 'pending_review' && ctx.canApprove ? (
            <Button onClick={() => setConfirmApprove(true)} disabled={busy}>
              {t('inventory.stocktake.approve')}
            </Button>
          ) : null}
          {st.status === 'pending_review' && ctx.canPhysical ? (
            <Button variant="ghost" onClick={() => setConfirmCancel(true)} disabled={busy}>
              {t('inventory.common.cancelStocktake')}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {st.notes ? <Alert tone="info">{st.notes}</Alert> : null}
      {st.status === 'pending_review' && varianceLines.length > 0 ? (
        <Alert tone="warning" title={t('inventory.stocktake.varianceTitle')}>
          {t('inventory.stocktake.varianceBody', { count: varianceLines.length })}
        </Alert>
      ) : null}

      <Card>
        <Table>
          <THead>
            <TR>
              <TH>{t('inventory.stocktake.col.product')}</TH>
              <TH>{t('inventory.stocktake.col.expected')}</TH>
              <TH>{t('inventory.stocktake.col.counted')}</TH>
              <TH>{t('inventory.stocktake.col.variance')}</TH>
              {editable ? <TH>{t('inventory.stocktake.col.enterCount')}</TH> : null}
            </TR>
          </THead>
          <TBody>
            {st.lines.map((line) => {
              const key = `${line.productId}|${line.variantId ?? '-'}`;
              const counted =
                counts[key] ?? (line.countedQty !== undefined ? String(line.countedQty) : '');
              const variance =
                line.countedQty !== undefined ? line.countedQty - line.expectedQty : null;
              return (
                <TR key={key}>
                  <TD>
                    {line.productName}
                    {line.variantName ? <span className="muted"> — {line.variantName}</span> : null}
                    <div className="muted">{line.productSku}</div>
                  </TD>
                  <TD>{line.expectedQty}</TD>
                  <TD>
                    {line.countedQty !== undefined ? (
                      <strong>{line.countedQty}</strong>
                    ) : (
                      <Badge tone="warning">{t('inventory.stocktake.notCounted')}</Badge>
                    )}
                  </TD>
                  <TD>
                    {variance !== null ? (
                      <Badge tone={variance === 0 ? 'success' : variance > 0 ? 'info' : 'danger'}>
                        {variance > 0 ? `+${variance}` : variance}
                      </Badge>
                    ) : (
                      '—'
                    )}
                  </TD>
                  {editable ? (
                    <TD>
                      <div className="inv-count-cell">
                        <input
                          className="field__input inv-count-input"
                          type="number"
                          min={0}
                          step={1}
                          value={counted}
                          onChange={(e) => setCounts((c) => ({ ...c, [key]: e.target.value }))}
                          aria-label={t('inventory.stocktake.enterCountFor', {
                            name: line.productName,
                          })}
                        />
                        <input
                          className="field__input inv-count-input"
                          value={notes[key] ?? line.note ?? ''}
                          onChange={(e) => setNotes((n) => ({ ...n, [key]: e.target.value }))}
                          placeholder={t('inventory.stocktake.lineNote')}
                          aria-label={t('inventory.stocktake.lineNoteFor', {
                            name: line.productName,
                          })}
                        />
                      </div>
                    </TD>
                  ) : null}
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Card>

      <Dialog
        open={confirmApprove}
        onClose={() => setConfirmApprove(false)}
        title={t('inventory.stocktake.approveTitle')}
      >
        <p>{t('inventory.stocktake.approveBody', { count: varianceLines.length })}</p>
        <div className="dialog__actions">
          <Button variant="secondary" onClick={() => setConfirmApprove(false)}>
            {t('inventory.common.back')}
          </Button>
          <Button onClick={() => void approve()} loading={busy}>
            {t('inventory.stocktake.approve')}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={t('inventory.stocktake.cancelTitle')}
      >
        <p>{t('inventory.stocktake.cancelBody')}</p>
        <div className="dialog__actions">
          <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
            {t('inventory.common.back')}
          </Button>
          <Button variant="danger" onClick={() => void cancel()} loading={busy}>
            {t('inventory.common.cancelStocktake')}
          </Button>
        </div>
      </Dialog>

      <Button variant="ghost" onClick={() => navigate('/app/inventory/adjustments?tab=count')}>
        {t('inventory.common.back')}
      </Button>
    </div>
  );
}

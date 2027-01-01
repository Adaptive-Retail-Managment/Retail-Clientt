/**
 * Stock Counting panel — Action Viewer (count sessions) and a guided counting
 * wizard: select branch → start count → enter physical quantities → review
 * differences → confirm. Stock is only corrected after confirmation, through
 * the stocktake lifecycle (counts → submit → approve) and the stock ledger.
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
  useBusinessProfile,
  useInventoryService,
  useStocktake,
  useStocktakes,
} from '../../inventory/hooks/use-inventory';
import type { InventoryService } from '../../inventory/api/inventory.service';
import type { Stocktake, StocktakeStatus } from '../../inventory/api/inventory.types';
import { stocktakeTone } from '../../inventory/pages/StocktakesPage';
import '../../inventory/inventory.css';
import '../stock-operations.css';

function errMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

const lineKey = (productId: string, variantId?: string) => `${productId}|${variantId ?? '-'}`;

type WizardStep = 'start' | 'count' | 'review' | 'done';

/** Guided physical count — create, count, review, confirm. */
function StockCountWizard({
  businessId,
  branches,
  defaultBranchId,
  service,
  canApprove,
  existing,
  onBack,
  onChanged,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultBranchId: string | null;
  service: InventoryService;
  canApprove: boolean;
  existing: Stocktake | null;
  onBack: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const { push } = useToast();
  const [st, setSt] = useState<Stocktake | null>(existing);
  const [step, setStep] = useState<WizardStep>(() => {
    if (!existing) return 'start';
    if (existing.status === 'pending_review') return 'review';
    if (existing.status === 'completed' || existing.status === 'cancelled') return 'done';
    return 'count';
  });
  const [branchId, setBranchId] = useState(existing?.branchId ?? defaultBranchId ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (existing?.lines ?? [])
        .filter((l) => l.countedQty !== undefined)
        .map((l) => [lineKey(l.productId, l.variantId), String(l.countedQty)]),
    ),
  );
  const [lineNotes, setLineNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (existing?.lines ?? [])
        .filter((l) => l.note)
        .map((l) => [lineKey(l.productId, l.variantId), l.note!]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [outcome, setOutcome] = useState<'pending' | 'completed' | null>(null);

  const branchName = branches.find((b) => b.branchId === st?.branchId)?.branchName ?? '';

  const start = async () => {
    if (!branchId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await service.createStocktake(businessId, {
        branchId,
        notes: notes.trim() || undefined,
      });
      push(t('inventory.stocktake.toast.created'), 'success');
      setSt(created);
      setStep('count');
    } catch (e) {
      setError(errMessage(e, t('inventory.error.body')));
    } finally {
      setBusy(false);
    }
  };

  /** Persist entered counts; returns the refreshed stocktake. */
  const saveCounts = async (target: Stocktake): Promise<Stocktake> => {
    const payload = target.lines
      .filter((l) => {
        const key = lineKey(l.productId, l.variantId);
        const raw = counts[key] ?? (l.countedQty !== undefined ? String(l.countedQty) : '');
        return raw.trim() !== '';
      })
      .map((l) => {
        const key = lineKey(l.productId, l.variantId);
        return {
          productId: l.productId,
          variantId: l.variantId,
          countedQty: Number(counts[key] ?? l.countedQty),
          note: lineNotes[key] || undefined,
        };
      });
    return service.submitStocktakeCounts(businessId, target.id, payload);
  };

  const allCounted = (target: Stocktake) =>
    target.lines.every((l) => {
      const key = lineKey(l.productId, l.variantId);
      const raw = counts[key] ?? (l.countedQty !== undefined ? String(l.countedQty) : '');
      return raw.trim() !== '' && Number.isInteger(Number(raw)) && Number(raw) >= 0;
    });

  const saveProgress = async () => {
    if (!st) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await saveCounts(st);
      setSt(updated);
      push(t('inventory.stocktake.toast.countsSaved'), 'success');
    } catch (e) {
      setError(errMessage(e, t('inventory.error.body')));
    } finally {
      setBusy(false);
    }
  };

  const review = async () => {
    if (!st) return;
    if (!allCounted(st)) {
      setError(t('stockOperations.counts.error.uncounted'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let updated = await saveCounts(st);
      if (updated.status !== 'pending_review') {
        updated = await service.submitStocktake(businessId, updated.id);
      }
      setSt(updated);
      setStep('review');
    } catch (e) {
      setError(errMessage(e, t('inventory.error.body')));
    } finally {
      setBusy(false);
    }
  };

  const confirmCount = async () => {
    if (!st) return;
    setBusy(true);
    setError(null);
    try {
      if (canApprove) {
        const done = await service.approveStocktake(businessId, st.id);
        setSt(done);
        setOutcome('completed');
        push(t('inventory.stocktake.toast.approved'), 'success');
      } else {
        setOutcome('pending');
        push(t('inventory.stocktake.toast.submitted'), 'success');
      }
      setConfirmOpen(false);
      setStep('done');
      onChanged();
    } catch (e) {
      setError(errMessage(e, t('inventory.error.body')));
      setConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const varianceOf = (expected: number, countedRaw: string | undefined, saved?: number) => {
    const raw = countedRaw ?? (saved !== undefined ? String(saved) : '');
    if (raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n - expected : null;
  };

  const diffCount = st
    ? st.lines.filter((l) => {
        const v = varianceOf(
          l.expectedQty,
          counts[lineKey(l.productId, l.variantId)],
          l.countedQty,
        );
        return v !== null && v !== 0;
      }).length
    : 0;

  const stepIndex = step === 'start' ? 0 : step === 'count' ? 1 : step === 'review' ? 2 : 3;

  return (
    <div className="so-wizard">
      <div className="so-steps" aria-hidden="true">
        {(['start', 'count', 'review'] as const).map((s, i) => (
          <span
            key={s}
            className={`so-step${i === stepIndex ? ' so-step--active' : ''}${i < stepIndex ? ' so-step--done' : ''}`}
          >
            {t(`stockOperations.counts.step.${s === 'start' ? 'branch' : s === 'count' ? 'count' : 'review'}` as TranslationKey)}
          </span>
        ))}
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {step === 'start' ? (
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
          noValidate
        >
          <FormSection>
            <SelectField
              label={t('inventory.stocktake.branch')}
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              required
              options={branches.map((b) => ({ value: b.branchId, label: b.branchName }))}
            />
            <TextAreaField
              label={t('inventory.stocktake.notes')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </FormSection>
          <div className="so-dialog-actions">
            <Button variant="secondary" onClick={onBack} disabled={busy}>
              {t('inventory.common.cancel')}
            </Button>
            <Button type="submit" disabled={busy || !branchId} loading={busy}>
              {t('inventory.stocktake.create')}
            </Button>
          </div>
        </Form>
      ) : null}

      {step === 'count' && st ? (
        <>
          <p className="muted">
            {branchName || st.branchId} · {t(`inventory.stocktake.scope.${st.scope}` as TranslationKey)} ·{' '}
            <Badge tone={stocktakeTone(st.status)}>
              {t(`inventory.stocktake.status.${st.status}` as TranslationKey)}
            </Badge>
          </p>
          <div className="so-scroll-table">
            <Table>
              <THead>
                <TR>
                  <TH>{t('inventory.stocktake.col.product')}</TH>
                  <TH>{t('inventory.stocktake.col.expected')}</TH>
                  <TH>{t('inventory.stocktake.col.enterCount')}</TH>
                  <TH>{t('inventory.stocktake.col.variance')}</TH>
                </TR>
              </THead>
              <TBody>
                {st.lines.map((line) => {
                  const key = lineKey(line.productId, line.variantId);
                  const countedRaw =
                    counts[key] ??
                    (line.countedQty !== undefined ? String(line.countedQty) : '');
                  const variance = varianceOf(line.expectedQty, counts[key], line.countedQty);
                  return (
                    <TR key={key}>
                      <TD>
                        {line.productName}
                        {line.variantName ? (
                          <span className="muted"> — {line.variantName}</span>
                        ) : null}
                        <div className="muted">{line.productSku}</div>
                      </TD>
                      <TD>{line.expectedQty}</TD>
                      <TD>
                        <div className="inv-count-cell">
                          <input
                            className="field__input inv-count-input so-count-input"
                            type="number"
                            min={0}
                            step={1}
                            value={countedRaw}
                            onChange={(e) =>
                              setCounts((c) => ({ ...c, [key]: e.target.value }))
                            }
                            aria-label={t('inventory.stocktake.enterCountFor', {
                              name: line.productName,
                            })}
                          />
                          <input
                            className="field__input so-line-note"
                            value={lineNotes[key] ?? line.note ?? ''}
                            onChange={(e) =>
                              setLineNotes((n) => ({ ...n, [key]: e.target.value }))
                            }
                            placeholder={t('inventory.stocktake.lineNote')}
                            aria-label={t('inventory.stocktake.lineNoteFor', {
                              name: line.productName,
                            })}
                          />
                        </div>
                      </TD>
                      <TD>
                        {variance === null ? (
                          <Badge tone="warning">{t('stockOperations.counts.notCounted')}</Badge>
                        ) : variance === 0 ? (
                          <Badge tone="success">{t('stockOperations.counts.match')}</Badge>
                        ) : (
                          <Badge tone={variance > 0 ? 'info' : 'danger'}>
                            {variance > 0 ? `+${variance}` : variance}
                          </Badge>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
          <div className="so-dialog-actions">
            <Button variant="secondary" onClick={onBack} disabled={busy}>
              {t('stockOperations.back')}
            </Button>
            <Button variant="secondary" onClick={() => void saveProgress()} disabled={busy}>
              {t('stockOperations.counts.saveProgress')}
            </Button>
            <Button onClick={() => void review()} disabled={busy} loading={busy}>
              {t('stockOperations.counts.reviewContinue')}
            </Button>
          </div>
        </>
      ) : null}

      {step === 'review' && st ? (
        <>
          <Alert tone={diffCount > 0 ? 'warning' : 'success'}>
            {t('stockOperations.counts.reviewSummary', {
              total: st.lines.length,
              diff: diffCount,
            })}
          </Alert>
          {st.notes ? <Alert tone="info">{st.notes}</Alert> : null}
          <div className="so-scroll-table">
            <Table>
              <THead>
                <TR>
                  <TH>{t('inventory.stocktake.col.product')}</TH>
                  <TH>{t('inventory.stocktake.col.expected')}</TH>
                  <TH>{t('inventory.stocktake.col.counted')}</TH>
                  <TH>{t('inventory.stocktake.col.variance')}</TH>
                </TR>
              </THead>
              <TBody>
                {st.lines.map((line) => {
                  const key = lineKey(line.productId, line.variantId);
                  const countedRaw =
                    counts[key] ??
                    (line.countedQty !== undefined ? String(line.countedQty) : '');
                  const counted = countedRaw.trim() === '' ? undefined : Number(countedRaw);
                  const variance =
                    counted !== undefined && Number.isFinite(counted)
                      ? counted - line.expectedQty
                      : null;
                  return (
                    <TR key={key}>
                      <TD>
                        {line.productName}
                        {line.variantName ? (
                          <span className="muted"> — {line.variantName}</span>
                        ) : null}
                      </TD>
                      <TD>{line.expectedQty}</TD>
                      <TD>{counted ?? '—'}</TD>
                      <TD>
                        {variance === null ? (
                          '—'
                        ) : variance === 0 ? (
                          <Badge tone="success">{t('stockOperations.counts.match')}</Badge>
                        ) : (
                          <Badge tone={variance > 0 ? 'info' : 'danger'}>
                            {variance > 0 ? `+${variance}` : variance}
                          </Badge>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
          {!canApprove ? (
            <Alert tone="info">{t('stockOperations.counts.awaitingApproval')}</Alert>
          ) : null}
          <div className="so-dialog-actions">
            <Button variant="secondary" onClick={() => setStep('count')} disabled={busy}>
              {t('stockOperations.back')}
            </Button>
            {canApprove ? (
              <Button onClick={() => setConfirmOpen(true)} disabled={busy}>
                {t('inventory.stocktake.approve')}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {step === 'done' && st ? (
        <>
          <Alert tone={outcome === 'completed' || st.status === 'completed' ? 'success' : 'info'}>
            {outcome === 'completed' || st.status === 'completed'
              ? t('stockOperations.counts.completedBody', {
                  ref: st.number ?? st.id,
                })
              : st.status === 'pending_review'
                ? t('stockOperations.counts.pendingBody', { ref: st.number ?? st.id })
                : t(`inventory.stocktake.status.${st.status as StocktakeStatus}` as TranslationKey)}
          </Alert>
          {st.status === 'pending_review' && canApprove ? (
            <div className="so-dialog-actions">
              <Button onClick={() => setConfirmOpen(true)} disabled={busy}>
                {t('inventory.stocktake.approve')}
              </Button>
            </div>
          ) : null}
          <div className="so-dialog-actions">
            <Button variant="secondary" onClick={onBack}>
              {t('stockOperations.back')}
            </Button>
          </div>
        </>
      ) : null}

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('stockOperations.counts.confirmTitle')}
        size="sm"
      >
        <p>
          {t('stockOperations.counts.confirmBody', { count: diffCount })}
        </p>
        <div className="so-dialog-actions">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={busy}>
            {t('inventory.common.back')}
          </Button>
          <Button onClick={() => void confirmCount()} loading={busy}>
            {t('inventory.stocktake.approve')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/** Loads a stocktake by id for the wizard (existing sessions). */
function StockCountSession({
  stocktakeId,
  businessId,
  service,
  ...rest
}: {
  stocktakeId: string;
  businessId: string;
  service: InventoryService;
  branches: { branchId: string; branchName: string }[];
  defaultBranchId: string | null;
  canApprove: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const stocktake = useStocktake(service, businessId, stocktakeId);
  if (stocktake.status === 'loading' || stocktake.status === 'idle') {
    return <Skeleton height="16rem" />;
  }
  if (stocktake.status === 'error' || !stocktake.data) {
    return <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />;
  }
  return <StockCountWizard businessId={businessId} service={service} existing={stocktake.data} {...rest} />;
}

type PanelView = 'list' | 'wizard';

export function StockCountsPanel({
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

  const [view, setView] = useState<PanelView>(initialView === 'form' ? 'wizard' : 'list');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);

  const profile = useBusinessProfile(businessId);
  const stocktakes = useStocktakes(service, businessId);

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const items = stocktakes.data ?? [];

  const openWizard = (id: string | null) => {
    setSessionId(id);
    setFresh(id === null);
    setView('wizard');
  };

  const close = () => {
    setView(initialView === 'form' ? 'wizard' : 'list');
    setSessionId(null);
    onClose();
  };

  const wizardProps = {
    businessId: businessId ?? '',
    branches: profile.data?.branches ?? [],
    defaultBranchId: workspace.activeBranchId,
    service,
    canApprove,
    onBack: () => {
      setView('list');
      setSessionId(null);
      stocktakes.refresh();
    },
    onChanged: () => stocktakes.refresh(),
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={
        view === 'wizard'
          ? t('stockOperations.counts.detailTitle')
          : t('stockOperations.counts.historyTitle')
      }
      description={view === 'list' ? t('inventory.stocktake.subtitle') : undefined}
      size="xl"
    >
      {view === 'list' ? (
        <>
          {canPhysical && businessId ? (
            <div className="so-panel-toolbar">
              <span />
              <Button onClick={() => openWizard(null)} disabled={!profile.data}>
                {t('stockOperations.counts.new')}
              </Button>
            </div>
          ) : null}
          {stocktakes.status === 'loading' || stocktakes.status === 'idle' ? (
            <Skeleton height="16rem" />
          ) : stocktakes.status === 'error' ? (
            <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
          ) : items.length === 0 ? (
            <EmptyState
              title={t('inventory.stocktake.empty')}
              description={t('inventory.stocktake.emptyHint')}
            />
          ) : (
            <div className="so-scroll-table">
              <Table>
                <THead>
                  <TR>
                    <TH>{t('inventory.stocktake.col.id')}</TH>
                    <TH>{t('inventory.stocktake.col.branch')}</TH>
                    <TH>{t('inventory.stocktake.col.scope')}</TH>
                    <TH>{t('inventory.stocktake.col.lines')}</TH>
                    <TH>{t('inventory.stocktake.col.status')}</TH>
                    <TH>{t('inventory.stocktake.col.created')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {items.map((st) => (
                    <TR
                      key={st.id}
                      className="inv-row-click"
                      onClick={() => openWizard(st.id)}
                    >
                      <TD>{st.number ?? st.id}</TD>
                      <TD>{branchName(st.branchId)}</TD>
                      <TD>{t(`inventory.stocktake.scope.${st.scope}` as TranslationKey)}</TD>
                      <TD>{st.lines.length}</TD>
                      <TD>
                        <Badge tone={stocktakeTone(st.status)}>
                          {t(`inventory.stocktake.status.${st.status}` as TranslationKey)}
                        </Badge>
                      </TD>
                      <TD>{new Date(st.createdAt).toLocaleDateString()}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </>
      ) : null}

      {view === 'wizard' && businessId && profile.data ? (
        fresh ? (
          <StockCountWizard {...wizardProps} existing={null} />
        ) : sessionId ? (
          <StockCountSession stocktakeId={sessionId} {...wizardProps} />
        ) : null
      ) : null}
    </Dialog>
  );
}

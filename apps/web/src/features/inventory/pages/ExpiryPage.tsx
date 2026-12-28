import { useState } from 'react';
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
  useExpiryReports,
  useInventoryService,
} from '../hooks/use-inventory';
import { filterExpiryReports } from '../lib/expiry-view';
import type { ExpiryReport, ExpiryReportStatus } from '../api/inventory.types';
import { DemoInventoryError } from '../api/demo-inventory.service';
import type { Product } from '../../catalog/api/catalog.types';

export function expiryTone(status: ExpiryReportStatus) {
  switch (status) {
    case 'quarantined':
      return 'danger' as const;
    case 'reported':
    case 'verified':
      return 'warning' as const;
    case 'released':
      return 'info' as const;
    case 'disposed':
      return 'neutral' as const;
    default:
      return 'neutral' as const;
  }
}

function ReportDialog({
  businessId,
  branches,
  defaultBranchId,
  products,
  onClose,
  onCreated,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultBranchId: string | null;
  products: Product[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const ctx = useInventoryService();
  const { push } = useToast();
  const pharmacyProducts = products.filter((p) => p.industry === 'pharmacy');
  const [branchId, setBranchId] = useState(defaultBranchId ?? branches[0]?.branchId ?? '');
  const [productKey, setProductKey] = useState(''); // "productId" or "productId|variantId"
  const [batchLabel, setBatchLabel] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options = pharmacyProducts.flatMap((p) =>
    p.variants.length > 0
      ? p.variants.map((v) => ({
          value: `${p.id}|${v.id}`,
          label: `${p.name} — ${v.name} (${v.sku})`,
        }))
      : [{ value: p.id, label: `${p.name} (${p.sku})` }],
  );

  const submit = async () => {
    setError(null);
    const [productId, variantId] = productKey.split('|');
    const reportedQty = Number(qty);
    if (!productKey || !Number.isInteger(reportedQty) || reportedQty <= 0) {
      setError(t('inventory.expiry.error.fields'));
      return;
    }
    setBusy(true);
    try {
      await ctx.service.reportExpiry(businessId, {
        branchId,
        productId: productId!,
        variantId: variantId || undefined,
        batchLabel: batchLabel.trim() || undefined,
        expiryDate: expiryDate || undefined,
        reportedQty,
        reason: reason.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      push(t('inventory.expiry.toast.reported'), 'success');
      onCreated();
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="md"
      onClose={onClose}
      title={t('inventory.expiry.reportTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy} loading={busy}>
            {t('inventory.expiry.submitReport')}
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
            <SearchableSelect
              label={t('inventory.expiry.product')}
              value={productKey}
              onChange={setProductKey}
              placeholder={t('inventory.transfer.pickProduct')}
              options={options}
              required
            />
          </FormGrid>
          <FormGrid columns={2}>
            <TextField
              label={t('inventory.expiry.batch')}
              value={batchLabel}
              onChange={(e) => setBatchLabel(e.target.value)}
            />
            <TextField
              label={t('inventory.expiry.expiryDate')}
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
            />
          </FormGrid>
          <FormGrid columns={2}>
            <TextField
              label={t('inventory.expiry.qty')}
              type="number"
              min={1}
              step={1}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              required
            />
            <TextField
              label={t('inventory.expiry.reason')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FormGrid>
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

/**
 * Pharmacy expiry & quarantine — report → verify → quarantine → release or
 * dispose. Quarantined units are removed from sellable stock by the service.
 */
export function ExpiryPage({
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
  const reports = useExpiryReports(service, businessId);
  const products = useActiveProducts(businessId);
  const { push } = useToast();
  const [reporting, setReporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmResolve, setConfirmResolve] = useState<{
    id: string;
    outcome: 'released' | 'disposed';
  } | null>(null);

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const act = async (id: string, fn: () => Promise<unknown>, okKey: string) => {
    if (!businessId) return;
    setBusyId(id);
    setError(null);
    try {
      await fn();
      push(t(okKey as TranslationKey), 'success');
      reports.refresh();
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
    } finally {
      setBusyId(null);
      setConfirmResolve(null);
    }
  };

  const [statusFilter, setStatusFilter] = useState('open');
  const [branchFilter, setBranchFilter] = useState('current');
  const [search, setSearch] = useState('');
  const branch = branchFilter === 'current' ? workspace.activeBranchId : branchFilter;
  const items = filterExpiryReports(reports.data ?? [], branch, statusFilter, search);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.expiry.title')}</h1>
          <p className="page-header__sub">{t('inventory.expiry.subtitle')}</p>
        </div>
        {ctx.canPhysical && businessId ? (
          <Button onClick={() => setReporting(true)}>{t('inventory.expiry.reportNew')}</Button>
        ) : null}
      </header>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <Card>
        <div className="inv-filters">
          <TextField
            label={t('inventory.expiry.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <SelectField
            label={t('inventory.expiry.col.branch')}
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            options={[
              ...(workspace.activeBranchId
                ? [{ value: 'current', label: t('sales.activeBranch') }]
                : []),
              { value: '', label: t('inventory.stock.allBranches') },
            ]}
          />
          <SelectField
            label={t('inventory.expiry.col.status')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'open', label: t('inventory.expiry.open') },
              { value: 'all', label: t('inventory.expiry.all') },
              ...(['reported', 'verified', 'quarantined', 'released', 'disposed'] as const).map(
                (status) => ({
                  value: status,
                  label: t(`inventory.expiry.status.${status}`),
                }),
              ),
            ]}
          />
        </div>
        {reports.status === 'loading' || reports.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : reports.status === 'error' ? (
          <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t(
              (reports.data ?? []).length ? 'inventory.expiry.noMatches' : 'inventory.expiry.empty',
            )}
            description={(reports.data ?? []).length ? '' : t('inventory.expiry.emptyHint')}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('inventory.expiry.col.product')}</TH>
                <TH>{t('inventory.expiry.col.batch')}</TH>
                <TH>{t('inventory.expiry.col.expiry')}</TH>
                <TH>{t('inventory.expiry.col.branch')}</TH>
                <TH>{t('inventory.expiry.col.reported')}</TH>
                <TH>{t('inventory.expiry.col.quarantined')}</TH>
                <TH>{t('inventory.expiry.col.status')}</TH>
                <TH>{t('inventory.expiry.col.actions')}</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((r: ExpiryReport) => (
                <TR key={r.id}>
                  <TD>
                    {r.productName}
                    {r.variantName ? <span className="muted"> — {r.variantName}</span> : null}
                    <div className="muted">{r.productSku}</div>
                  </TD>
                  <TD>{r.batchLabel ?? '—'}</TD>
                  <TD>{r.expiryDate ?? '—'}</TD>
                  <TD>{branchName(r.branchId)}</TD>
                  <TD>{r.reportedQty}</TD>
                  <TD>{r.quarantinedQty}</TD>
                  <TD>
                    <Badge tone={expiryTone(r.status)}>
                      {t(`inventory.expiry.status.${r.status}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>
                    <div className="inv-row-actions">
                      {r.status === 'reported' && ctx.canPhysical ? (
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          disabled={busyId === r.id}
                          onClick={() =>
                            void act(
                              r.id,
                              () => service.verifyExpiry(businessId!, r.id),
                              'inventory.expiry.toast.verified',
                            )
                          }
                        >
                          {t('inventory.expiry.verify')}
                        </Button>
                      ) : null}
                      {r.status === 'verified' && ctx.canPhysical ? (
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          disabled={busyId === r.id}
                          onClick={() =>
                            void act(
                              r.id,
                              () => service.quarantineExpiry(businessId!, r.id),
                              'inventory.expiry.toast.quarantined',
                            )
                          }
                        >
                          {t('inventory.expiry.quarantine')}
                        </Button>
                      ) : null}
                      {r.status === 'quarantined' && ctx.canPhysical ? (
                        <>
                          <Button
                            variant="secondary"
                            className="btn--sm"
                            disabled={busyId === r.id}
                            onClick={() => setConfirmResolve({ id: r.id, outcome: 'released' })}
                          >
                            {t('inventory.expiry.release')}
                          </Button>
                          <Button
                            variant="danger"
                            className="btn--sm"
                            disabled={busyId === r.id}
                            onClick={() => setConfirmResolve({ id: r.id, outcome: 'disposed' })}
                          >
                            {t('inventory.expiry.dispose')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {reporting && businessId && profile.data && products.data ? (
        <ReportDialog
          businessId={businessId}
          branches={profile.data.branches}
          defaultBranchId={workspace.activeBranchId}
          products={products.data}
          onClose={() => setReporting(false)}
          onCreated={() => {
            setReporting(false);
            reports.refresh();
          }}
        />
      ) : null}

      <Dialog
        open={confirmResolve !== null}
        onClose={() => setConfirmResolve(null)}
        title={t(
          `inventory.expiry.confirm.${confirmResolve?.outcome ?? 'released'}` as TranslationKey,
        )}
      >
        <p>
          {t(
            `inventory.expiry.confirmBody.${confirmResolve?.outcome ?? 'released'}` as TranslationKey,
          )}
        </p>
        <div className="dialog__actions">
          <Button variant="secondary" onClick={() => setConfirmResolve(null)}>
            {t('inventory.common.back')}
          </Button>
          <Button
            variant={confirmResolve?.outcome === 'disposed' ? 'danger' : 'primary'}
            disabled={busyId !== null}
            onClick={() => {
              if (!confirmResolve || !businessId) return;
              void act(
                confirmResolve.id,
                () => service.resolveExpiry(businessId, confirmResolve.id, confirmResolve.outcome),
                confirmResolve.outcome === 'released'
                  ? 'inventory.expiry.toast.released'
                  : 'inventory.expiry.toast.disposed',
              );
            }}
          >
            {t(
              `inventory.expiry.action.${confirmResolve?.outcome ?? 'released'}` as TranslationKey,
            )}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

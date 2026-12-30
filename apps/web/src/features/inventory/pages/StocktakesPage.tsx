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
import { useBusinessProfile, useInventoryService, useStocktakes } from '../hooks/use-inventory';
import type { Stocktake, StocktakeStatus } from '../api/inventory.types';
import { DemoInventoryError } from '../api/demo-inventory.service';

export function stocktakeTone(status: StocktakeStatus) {
  switch (status) {
    case 'completed':
      return 'success' as const;
    case 'pending_review':
      return 'warning' as const;
    case 'in_progress':
      return 'info' as const;
    case 'cancelled':
      return 'neutral' as const;
    default:
      return 'neutral' as const;
  }
}

/** New-stocktake dialog — branch + optional notes; lines snapshot all stock. */
function NewStocktakeDialog({
  businessId,
  branches,
  defaultBranchId,
  onClose,
  onCreated,
}: {
  businessId: string;
  branches: { branchId: string; branchName: string }[];
  defaultBranchId: string | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { t } = useTranslation();
  const ctx = useInventoryService();
  const { push } = useToast();
  const [branchId, setBranchId] = useState(defaultBranchId ?? branches[0]?.branchId ?? '');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!branchId) return;
    setBusy(true);
    setError(null);
    try {
      const st = await ctx.service.createStocktake(businessId, {
        branchId,
        notes: notes.trim() || undefined,
      });
      push(t('inventory.stocktake.toast.created'), 'success');
      onCreated(st.id);
    } catch (e) {
      setError(e instanceof DemoInventoryError ? e.message : t('inventory.error.body'));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      preventClose={busy}
      title={t('inventory.stocktake.newTitle')}
      description={t('inventory.stocktake.newHint')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('inventory.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy || !branchId} loading={busy}>
            {t('inventory.stocktake.create')}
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
      </Form>
    </Dialog>
  );
}

/** Physical stocktake list — draft → in progress → review → completed.
 *  `embedded` renders inside a combined section (no page header). */
export function StocktakesPage({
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

  const profile = useBusinessProfile(businessId);
  const stocktakes = useStocktakes(service, businessId);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  const branchName = (id: string) =>
    profile.data?.branches.find((b) => b.branchId === id)?.branchName ?? id;

  const items = stocktakes.data ?? [];

  return (
    <div className="page-stack">
      {embedded ? (
        ctx.canPhysical && businessId ? (
          <div className="inv-section-bar">
            <Button onClick={() => setCreating(true)}>{t('inventory.stocktake.new')}</Button>
          </div>
        ) : null
      ) : (
        <header className="page-header">
          <div>
            <h1>{t('inventory.stocktake.title')}</h1>
            <p className="page-header__sub">{t('inventory.stocktake.subtitle')}</p>
          </div>
          {ctx.canPhysical && businessId ? (
            <Button onClick={() => setCreating(true)}>{t('inventory.stocktake.new')}</Button>
          ) : null}
        </header>
      )}

      <Card>
        {stocktakes.status === 'loading' || stocktakes.status === 'idle' ? (
          <Skeleton height="20rem" />
        ) : stocktakes.status === 'error' ? (
          <EmptyState title={t('inventory.error.title')} description={t('inventory.error.body')} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t('inventory.stocktake.empty')}
            description={t('inventory.stocktake.emptyHint')}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('inventory.stocktake.col.id')}</TH>
                <TH>{t('inventory.stocktake.col.branch')}</TH>
                <TH>{t('inventory.stocktake.col.scope')}</TH>
                <TH>{t('inventory.stocktake.col.lines')}</TH>
                <TH>{t('inventory.stocktake.col.status')}</TH>
                <TH>{t('inventory.stocktake.col.created')}</TH>
                <TH>{t('inventory.stocktake.col.by')}</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((st: Stocktake) => (
                <TR
                  key={st.id}
                  className="inv-row-click"
                  onClick={() => navigate(`/app/inventory/stocktakes/${st.id}`)}
                >
                  <TD>
                    <Link to={`/app/inventory/stocktakes/${st.id}`}>{st.id}</Link>
                  </TD>
                  <TD>{branchName(st.branchId)}</TD>
                  <TD>{t(`inventory.stocktake.scope.${st.scope}` as TranslationKey)}</TD>
                  <TD>{st.lines.length}</TD>
                  <TD>
                    <Badge tone={stocktakeTone(st.status)}>
                      {t(`inventory.stocktake.status.${st.status}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>{new Date(st.createdAt).toLocaleDateString()}</TD>
                  <TD>{st.createdBy}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {creating && businessId && profile.data ? (
        <NewStocktakeDialog
          businessId={businessId}
          branches={profile.data.branches}
          defaultBranchId={workspace.activeBranchId}
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            navigate(`/app/inventory/stocktakes/${id}`);
          }}
        />
      ) : null}
    </div>
  );
}

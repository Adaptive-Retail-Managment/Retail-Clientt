import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Button,
  Card,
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
import { formatETB } from '../../dashboard/lib/format';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useBusinessProfile } from '../../inventory/hooks/use-inventory';
import { usePurchasingService, useSupplier, useSupplierOrders } from '../hooks/use-purchasing';
import { DemoPurchasingError } from '../api/demo-purchasing.service';
import type { Supplier } from '../api/purchasing.types';
import { orderTone } from './PurchasingOverviewPage';
import { SupplierFormDialog } from './SuppliersPage';

function industryLabel(t: (k: TranslationKey) => string, id: string) {
  return t(`onboarding.industry.${id}.name` as TranslationKey);
}

/** Supplier profile — contact details, status, industries and order history. */
export function SupplierDetailPage() {
  const { t } = useTranslation();
  const { supplierId } = useParams<{ supplierId: string }>();
  const { workspace } = useWorkspace();
  const ctx = usePurchasingService();
  const { push } = useToast();
  const businessId = workspace.activeBusinessId;

  const supplier = useSupplier(ctx.service, businessId, supplierId ?? null);
  const orders = useSupplierOrders(ctx.service, businessId, supplierId ?? null);
  const profile = useBusinessProfile(businessId);
  const [editing, setEditing] = useState<Supplier | null>(null);

  if (supplier.status === 'loading' || supplier.status === 'idle') {
    return <Skeleton height="30rem" />;
  }
  if (supplier.status === 'error' || !supplier.data || !businessId) {
    return (
      <div className="page-stack">
        <EmptyState title={t('purchasing.supplier.notFound')} description="" />
      </div>
    );
  }

  const s = supplier.data;

  const toggleStatus = async () => {
    try {
      await ctx.service.setSupplierStatus(
        businessId,
        s.id,
        s.status === 'active' ? 'inactive' : 'active',
      );
      push(t('purchasing.supplier.toast.status'), 'success');
      supplier.refresh();
    } catch (e) {
      push(e instanceof DemoPurchasingError ? e.message : t('purchasing.common.error'), 'error');
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>
            {s.name}{' '}
            <Badge tone={s.status === 'active' ? 'success' : 'neutral'}>
              {t(`purchasing.suppliers.status.${s.status}` as TranslationKey)}
            </Badge>
          </h1>
          <p className="page-header__sub">{t('purchasing.supplier.profileTitle')}</p>
        </div>
        {ctx.canManageSuppliers ? (
          <div className="inv-actions">
            <Button variant="secondary" onClick={() => setEditing(s)}>
              {t('purchasing.common.edit')}
            </Button>
            <Button variant="ghost" onClick={() => void toggleStatus()}>
              {s.status === 'active'
                ? t('purchasing.supplier.deactivate')
                : t('purchasing.supplier.activate')}
            </Button>
          </div>
        ) : null}
      </header>

      <div className="purchasing-detail-grid">
        <Card>
          <h2 className="inv-card-title">{t('purchasing.supplier.profileTitle')}</h2>
          <dl className="inv-detail-list">
            <div className="inv-detail-row">
              <dt>{t('purchasing.supplier.contactPerson')}</dt>
              <dd>{s.contactPerson ?? '—'}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.supplier.phone')}</dt>
              <dd>{s.phone ?? '—'}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.supplier.email')}</dt>
              <dd>{s.email ?? '—'}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.supplier.address')}</dt>
              <dd>{s.address ?? '—'}</dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.supplier.industries')}</dt>
              <dd>
                {s.industries.length
                  ? s.industries.map((i) => industryLabel(t, i)).join(', ')
                  : '—'}
              </dd>
            </div>
            <div className="inv-detail-row">
              <dt>{t('purchasing.supplier.paymentTerms')}</dt>
              <dd>{s.paymentTerms ?? '—'}</dd>
            </div>
            {s.notes ? (
              <div className="inv-detail-row">
                <dt>{t('purchasing.supplier.notes')}</dt>
                <dd>{s.notes}</dd>
              </div>
            ) : null}
          </dl>
        </Card>
      </div>

      <Card>
        <h2 className="inv-card-title">{t('purchasing.supplier.historyTitle')}</h2>
        {orders.status === 'loading' || orders.status === 'idle' ? (
          <Skeleton height="8rem" />
        ) : !orders.data?.length ? (
          <p className="muted">{t('purchasing.supplier.noOrders')}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t('purchasing.orders.col.poNumber')}</TH>
                <TH>{t('purchasing.orders.col.branch')}</TH>
                <TH>{t('purchasing.orders.col.status')}</TH>
                <TH>{t('purchasing.orders.col.expected')}</TH>
                <TH>{t('purchasing.orders.col.total')}</TH>
                <TH>{t('purchasing.orders.col.created')}</TH>
              </TR>
            </THead>
            <TBody>
              {orders.data.map((o) => (
                <TR key={o.id}>
                  <TD>
                    <Link to={`/app/purchasing/orders/${o.id}`}>{o.poNumber}</Link>
                  </TD>
                  <TD>
                    {profile.data?.branches.find((b) => b.branchId === o.branchId)?.branchName ??
                      o.branchId}
                  </TD>
                  <TD>
                    <Badge tone={orderTone(o.status)}>
                      {t(`purchasing.orders.status.${o.status}` as TranslationKey)}
                    </Badge>
                  </TD>
                  <TD>{o.expectedDeliveryDate ?? '—'}</TD>
                  <TD>{formatETB(o.total)}</TD>
                  <TD>{new Date(o.createdAt).toLocaleDateString()}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {editing && businessId ? (
        <SupplierFormDialog
          businessId={businessId}
          supplier={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            supplier.refresh();
            orders.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useExpiryReports, useInventoryService } from '../../inventory/hooks/use-inventory';
import type { BusinessProfile } from '../api/business-context.service';
import { DashboardSection } from './SummaryCard';

/** Show recorded expiry reports for the active pharmacy branch. */
export function PharmacyExpiryOverview({ profile }: { profile: BusinessProfile }) {
  const { t } = useTranslation();
  const { service, businessId, branchId, canPhysical } = useInventoryService();
  const { status, data, refresh } = useExpiryReports(
    canPhysical && branchId === profile.branchId ? service : null,
    canPhysical ? businessId : null,
  );
  if (!canPhysical || !branchId || branchId !== profile.branchId) return null;
  const today = new Date().toISOString().slice(0, 10);
  const until = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const upcoming = (data ?? [])
    .filter(
      (r) =>
        r.branchId === branchId &&
        ((r.expiryDate &&
          r.expiryDate.slice(0, 10) <= until &&
          (r.status === 'reported' || r.status === 'verified')) ||
          r.status === 'quarantined'),
    )
    .sort((a, b) => (a.expiryDate ?? '').localeCompare(b.expiryDate ?? ''));

  return (
    <DashboardSection titleKey="inventory.expiry.title">
      <p className="dashboard-section__subtitle">{t('inventory.expiry.subtitle')}</p>
      {status === 'loading' || status === 'idle' ? (
        <p role="status">{t('dashboard.loading')}</p>
      ) : status === 'error' ? (
        <button type="button" className="btn btn--secondary" onClick={refresh}>
          {t('dashboard.error.retry')}
        </button>
      ) : upcoming.length === 0 ? (
        <p>{t('inventory.expiry.empty')}</p>
      ) : (
        <ul className="low-stock-list">
          {upcoming.slice(0, 5).map((r) => (
            <li key={r.id}>
              <Link to="/app/inventory/expiry">{r.productName}</Link>
              <span>
                {t(`inventory.expiry.status.${r.status}` as Parameters<typeof t>[0])} ?{' '}
                {r.expiryDate?.slice(0, 10)}{' '}
                {r.expiryDate && r.expiryDate.slice(0, 10) < today
                  ? t('dashboard.grocery.expired')
                  : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link to="/app/inventory/expiry" className="attention-view-all">
        {t('inventory.expiry.title')}
      </Link>
    </DashboardSection>
  );
}

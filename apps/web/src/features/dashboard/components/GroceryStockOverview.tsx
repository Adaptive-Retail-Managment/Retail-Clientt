import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { useTranslation } from '../../../lib/i18n/i18n';
import { legacyPerishable } from '../../catalog/api/grocery-form';
import { getCatalogService } from '../../../lib/service-factories';
import type { BusinessProfile } from '../api/business-context.service';
import { DashboardSection } from './SummaryCard';

type Row = { id: string; name: string; available: number };

export function GroceryStockOverview({ profile }: { profile: BusinessProfile }) {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const canRead = can('catalog.view') || can('catalog.manage');
  const { businessId, branchId } = profile;
  const [state, setState] = useState<{ status: 'loading' | 'error' | 'ready'; rows: Row[] }>({
    status: 'loading',
    rows: [],
  });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!canRead || !branchId) return;
    let cancelled = false;
    setState({ status: 'loading', rows: [] });
    const load = async () => {
      const service = getCatalogService();
      const rows: Row[] = [];
      let page = 1;
      let total = 1;
      while (!cancelled && (page - 1) * 50 < total) {
        const result = await service.listProducts(businessId, {
          status: 'active',
          page,
          pageSize: 50,
        });
        total = result.total;
        for (const p of result.items) {
          if (
            p.industry !== 'grocery' ||
            !(p.isPerishable ?? legacyPerishable(String(p.attributes?.perishable ?? '')))
          )
            continue;
          const balances = p.variants.length
            ? p.variants.filter((v) => v.status === 'active').flatMap((v) => v.stockByBranch)
            : p.stockByBranch;
          const branch = balances.filter((b) => b.branchId === branchId);
          if (!branch.length) continue;
          const available = branch.reduce(
            (sum, b) => sum + Math.max(0, b.onHand - (b.reserved ?? 0)),
            0,
          );
          if (available <= (p.reorderLevel ?? 5)) rows.push({ id: p.id, name: p.name, available });
        }
        if (!result.items.length) break;
        page++;
      }
      if (!cancelled)
        setState({
          status: 'ready',
          rows: rows.sort((a, b) => a.available - b.available).slice(0, 5),
        });
    };
    void load().catch(() => {
      if (!cancelled) setState({ status: 'error', rows: [] });
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, branchId, canRead, retry]);

  if (!canRead || !branchId) return null;
  return (
    <DashboardSection titleKey="dashboard.grocery.stockTitle">
      <p className="dashboard-section__subtitle">{t('dashboard.grocery.stockHint')}</p>
      {state.status === 'loading' ? (
        <p role="status">{t('dashboard.loading')}</p>
      ) : state.status === 'error' ? (
        <button type="button" className="btn btn--secondary" onClick={() => setRetry((n) => n + 1)}>
          {t('dashboard.error.retry')}
        </button>
      ) : !state.rows.length ? (
        <p>{t('dashboard.grocery.stockEmpty')}</p>
      ) : (
        <ul className="low-stock-list">
          {state.rows.map((row) => (
            <li key={row.id}>
              <Link to={`/app/products/${encodeURIComponent(row.id)}`}>{row.name}</Link>
              <strong>{row.available}</strong>
            </li>
          ))}
        </ul>
      )}
      <Link to="/app/inventory/stock" className="attention-view-all">
        {t('dashboard.grocery.stockLink')}
      </Link>
    </DashboardSection>
  );
}

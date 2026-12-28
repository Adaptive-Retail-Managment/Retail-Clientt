import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { getCatalogService } from '../../../lib/service-factories';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import type { BusinessProfile } from '../api/business-context.service';
import { DashboardSection } from './SummaryCard';

interface StockRow {
  name: string;
  units: number;
}

export function CosmeticsStockOverview({ profile }: { profile: BusinessProfile }) {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const canRead = can('catalog.view') || can('catalog.manage');
  const [result, setResult] = useState<{
    status: 'loading' | 'error' | 'ready';
    brands: StockRow[];
    shades: StockRow[];
  }>({ status: 'loading', brands: [], shades: [] });
  const [retry, setRetry] = useState(0);
  const { businessId, branchId } = profile;

  useEffect(() => {
    if (!canRead || !branchId) return;
    let cancelled = false;
    setResult({ status: 'loading', brands: [], shades: [] });
    void getCatalogService()
      .listProducts(businessId, { status: 'active', page: 1, pageSize: 50 })
      .then((page) => {
        const brands = new Map<string, number>();
        const shades = new Map<string, number>();
        for (const product of page.items) {
          if (product.industry !== 'cosmetics' || product.status !== 'active') continue;
          for (const variant of product.variants) {
            if (variant.status !== 'active') continue;
            const balance = variant.stockByBranch.find((b) => b.branchId === branchId);
            if (!balance) continue;
            const units = Math.max(0, balance.onHand - (balance.reserved ?? 0));
            const brand = product.brand?.trim();
            const shade =
              variant.attributes?.shade?.trim() || product.attributes?.shade?.toString().trim();
            if (brand) brands.set(brand, (brands.get(brand) ?? 0) + units);
            if (shade) shades.set(shade, (shades.get(shade) ?? 0) + units);
          }
        }
        const rank = (map: Map<string, number>) =>
          [...map]
            .map(([name, units]) => ({ name, units }))
            .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name))
            .slice(0, 5);
        if (!cancelled) setResult({ status: 'ready', brands: rank(brands), shades: rank(shades) });
      })
      .catch(() => {
        if (!cancelled) setResult({ status: 'error', brands: [], shades: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, branchId, canRead, retry]);

  if (!canRead || !branchId) return null;
  return (
    <DashboardSection titleKey="dashboard.cosmetics.title">
      <p className="dashboard-section__subtitle">{t('dashboard.cosmetics.scope')}</p>
      {result.status === 'loading' ? (
        <p role="status">{t('dashboard.loading')}</p>
      ) : result.status === 'error' ? (
        <button type="button" className="btn btn--secondary" onClick={() => setRetry((n) => n + 1)}>
          {t('dashboard.error.retry')}
        </button>
      ) : (
        <div className="fashion-stock-grid">
          {(
            [
              ['catalog.form.brand', result.brands],
              ['catalog.industry.shade', result.shades],
            ] as const
          ).map(([label, rows]) => (
            <div key={label}>
              <h3>{t(label)}</h3>
              {rows.length ? (
                <ul className="low-stock-list">
                  {rows.map((row) => (
                    <li key={row.name}>
                      <span>{row.name}</span>
                      <strong>{row.units}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{t('dashboard.cosmetics.empty')}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </DashboardSection>
  );
}

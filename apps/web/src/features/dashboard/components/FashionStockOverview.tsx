import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { useTranslation } from '../../../lib/i18n/i18n';
import { getCatalogService } from '../../../lib/service-factories';
import type { BusinessProfile } from '../api/business-context.service';
import { summarizeFashionStock, type FashionStock } from '../lib/fashion-stock';
import { DashboardSection } from './SummaryCard';

export function FashionStockOverview({ profile }: { profile: BusinessProfile }) {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const canRead = can('catalog.view') || can('catalog.manage');
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; stock: FashionStock }
  >({ status: 'loading' });
  const [retry, setRetry] = useState(0);
  const { businessId, branchId } = profile;

  useEffect(() => {
    if (!canRead || !branchId) return;
    let cancelled = false;
    setState({ status: 'loading' });
    const load = async () => {
      const service = getCatalogService();
      const products = [] as Awaited<ReturnType<typeof service.listProducts>>['items'];
      let page = 1;
      while (!cancelled) {
        const result = await service.listProducts(businessId, {
          status: 'active',
          page,
          pageSize: 50,
        });
        products.push(...result.items);
        if (!result.items.length || products.length >= result.total) break;
        page++;
      }
      if (!cancelled)
        setState({ status: 'ready', stock: summarizeFashionStock(products, branchId) });
    };
    void load().catch(() => {
      if (!cancelled) setState({ status: 'error' });
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, branchId, canRead, retry]);

  if (!canRead || !branchId) return null;

  return (
    <DashboardSection titleKey="dashboard.fashion.title">
      <p className="dashboard-section__subtitle">{t('dashboard.fashion.scope')}</p>
      {state.status === 'loading' ? (
        <p role="status">{t('dashboard.loading')}</p>
      ) : state.status === 'error' ? (
        <div>
          <p>{t('dashboard.fashion.error')}</p>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => setRetry((n) => n + 1)}
          >
            {t('dashboard.error.retry')}
          </button>
        </div>
      ) : state.stock.trackedVariants === 0 ? (
        <p>{t('dashboard.fashion.empty')}</p>
      ) : (
        <>
          <div className="fashion-stock-grid">
            {(
              [
                ['catalog.industry.size', state.stock.sizes],
                ['catalog.industry.color', state.stock.colors],
              ] as const
            ).map(([label, rows]) => (
              <div key={label}>
                <h3>{t(label)}</h3>
                {rows.length ? (
                  <ul className="low-stock-list">
                    {rows.slice(0, 5).map((row) => (
                      <li key={row.name}>
                        <span>{row.name}</span>
                        <strong>{row.available}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t('dashboard.fashion.noAttributes')}</p>
                )}
              </div>
            ))}
          </div>
          {state.stock.lowStock.length > 0 ? (
            <>
              <h3>{t('dashboard.summary.lowStock')}</h3>
              <ul className="low-stock-list">
                {state.stock.lowStock.slice(0, 5).map((row) => (
                  <li key={`${row.productId}-${row.variantId}`}>
                    <Link to={`/app/products/${encodeURIComponent(row.productId)}`}>
                      {row.name} · {row.variantName}
                    </Link>
                    <strong>{row.available}</strong>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </DashboardSection>
  );
}

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Skeleton } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import type { BusinessContextService } from '../api/business-context.service';
import { defaultBusinessContextService } from '../api/mock-business-context.service';
import { apiBusinessContextService } from '../api/api-business-context.service';
import { getServiceMode } from '../../../lib/service-mode';
import type { DashboardService } from '../api/dashboard.service';
import { useDashboard } from '../hooks/use-dashboard';
import { useDashboardService } from '../hooks/use-dashboard-service';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { formatETB } from '../lib/format';
import { intlTagFor } from '../../../lib/format';
import { DashboardSection, SummaryCard } from '../components/SummaryCard';
import { SaleRecordRow } from '../components/SaleRecordRow';
import { TodaySalesViewer } from '../components/TodaySalesViewer';
import { CatalogueViewer } from '../components/CatalogueViewer';
import { StockStatusViewer } from '../components/StockStatusViewer';
import { RecentSalesViewer } from '../components/RecentSalesViewer';
import { AttentionViewer, type AttentionEntry } from '../components/AttentionViewer';
import { AlertTriangle, ArrowRight, Banknote, Package, XCircle } from 'lucide-react';
import '../dashboard.css';

interface DashboardPageProps {
  /** Injectable services — tests pass failing/empty mocks. */
  businessContext?: BusinessContextService;
  dashboard?: DashboardService;
}

const SALES_HISTORY_URL = '/app/sales';

type ViewerKind = 'today' | 'products' | 'low-stock' | 'out-of-stock' | 'recent' | 'attention';

/** First-load placeholder — fixed geometry so nothing shifts on arrival. */
function DashboardSkeleton() {
  return (
    <main className="dashboard-page" aria-busy="true">
      <header className="dashboard-header">
        <Skeleton width="12rem" height="0.9rem" />
        <Skeleton width="16rem" height="1.6rem" />
        <Skeleton width="20rem" height="0.9rem" />
      </header>
      <section className="summary-grid" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <article key={i} className="ui-card summary-card">
            <Skeleton width="44px" height="44px" />
            <div className="summary-card__body">
              <Skeleton width="7rem" height="0.85rem" />
              <Skeleton width="4rem" height="1.35rem" />
            </div>
          </article>
        ))}
      </section>
      <div className="dashboard-columns">
        <section className="ui-card dashboard-section">
          <Skeleton width="8rem" height="1.05rem" />
          <Skeleton lines={4} height="2.4rem" />
        </section>
        <section className="ui-card dashboard-section">
          <Skeleton width="8rem" height="1.05rem" />
          <Skeleton lines={3} height="2.4rem" />
        </section>
      </div>
    </main>
  );
}

export function DashboardPage({ businessContext, dashboard }: DashboardPageProps) {
  const { t, locale } = useTranslation();
  // Mode-aware default: api mode resolves real business contexts from the
  // API; demo mode keeps the seeded profile registry. Explicit props still
  // win for tests.
  const contextService =
    businessContext ??
    (getServiceMode() === 'api' ? apiBusinessContextService : defaultBusinessContextService);
  const { role } = useActivePermissions();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  // Live service aggregates real demo data; injectable prop still wins for tests.
  const liveDashboard = useDashboardService();
  const dashboardService = dashboard ?? liveDashboard;
  const [reloadToken, setReloadToken] = useState(0);
  const [viewer, setViewer] = useState<ViewerKind | null>(null);
  const closeViewer = () => setViewer(null);
  const data = useDashboard({
    businessContext: contextService,
    dashboard: dashboardService,
    businessId: workspace.activeBusinessId,
    branchId: workspace.activeBranchId,
    reloadToken,
  });
  const retry = () => setReloadToken((n) => n + 1);

  const profile = data.profile;
  const industryNameKey = profile
    ? (`onboarding.industry.${profile.industry}.name` as TranslationKey)
    : null;

  const inventory = data.summary?.inventory ?? null;
  const lowStockCount = inventory?.lowStock ?? 0;
  const outOfStockCount = inventory?.outOfStock ?? 0;
  const expiringSoonCount = data.summary?.expiringSoonItems ?? 0;

  const attentionItems = useMemo<AttentionEntry[]>(() => {
    const items: AttentionEntry[] = [];
    if (lowStockCount > 0) {
      items.push({
        id: 'low-stock',
        labelKey: 'dashboard.attention.lowStock',
        count: lowStockCount,
        to: '/app/products-inventory?status=low_stock',
        tone: 'warning',
      });
    }
    if (outOfStockCount > 0) {
      items.push({
        id: 'out-of-stock',
        labelKey: 'dashboard.attention.outOfStock',
        count: outOfStockCount,
        to: '/app/products-inventory?status=out_of_stock',
        tone: 'danger',
      });
    }
    if (expiringSoonCount > 0) {
      items.push({
        id: 'expiry',
        labelKey: 'dashboard.attention.expiry',
        count: expiringSoonCount,
        to: '/app/products-inventory/expiry',
        tone: 'warning',
      });
    }
    return items;
  }, [lowStockCount, outOfStockCount, expiringSoonCount]);

  const today = new Date().toLocaleDateString(intlTagFor(locale), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  if (session.status === 'loading' || (data.status === 'loading' && !profile)) {
    return <DashboardSkeleton />;
  }

  // No active workspace (unauthenticated or no memberships): fail closed
  // with an honest prompt instead of silently showing an arbitrary business.
  if (!workspace.activeBusinessId) {
    return (
      <main className="dashboard-page">
        <section className="ui-card dashboard-error">
          <h1>{t('dashboard.noWorkspace.title')}</h1>
          <p>{t('dashboard.noWorkspace.body')}</p>
          <Link to="/demo" className="btn btn--primary">
            {t('dashboard.noWorkspace.action')}
          </Link>
        </section>
      </main>
    );
  }

  if (data.status === 'error' || !profile) {
    return (
      <main className="dashboard-page">
        <section className="ui-card dashboard-error">
          <h1>{t('dashboard.error.title')}</h1>
          <p>{t('dashboard.error.body')}</p>
          <Button onClick={retry}>{t('dashboard.error.retry')}</Button>
        </section>
      </main>
    );
  }

  // Cashier role: the dashboard collapses to a POS-focused landing — no
  // management metrics the role cannot act on.
  if (role === 'cashier') {
    return (
      <main className="dashboard-page">
        <section className="ui-card dashboard-cashier">
          <h1>{t('dashboard.cashier.title')}</h1>
          <p className="lede">{t('dashboard.cashier.body')}</p>
          <Link to="/pos" className="btn btn--primary">
            {t('dashboard.cashier.openPos')}
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="dashboard-page">
      <header className="dashboard-header" data-tour="dashboard-header">
        <div className="dashboard-header__main">
          <p className="dashboard-header__eyebrow">{t('dashboard.welcome')}</p>
          <h1 className="dashboard-header__business">{profile.businessName}</h1>
          <div className="dashboard-header__meta">
            {industryNameKey ? (
              <Badge
                tone="industry"
                style={
                  {
                    '--industry-accent': `var(--industry-${profile.industry})`,
                  } as React.CSSProperties
                }
              >
                {t(industryNameKey)}
              </Badge>
            ) : null}
            <span className="dashboard-header__branch">{profile.branchName}</span>
            <time
              className="dashboard-header__date"
              dateTime={new Date().toISOString().slice(0, 10)}
            >
              {today}
            </time>
          </div>
        </div>
      </header>

      <section
        aria-label={t('dashboard.summary.title')}
        className="summary-grid"
        data-tour="dash-summary"
      >
        <SummaryCard
          icon={<Banknote />}
          labelKey="dashboard.summary.todaySales"
          value={data.summary?.todaySales != null ? formatETB(data.summary.todaySales) : '—'}
          onOpen={() => setViewer('today')}
        />
        <SummaryCard
          icon={<Package />}
          labelKey="dashboard.summary.totalProducts"
          value={inventory ? String(inventory.totalSkus) : '—'}
          onOpen={() => setViewer('products')}
        />
        <SummaryCard
          icon={<AlertTriangle />}
          labelKey="dashboard.summary.lowStock"
          value={inventory ? String(lowStockCount) : '—'}
          onOpen={() => setViewer('low-stock')}
        />
        <SummaryCard
          icon={<XCircle />}
          labelKey="dashboard.summary.outOfStock"
          value={inventory ? String(outOfStockCount) : '—'}
          onOpen={() => setViewer('out-of-stock')}
        />
      </section>

      <div className="dashboard-columns">
        <DashboardSection
          titleKey="dashboard.recentSales.title"
          onOpenTitle={() => setViewer('recent')}
          action={
            <Link to={SALES_HISTORY_URL} className="dashboard-section__link">
              {t('dashboard.recentSales.viewAll')}
              <ArrowRight aria-hidden="true" />
            </Link>
          }
        >
          {data.recentSales === null ? (
            <div className="dashboard-section__notice" role="alert">
              <p>{t('dashboard.recentSales.error')}</p>
              <Button onClick={retry}>{t('dashboard.error.retry')}</Button>
            </div>
          ) : data.recentSales.length === 0 ? (
            <p className="dashboard-section__empty">{t('dashboard.recentSales.empty')}</p>
          ) : (
            <ul className="recent-sales-list">
              {data.recentSales.slice(0, 5).map((sale) => (
                <SaleRecordRow key={sale.id} sale={sale} />
              ))}
            </ul>
          )}
        </DashboardSection>

        {attentionItems.length > 0 ? (
          <DashboardSection
            titleKey="dashboard.attention.title"
            onOpenTitle={() => setViewer('attention')}
          >
            <ul className="attention-list">
              {attentionItems.slice(0, 3).map((item) => (
                <li key={item.id} className="attention-item">
                  <span
                    className={`attention-dot attention-dot--${item.tone === 'danger' ? 'danger' : 'warning'}`}
                    aria-hidden="true"
                  />
                  <div className="attention-item__main">
                    <p className="attention-item__title">
                      {t(item.labelKey, { count: item.count })}
                    </p>
                  </div>
                  <Link to={item.to} className="attention-item__link">
                    {t('dashboard.attention.open')}
                  </Link>
                </li>
              ))}
            </ul>
          </DashboardSection>
        ) : null}
      </div>

      {viewer === 'today' ? (
        <TodaySalesViewer onClose={closeViewer} summary={data.summary} />
      ) : null}
      {viewer === 'products' ? <CatalogueViewer onClose={closeViewer} /> : null}
      {viewer === 'low-stock' ? (
        <StockStatusViewer onClose={closeViewer} status="low_stock" count={lowStockCount} />
      ) : null}
      {viewer === 'out-of-stock' ? (
        <StockStatusViewer onClose={closeViewer} status="out_of_stock" count={outOfStockCount} />
      ) : null}
      {viewer === 'recent' ? (
        <RecentSalesViewer onClose={closeViewer} sales={data.recentSales} onRetry={retry} />
      ) : null}
      {viewer === 'attention' ? (
        <AttentionViewer onClose={closeViewer} items={attentionItems} />
      ) : null}
    </main>
  );
}

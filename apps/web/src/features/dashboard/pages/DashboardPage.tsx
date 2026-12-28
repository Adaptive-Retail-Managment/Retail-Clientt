import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Spinner } from '../../../components/ui';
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
import { useNotifications } from '../../notifications/hooks/use-notifications';
import { GettingStartedChecklist } from '../../help/components/GettingStartedChecklist';
import { formatETB } from '../lib/format';
import { intlTagFor } from '../../../lib/format';
import { DashboardSection, SummaryCard } from '../components/SummaryCard';
import { SalesChart } from '../components/SalesChart';
import { ActivityList } from '../components/ActivityList';
import { ModuleGrid } from '../components/ModuleGrid';
import { INDUSTRY_WIDGETS } from '../components/industry-widgets';
import { FinancialOverview } from '../../finance/components/FinancialOverview';
import '../dashboard.css';

interface DashboardPageProps {
  /** Injectable services â€” tests pass failing/empty mocks. */
  businessContext?: BusinessContextService;
  dashboard?: DashboardService;
}

const SALES_DAYS = 14;
const ATTENTION_LIMIT = 4;

interface QuickAction {
  to: string;
  label: TranslationKey;
  permission: string;
  alternative?: string;
  ownerOnly?: boolean;
}

const QUICK_ACTIONS: readonly QuickAction[] = [
  {
    to: '/app/products/new',
    label: 'catalog.addProduct',
    permission: 'catalog.manage',
    ownerOnly: true,
  },
  { to: '/pos', label: 'nav.pos', permission: 'pos.access' },
  {
    to: '/app/inventory/stock',
    label: 'inventory.stock.title',
    permission: 'inventory.manage',
    alternative: 'inventory.physical',
  },
  { to: '/app/expenses', label: 'expenses.title', permission: 'expenses.manage', ownerOnly: true },
];

function MetricIcon({
  kind,
}: {
  kind: 'sales' | 'transactions' | 'inventory' | 'lowstock' | 'orders';
}) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (kind) {
    case 'sales':
      return (
        <svg {...common}>
          <path d="M12 2v20" />
          <path d="M17 6.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2 2.7 5 3.5 5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3" />
        </svg>
      );
    case 'transactions':
      return (
        <svg {...common}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      );
    case 'inventory':
      return (
        <svg {...common}>
          <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
          <path d="M3 8l9 5 9-5" />
          <path d="M12 13v8" />
        </svg>
      );
    case 'lowstock':
      return (
        <svg {...common}>
          <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );
    case 'orders':
      return (
        <svg {...common}>
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      );
  }
}

export function DashboardPage({ businessContext, dashboard }: DashboardPageProps) {
  const { t, locale } = useTranslation();
  // Mode-aware default: api mode resolves real business contexts from the
  // API; demo mode keeps the seeded profile registry. Explicit props still
  // win for tests.
  const contextService =
    businessContext ??
    (getServiceMode() === 'api' ? apiBusinessContextService : defaultBusinessContextService);
  const { role, can } = useActivePermissions();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  // Live service aggregates real demo data; injectable prop still wins for tests.
  const liveDashboard = useDashboardService();
  const dashboardService = dashboard ?? liveDashboard;
  const [reloadToken, setReloadToken] = useState(0);
  const data = useDashboard({
    businessContext: contextService,
    dashboard: dashboardService,
    businessId: workspace.activeBusinessId,
    branchId: workspace.activeBranchId,
    reloadToken,
  });
  // Real, permission-scoped attention feed â€” same service the
  // notifications center uses; never fabricated counts.
  const notifications = useNotifications();

  const profile = data.profile;
  const industryNameKey = profile
    ? (`onboarding.industry.${profile.industry}.name` as TranslationKey)
    : null;

  const industryWidgets = useMemo(
    () => (profile ? INDUSTRY_WIDGETS[profile.industry] : []),
    [profile],
  );

  const visibleModules = useMemo(
    () => data.modules.filter((m) => !m.anyOf || m.anyOf.some((p) => can(p))),
    [data.modules, can],
  );

  const quickActions = QUICK_ACTIONS.filter(
    (action) =>
      (!action.ownerOnly || role === 'owner') &&
      (can(action.permission) || (action.alternative ? can(action.alternative) : false)),
  );

  const attentionItems = useMemo(
    () => notifications.items.slice(0, ATTENTION_LIMIT),
    [notifications.items],
  );

  const today = new Date().toLocaleDateString(intlTagFor(locale), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  if (session.status === 'loading' || data.status === 'loading') {
    return (
      <main className="dashboard-page" aria-busy="true">
        <Spinner label={t('dashboard.loading')} />
      </main>
    );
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
          <Button onClick={() => setReloadToken((n) => n + 1)}>{t('dashboard.error.retry')}</Button>
        </section>
      </main>
    );
  }

  const { summary } = data;
  const lowStockCount = summary?.inventory?.lowStock ?? 0;

  // Cashier role: the dashboard collapses to a POS-focused landing â€” no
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

      <section aria-label={t('dashboard.summary.title')} className="summary-grid">
        <SummaryCard
          icon={<MetricIcon kind="sales" />}
          labelKey="dashboard.summary.todaySales"
          value={summary?.todaySales != null ? formatETB(summary.todaySales) : 'â€”'}
        />
        <SummaryCard
          icon={<MetricIcon kind="transactions" />}
          labelKey="dashboard.summary.transactions"
          value={summary?.transactionsToday != null ? String(summary.transactionsToday) : 'â€”'}
          hint={t('dashboard.summary.transactionsHint')}
        />
        <SummaryCard
          icon={<MetricIcon kind="inventory" />}
          labelKey="dashboard.summary.inventory"
          value={summary?.inventory ? String(summary.inventory.totalSkus) : 'â€”'}
          hint={
            summary?.inventory
              ? t('dashboard.summary.inventoryHint', { total: summary.inventory.totalSkus })
              : undefined
          }
        />
        <SummaryCard
          icon={<MetricIcon kind="lowstock" />}
          labelKey="dashboard.summary.lowStock"
          value={summary?.inventory ? String(lowStockCount) : 'â€”'}
          hint={
            summary?.inventory
              ? t('dashboard.summary.lowStockHint', { count: lowStockCount })
              : undefined
          }
        />
        {summary && summary.pendingPurchaseOrders !== null ? (
          <SummaryCard
            icon={<MetricIcon kind="orders" />}
            labelKey="dashboard.summary.pendingPos"
            value={String(summary.pendingPurchaseOrders)}
            hint={t('dashboard.summary.pendingPosHint')}
          />
        ) : null}
      </section>

      {quickActions.length > 0 ? (
        <DashboardSection titleKey="dashboard.actions.title">
          <div className="dashboard-actions">
            {quickActions.map((action) => (
              <Link key={action.to} to={action.to} className="btn btn--secondary">
                {t(action.label)}
              </Link>
            ))}
          </div>
        </DashboardSection>
      ) : null}

      {role === 'owner' ? (
        <GettingStartedChecklist
          businessId={profile.businessId}
          hasBusiness
          hasBranch={profile.branches.length > 0}
        />
      ) : null}

      {data.hasEmptySections ? (
        <section className="ui-card dashboard-empty-state">
          <h2>{t('dashboard.empty.title')}</h2>
          <p>{t('dashboard.empty.body')}</p>
          <Link to="/onboarding" className="btn btn--secondary">
            {t('onboarding.title')}
          </Link>
        </section>
      ) : null}

      {role === 'manager' ? (
        <DashboardSection titleKey="dashboard.ops.title">
          <p className="dashboard-section__subtitle">{t('dashboard.ops.subtitle')}</p>
          <div className="ops-links">
            <Link to="/app/inventory/receiving">{t('dashboard.ops.receiving')}</Link>
            <Link to="/app/inventory/stocktakes">{t('dashboard.ops.stocktakes')}</Link>
            <Link to="/app/inventory/transfers">{t('dashboard.ops.transfers')}</Link>
            {profile.industry === 'pharmacy' ? (
              <Link to="/app/inventory/expiry">{t('dashboard.ops.expiry')}</Link>
            ) : null}
            <Link to="/app/sales">{t('dashboard.ops.sales')}</Link>
            <Link to="/app/purchasing/orders/new">{t('dashboard.ops.orders')}</Link>
          </div>
        </DashboardSection>
      ) : null}

      {can('reports.view') || can('reports.branch') ? (
        <details className="ui-card dashboard-section dashboard-more-tools">
          <summary>{t('finance.overview.title')}</summary>
          <FinancialOverview />
        </details>
      ) : null}

      {attentionItems.length > 0 ? (
        <DashboardSection titleKey="dashboard.attention.title">
          <ul className="attention-list">
            {attentionItems.map((n) => (
              <li key={n.id} className="attention-item">
                <span className={`attention-dot attention-dot--${n.severity}`} aria-hidden="true" />
                <div className="attention-item__main">
                  <p className="attention-item__title">
                    {t(n.titleKey as TranslationKey, n.params)}
                  </p>
                  {n.detailKey ? (
                    <p className="attention-item__detail">
                      {t(n.detailKey as TranslationKey, n.detailParams)}
                    </p>
                  ) : null}
                </div>
                {n.href ? (
                  <Link to={n.href} className="attention-item__link">
                    {t('dashboard.attention.open')}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
          <Link to="/app/notifications" className="attention-view-all">
            {t('dashboard.attention.viewAll')}
          </Link>
        </DashboardSection>
      ) : null}

      {profile.industry !== 'fashion' && summary && summary.lowStockItems.length > 0 ? (
        <DashboardSection titleKey="dashboard.lowStock.title" badgeKey="dashboard.demoBadge">
          <ul className="low-stock-list">
            {summary.lowStockItems.map((item) => (
              <li key={item.name}>
                <span>{item.name}</span>
                <Badge tone={item.quantity === 0 ? 'danger' : 'warning'}>
                  {item.quantity} {item.unit}
                </Badge>
              </li>
            ))}
          </ul>
        </DashboardSection>
      ) : null}

      <DashboardSection titleKey="dashboard.sales.title" badgeKey="dashboard.demoBadge">
        <p className="dashboard-section__subtitle">
          {t('dashboard.sales.subtitle', { days: SALES_DAYS })}
        </p>
        <SalesChart points={data.salesSeries} />
      </DashboardSection>

      <DashboardSection titleKey="dashboard.activity.title">
        <ActivityList items={data.activity} />
      </DashboardSection>

      <details className="ui-card dashboard-section dashboard-more-tools">
        <summary>{t('dashboard.modules.title')}</summary>
        <ModuleGrid modules={visibleModules} />
      </details>

      {industryWidgets.map((Widget, i) => (
        <Widget key={`${profile.businessId}-${profile.branchId}-${i}`} profile={profile} />
      ))}
    </main>
  );
}

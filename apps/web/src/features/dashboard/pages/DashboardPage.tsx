import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Skeleton } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';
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
import { formatETB } from '../lib/format';
import { intlTagFor } from '../../../lib/format';
import { DashboardSection, SummaryCard } from '../components/SummaryCard';
import { QuickActions, type QuickAction } from '../components/QuickActions';
import { NeedsAttention } from '../components/NeedsAttention';
import { FinancialOverview } from '../../finance/components/FinancialOverview';
import '../dashboard.css';

interface DashboardPageProps {
  /** Injectable services — tests pass failing/empty mocks. */
  businessContext?: BusinessContextService;
  dashboard?: DashboardService;
}

interface QuickActionRule extends QuickAction {
  permission: string;
  alternative?: string;
  ownerOnly?: boolean;
}

const QUICK_ACTIONS: readonly QuickActionRule[] = [
  {
    to: '/app/products/new',
    labelKey: 'catalog.addProduct',
    descKey: 'dashboard.action.addProduct.desc',
    icon: 'product',
    permission: 'catalog.manage',
    ownerOnly: true,
  },
  {
    to: '/pos',
    labelKey: 'nav.pos',
    descKey: 'dashboard.action.pos.desc',
    icon: 'pos',
    permission: 'pos.access',
  },
  {
    to: '/app/inventory/adjustments',
    labelKey: 'inventory.adjustments.title',
    descKey: 'dashboard.action.stock.desc',
    icon: 'stock',
    permission: 'inventory.manage',
    alternative: 'inventory.physical',
  },
  {
    to: '/app/expenses',
    labelKey: 'expenses.title',
    descKey: 'dashboard.action.expenses.desc',
    icon: 'expense',
    permission: 'expenses.manage',
    ownerOnly: true,
  },
];

function MetricIcon({
  kind,
}: {
  kind: 'sales' | 'transactions' | 'inventory' | 'lowstock';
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
  // Live service aggregates real data; injectable prop still wins for tests.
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
  // Real, permission-scoped attention feed — same service the
  // notifications center uses; never fabricated counts.
  const notifications = useNotifications();

  const profile = data.profile;
  const loading =
    session.status === 'loading' ||
    data.status === 'loading' ||
    // Session authenticated with memberships but the workspace effect has
    // not resolved the active business yet — one render of skeletons
    // instead of a false "no business" flash.
    (session.status === 'authenticated' &&
      session.memberships.length > 0 &&
      !workspace.activeBusinessId);

  const quickActions = useMemo(
    () =>
      QUICK_ACTIONS.filter(
        (action) =>
          (!action.ownerOnly || role === 'owner') &&
          (can(action.permission) || (action.alternative ? can(action.alternative) : false)),
      ),
    [role, can],
  );

  const canViewFinance = can('reports.view') || can('reports.branch');

  const displayName = session.user?.displayName?.trim();
  const greeting = displayName
    ? t('dashboard.welcomeUser', { name: displayName })
    : t('dashboard.welcome');

  const today = new Date().toLocaleDateString(intlTagFor(locale), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // No active workspace (unauthenticated or no memberships): fail closed
  // with an honest prompt instead of silently showing an arbitrary business.
  if (!loading && !workspace.activeBusinessId) {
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

  const { summary } = data;
  const lowStockCount = summary?.inventory?.lowStock ?? 0;

  return (
    <main className="dashboard-page">
      <header className="dashboard-header" data-tour="dashboard-header">
        <div className="dashboard-header__main">
          <p className="dashboard-header__eyebrow">
            {loading ? <Skeleton width="12rem" /> : greeting}
          </p>
          <h1 className="dashboard-header__business">
            {loading ? (
              <Skeleton width="16rem" height="1.7rem" />
            ) : (
              (profile?.businessName ?? '—')
            )}
          </h1>
          <div className="dashboard-header__meta">
            <time
              className="dashboard-header__date"
              dateTime={new Date().toISOString().slice(0, 10)}
            >
              {today}
            </time>
          </div>
        </div>
      </header>

      {data.status === 'error' ? (
        <section className="ui-card dashboard-error">
          <h2>{t('dashboard.error.title')}</h2>
          <p>{t('dashboard.error.body')}</p>
          <Button onClick={() => setReloadToken((n) => n + 1)}>{t('dashboard.error.retry')}</Button>
        </section>
      ) : (
        <section
          aria-label={t('dashboard.summary.title')}
          className="summary-grid"
          aria-busy={loading || undefined}
        >
          <SummaryCard
            icon={<MetricIcon kind="sales" />}
            labelKey="dashboard.summary.todaySales"
            value={summary?.todaySales != null ? formatETB(summary.todaySales) : '—'}
            loading={loading}
          />
          <SummaryCard
            icon={<MetricIcon kind="transactions" />}
            labelKey="dashboard.summary.transactions"
            value={summary?.transactionsToday != null ? String(summary.transactionsToday) : '—'}
            hint={t('dashboard.summary.transactionsHint')}
            loading={loading}
          />
          <SummaryCard
            icon={<MetricIcon kind="inventory" />}
            labelKey="dashboard.summary.inventory"
            value={summary?.inventory ? String(summary.inventory.totalSkus) : '—'}
            hint={
              summary?.inventory
                ? t('dashboard.summary.inventoryHint', { total: summary.inventory.totalSkus })
                : undefined
            }
            loading={loading}
          />
          <SummaryCard
            icon={<MetricIcon kind="lowstock" />}
            labelKey="dashboard.summary.lowStock"
            value={summary?.inventory ? String(lowStockCount) : '—'}
            hint={
              summary?.inventory
                ? t('dashboard.summary.lowStockHint', { count: lowStockCount })
                : undefined
            }
            loading={loading}
          />
        </section>
      )}

      {quickActions.length > 0 ? (
        <DashboardSection titleKey="dashboard.actions.title">
          <QuickActions actions={quickActions} />
        </DashboardSection>
      ) : null}

      <NeedsAttention status={notifications.status} items={notifications.items} />

      {canViewFinance ? (
        <DashboardSection titleKey="finance.overview.title">
          <p className="dashboard-section__subtitle">{t('finance.overview.period')}</p>
          <FinancialOverview />
        </DashboardSection>
      ) : null}
    </main>
  );
}

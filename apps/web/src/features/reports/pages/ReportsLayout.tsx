import '../reports.css';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useReportsService } from '../hooks/use-reports';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { usePlanAllows } from '../../subscription/api/demo-plan-store';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
  /** Permission gate for the tab itself; the service re-checks server-side. */
  requires?: 'business' | 'branch' | 'purchasing';
}

const TABS: TabDef[] = [
  { to: '/app/reports', labelKey: 'reports.tabs.overview', end: true, requires: 'branch' },
  { to: '/app/reports/sales', labelKey: 'reports.tabs.sales', requires: 'branch' },
  { to: '/app/reports/inventory', labelKey: 'reports.tabs.inventory', requires: 'branch' },
  { to: '/app/reports/products', labelKey: 'reports.tabs.products', requires: 'branch' },
  { to: '/app/reports/purchasing', labelKey: 'reports.tabs.purchasing', requires: 'purchasing' },
  { to: '/app/reports/profit-loss', labelKey: 'reports.tabs.profitLoss', requires: 'branch' },
  { to: '/app/reports/branches', labelKey: 'reports.tabs.branches', requires: 'branch' },
  { to: '/app/reports/activity', labelKey: 'reports.tabs.activity', requires: 'branch' },
];

/**
 * Financial Reports & AI Insights module shell — sub-navigation across the
 * report categories plus the AI insights page. The AI Insights tab requires
 * ai.insights plus the aiInsights plan feature; the insights page renders
 * its own header, so the reports header is hidden there.
 */
export function ReportsLayout() {
  const { t } = useTranslation();
  const { canViewBusiness, canViewBranch, canViewPurchasing } = useReportsService();
  const { can } = useActivePermissions();
  const { pathname } = useLocation();
  const purchasingPlanOk = usePlanAllows(['subscription.feature.purchasing']);
  const aiInsightsPlanOk = usePlanAllows(['subscription.feature.aiInsights']);
  const aiInsightsOk = can('ai.insights') && aiInsightsPlanOk;
  const allowed = (req?: TabDef['requires']) => {
    if (!req || req === 'branch') return canViewBusiness || canViewBranch;
    if (req === 'purchasing') return canViewPurchasing && purchasingPlanOk;
    return true;
  };
  const tabs = TABS.filter((tab) => allowed(tab.requires));
  if (aiInsightsOk) {
    tabs.push({ to: '/app/ai-insights', labelKey: 'nav.aiInsights' });
  }
  const isInsights = pathname.startsWith('/app/ai-insights');

  return (
    <div className="reports-layout">
      {isInsights ? null : (
        <header className="reports-header" data-tour="reports-header">
          <h1>{t('reports.title')}</h1>
          <p className="reports-header__sub">{t('reports.subtitle')}</p>
        </header>
      )}
      <nav className="reports-tabs" aria-label={t('reports.tabs.label')} data-tour="reports-tabs">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `reports-tabs__tab${isActive ? ' reports-tabs__tab--active' : ''}`
            }
          >
            {t(tab.labelKey)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

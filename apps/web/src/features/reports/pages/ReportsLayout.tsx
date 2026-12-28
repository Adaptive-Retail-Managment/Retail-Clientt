import '../reports.css';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useReportsService } from '../hooks/use-reports';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useDemoPlanId, planFeaturesInclude } from '../../subscription/api/demo-plan-store';
import { getServiceMode } from '../../../lib/service-mode';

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

/** Reports & BI shell — sub-navigation across the six report categories. */
export function ReportsLayout() {
  const { t } = useTranslation();
  const { canViewBusiness, canViewBranch, canViewPurchasing } = useReportsService();
  const { workspace } = useWorkspace();
  const planId = useDemoPlanId(workspace.activeBusinessId);
  // Demo plan dimension: the purchasing report belongs to the purchasing
  // feature — Starter excludes it, so the tab is hidden (direct URLs still
  // hit the PlanLocked route guard).
  const purchasingPlanOk =
    getServiceMode() !== 'demo' || planFeaturesInclude(planId, ['subscription.feature.purchasing']);
  const allowed = (req?: TabDef['requires']) => {
    if (!req || req === 'branch') return canViewBusiness || canViewBranch;
    if (req === 'purchasing') return canViewPurchasing && purchasingPlanOk;
    return true;
  };
  const tabs = TABS.filter((tab) => allowed(tab.requires));

  return (
    <div className="reports-layout">
      <header className="reports-header" data-tour="reports-header">
        <h1>{t('reports.title')}</h1>
        <p className="reports-header__sub">{t('reports.subtitle')}</p>
      </header>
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

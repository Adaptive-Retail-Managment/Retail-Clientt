import '../reports.css';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useReportsService } from '../hooks/use-reports';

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
  { to: '/app/reports/branches', labelKey: 'reports.tabs.branches', requires: 'branch' },
  { to: '/app/reports/activity', labelKey: 'reports.tabs.activity', requires: 'branch' },
];

/** Reports & BI shell — sub-navigation across the six report categories. */
export function ReportsLayout() {
  const { t } = useTranslation();
  const { canViewBusiness, canViewBranch, canViewPurchasing } = useReportsService();
  const allowed = (req?: TabDef['requires']) => {
    if (!req || req === 'branch') return canViewBusiness || canViewBranch;
    if (req === 'purchasing') return canViewPurchasing;
    return true;
  };
  const tabs = TABS.filter((tab) => allowed(tab.requires));

  return (
    <div className="reports-layout">
      <header className="reports-header">
        <h1>{t('reports.title')}</h1>
        <p className="reports-header__sub">{t('reports.subtitle')}</p>
      </header>
      <nav className="reports-tabs" aria-label={t('reports.tabs.label')}>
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

import { Navigate, NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { usePlanAllows } from '../../subscription/api/demo-plan-store';
import '../../inventory/inventory.css';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

/**
 * Employee & Branch Management module shell — sub-navigation across the
 * employee directory (salary stays reachable from the employees page) and
 * branch management. Tabs are permission/plan filtered; the routes and
 * their guards are unchanged.
 */
export function EmployeeBranchLayout() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const employeesPlanOk = usePlanAllows(['subscription.feature.employees']);

  const tabs: TabDef[] = [
    ...(can('employees.manage') && employeesPlanOk
      ? [{ to: '/app/employees', labelKey: 'nav.employees' } as TabDef]
      : []),
    ...(can('business.manage')
      ? [{ to: '/app/branches', labelKey: 'nav.branches' } as TabDef]
      : []),
  ];

  return (
    <div className="inventory-layout">
      {tabs.length > 0 ? (
        <nav
          className="inventory-tabs"
          aria-label={t('people.tabs.label')}
          data-tour="people-tabs"
        >
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `inventory-tabs__tab${isActive ? ' inventory-tabs__tab--active' : ''}`
              }
            >
              {t(tab.labelKey)}
            </NavLink>
          ))}
        </nav>
      ) : null}
      <Outlet />
    </div>
  );
}

/**
 * Module landing (/app/people): forwards to the first section the caller
 * can actually open — employees when the plan includes the employees
 * feature, otherwise branch management.
 */
export function EmployeeBranchRedirect() {
  const { can } = useActivePermissions();
  const employeesPlanOk = usePlanAllows(['subscription.feature.employees']);
  if (can('employees.manage') && employeesPlanOk) return <Navigate to="/app/employees" replace />;
  if (can('business.manage')) return <Navigate to="/app/branches" replace />;
  return <Navigate to="/app" replace />;
}

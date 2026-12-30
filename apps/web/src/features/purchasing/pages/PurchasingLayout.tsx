import '../../inventory/inventory.css';
import '../purchasing.css';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { usePlanAllows } from '../../subscription/api/demo-plan-store';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

const TABS: TabDef[] = [
  { to: '/app/purchasing', labelKey: 'purchasing.tabs.overview', end: true },
  { to: '/app/purchasing/orders', labelKey: 'purchasing.tabs.orders' },
  { to: '/app/purchasing/suppliers', labelKey: 'purchasing.tabs.suppliers' },
];

/**
 * Purchasing & Expenses module shell — sub-navigation across purchasing
 * (overview/orders/suppliers; supplier payments live on the order and
 * supplier detail pages) and business expenses. The Expenses tab requires
 * expenses.manage plus the expenses plan feature.
 */
export function PurchasingLayout() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const expensesPlanOk = usePlanAllows(['subscription.feature.expenses']);
  const expensesAllowed = can('expenses.manage') && expensesPlanOk;
  const tabs = expensesAllowed
    ? [...TABS, { to: '/app/expenses', labelKey: 'purchasing.tabs.expenses' } as TabDef]
    : TABS;
  return (
    <div className="inventory-layout">
      <nav
        className="inventory-tabs"
        aria-label={t('purchasing.tabs.label')}
        data-tour="purchasing-tabs"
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
      <Outlet />
    </div>
  );
}

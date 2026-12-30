import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import '../pos.css';
import '../../inventory/inventory.css';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

const TABS: TabDef[] = [
  { to: '/app/sales', labelKey: 'sales.module.history', end: true },
  { to: '/app/sales/registers', labelKey: 'sales.module.registers' },
  { to: '/app/sales/analytics', labelKey: 'sales.module.analytics' },
];

/**
 * Sales module shell — exactly three sections: Sales history, Register
 * settings and Sales analytics & reports (which internally groups
 * analytics, reports, pending sync and exceptions). The POS checkout is a
 * separate /pos workspace and is never part of this module.
 */
export function SalesLayout() {
  const { t } = useTranslation();

  return (
    <div className="inventory-layout">
      <nav
        className="inventory-tabs"
        aria-label={t('sales.module.tabsLabel')}
        data-tour="sales-tabs"
      >
        {TABS.map((tab) => (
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

import '../../inventory/inventory.css';
import '../purchasing.css';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';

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

/** Purchasing module shell — sub-navigation across overview/orders/suppliers. */
export function PurchasingLayout() {
  const { t } = useTranslation();
  return (
    <div className="inventory-layout">
      <nav
        className="inventory-tabs"
        aria-label={t('purchasing.tabs.label')}
        data-tour="purchasing-tabs"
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

import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import '../inventory.css';
import '../../catalog/catalog.css';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

/**
 * Products & Inventory module shell — exactly four sections:
 * Product catalogue, Receiving & transfers, Adjustments & counts and
 * Stock movements. Stock visibility and routine stock actions live inside
 * the catalogue workspace; there is no standalone stock-management tab.
 */
export function ProductsInventoryLayout() {
  const { t } = useTranslation();

  const tabs: TabDef[] = [
    { to: '/app/products', labelKey: 'productsInventory.tabs.catalogue' },
    { to: '/app/inventory/stock-flow', labelKey: 'productsInventory.tabs.stockFlow' },
    { to: '/app/inventory/adjustments', labelKey: 'productsInventory.tabs.adjustments' },
    { to: '/app/inventory/movements', labelKey: 'productsInventory.tabs.movements' },
  ];

  return (
    <div className="inventory-layout">
      <nav
        className="inventory-tabs"
        aria-label={t('productsInventory.tabs.label')}
        data-tour="inventory-tabs"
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

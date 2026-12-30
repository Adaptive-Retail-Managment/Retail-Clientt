import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useBusinessProfile } from '../hooks/use-products-inventory';
import '../products-inventory.css';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

/**
 * Unified Products & Inventory module shell — sub-navigation across the
 * product and inventory workspace. The Expiry tab only appears for pharmacy
 * businesses (expiry/quarantine is an industry-specific workflow).
 */
export function ProductsInventoryLayout() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const profile = useBusinessProfile(workspace.activeBusinessId);
  const isPharmacy = profile.data?.industry === 'pharmacy';

  const tabs: TabDef[] = [
    { to: '/app/products-inventory', labelKey: 'productsInventory.tabs.overview', end: true },
    { to: '/app/products-inventory/catalogue', labelKey: 'productsInventory.tabs.catalogue' },
    { to: '/app/products-inventory/stock', labelKey: 'productsInventory.tabs.stock' },
    { to: '/app/products-inventory/movements', labelKey: 'productsInventory.tabs.movements' },
    { to: '/app/products-inventory/receiving', labelKey: 'productsInventory.tabs.receiving' },
    { to: '/app/products-inventory/adjustments', labelKey: 'productsInventory.tabs.adjustments' },
    { to: '/app/products-inventory/stocktakes', labelKey: 'productsInventory.tabs.stocktakes' },
    { to: '/app/products-inventory/transfers', labelKey: 'productsInventory.tabs.transfers' },
    ...(isPharmacy
      ? [
          {
            to: '/app/products-inventory/expiry',
            labelKey: 'productsInventory.tabs.expiry',
          } as TabDef,
        ]
      : []),
  ];

  return (
    <div className="products-inventory-layout">
      <nav
        className="products-inventory-tabs"
        aria-label={t('productsInventory.tabs.label')}
        data-tour="products-inventory-tabs"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `products-inventory-tabs__tab${isActive ? ' products-inventory-tabs__tab--active' : ''}`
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

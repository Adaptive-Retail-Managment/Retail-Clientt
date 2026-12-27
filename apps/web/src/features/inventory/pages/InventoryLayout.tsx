import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useBusinessProfile } from '../hooks/use-inventory';
import '../inventory.css';
import '../../catalog/catalog.css';

interface TabDef {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

/**
 * Inventory module shell — sub-navigation across the inventory workspace.
 * The Expiry tab only appears for pharmacy businesses (expiry/quarantine is
 * an industry-specific workflow).
 */
export function InventoryLayout() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const profile = useBusinessProfile(workspace.activeBusinessId);
  const isPharmacy = profile.data?.industry === 'pharmacy';

  const tabs: TabDef[] = [
    { to: '/app/inventory', labelKey: 'inventory.tabs.overview', end: true },
    { to: '/app/inventory/stock', labelKey: 'inventory.tabs.stock' },
    { to: '/app/inventory/movements', labelKey: 'inventory.tabs.movements' },
    { to: '/app/inventory/stocktakes', labelKey: 'inventory.tabs.stocktakes' },
    { to: '/app/inventory/transfers', labelKey: 'inventory.tabs.transfers' },
    { to: '/app/inventory/receiving', labelKey: 'inventory.tabs.receiving' },
    ...(isPharmacy
      ? [{ to: '/app/inventory/expiry', labelKey: 'inventory.tabs.expiry' } as TabDef]
      : []),
  ];

  return (
    <div className="inventory-layout">
      <nav
        className="inventory-tabs"
        aria-label={t('inventory.tabs.label')}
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

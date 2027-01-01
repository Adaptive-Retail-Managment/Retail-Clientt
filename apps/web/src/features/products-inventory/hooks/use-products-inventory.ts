/**
 * Unified hooks for the Products & Inventory module.
 * Reuses existing hooks from catalog and inventory modules.
 */

export { useBusinessProfile } from '../../inventory/hooks/use-inventory';
export { useInventoryService } from '../../inventory/hooks/use-inventory';
export { useBalances } from '../../inventory/hooks/use-inventory';
export { useMovements } from '../../inventory/hooks/use-inventory';
export { useStocktakes } from '../../inventory/hooks/use-inventory';
export { useTransfers } from '../../inventory/hooks/use-inventory';
export { useReceivingRecords } from '../../inventory/hooks/use-inventory';
export { useExpiryReports } from '../../inventory/hooks/use-inventory';
export { useActiveProducts } from '../../inventory/hooks/use-inventory';
export { useInventorySummary } from '../../inventory/hooks/use-inventory';

export { useCatalog } from '../../catalog/hooks/use-catalog';
export { useProduct } from '../../catalog/hooks/use-catalog';

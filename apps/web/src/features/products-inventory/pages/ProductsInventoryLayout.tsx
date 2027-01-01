import { Outlet } from 'react-router-dom';
import '../products-inventory.css';

/**
 * Unified Products & Stock module shell — no internal tabs.
 * All functionality is now accessed through action buttons, contextual panels,
 * and focused forms within the unified workspace.
 */
export function ProductsInventoryLayout() {
  return <Outlet />;
}

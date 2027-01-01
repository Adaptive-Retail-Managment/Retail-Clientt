import '../reports.css';
import { Outlet } from 'react-router-dom';

/**
 * Unified Reports & Intelligence shell — no internal tabs.
 * All report types are accessed through the unified overview page.
 */
export function ReportsLayout() {
  return <Outlet />;
}

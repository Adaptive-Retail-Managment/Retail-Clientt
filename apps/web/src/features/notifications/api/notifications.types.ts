import type { TranslationKey } from '../../../lib/i18n/en';

/**
 * Notifications domain — read-only alert feed aggregated from existing
 * operational services. Nothing here is persisted server-side; read/unread
 * state lives in localStorage (see lib/notifications-read.ts).
 *
 * Every notification maps to a REAL condition in existing data:
 *  - low_stock / out_of_stock  → StockBalance vs reorderLevel
 *  - po_pending_approval       → PurchaseOrder.status === 'pending_approval'
 *  - po_overdue                → expectedDeliveryDate in the past, not received
 *  - reconciliation_exception  → ReconciliationException.status === 'open'
 *  - stocktake_pending         → Stocktake not completed/cancelled
 *  - transfer_pending          → StockTransfer not received/cancelled
 *  - receiving_pending         → ReceivingRecord.status === 'pending'
 */

export type NotificationKind =
  | 'low_stock'
  | 'out_of_stock'
  | 'po_pending_approval'
  | 'po_overdue'
  | 'reconciliation_exception'
  | 'stocktake_pending'
  | 'transfer_pending'
  | 'receiving_pending';

export type NotificationSeverity = 'info' | 'warning' | 'danger';

export interface AppNotification {
  /** Stable dedupe key — same underlying condition = same id. */
  id: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  /** i18n key for the title; params interpolate {name}-style vars. */
  titleKey: TranslationKey;
  params?: Record<string, string | number>;
  /** Optional i18n key for a secondary detail line. */
  detailKey?: TranslationKey;
  detailParams?: Record<string, string | number>;
  /** Deep link into the owning module. */
  href?: string;
  /** ISO timestamp used for sorting (condition's last-change time). */
  at: string;
}

export interface NotificationsService {
  list(businessId: string): Promise<AppNotification[]>;
}

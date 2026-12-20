/**
 * POS / Sales domain types — sales records, register sessions, returns and
 * offline-sync reconciliation exceptions.
 *
 * Mirrors the future Retail-Server sales models closely enough for an
 * ApiSalesService to map without page changes. Line items snapshot product
 * name/SKU/price at sale time so later catalog edits never rewrite history.
 */

export type PaymentMethod = 'cash' | 'card';
export type SaleStatus = 'completed' | 'voided';
export type SyncStatus = 'synced' | 'pending_sync' | 'rejected';

export interface SaleItem {
  /** Server line id — needed to reference the line in returns/voids. */
  lineId?: string;
  productId: string;
  variantId?: string;
  /** Historical snapshot — never rewritten by catalog edits. */
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  qty: number;
  /** Unit price snapshot in ETB. */
  unitPrice: number;
  lineTotal: number;
}

export interface SalePayment {
  method: PaymentMethod;
  /** Cash only: amount handed over; change = tendered - total. */
  amountTendered?: number;
  changeGiven?: number;
  /** Card: simulated approval reference — never a real processor token. */
  cardReference?: string;
  status: 'completed' | 'simulated';
}

export interface Sale {
  id: string;
  /** Human receipt number, e.g. RCP-000123 (per business sequence). */
  receiptNo: string;
  businessId: string;
  branchId: string;
  registerSessionId?: string;
  cashierId: string;
  cashierName: string;
  items: SaleItem[];
  itemCount: number;
  subtotal: number;
  /** Order-level discount in ETB (authorized reductions only). */
  discount: number;
  /** VAT — Ethiopia standard rate, applied to (subtotal - discount). */
  tax: number;
  total: number;
  payment: SalePayment;
  status: SaleStatus;
  /** Idempotency key — set for offline-originated sales. */
  clientTransactionId?: string;
  syncStatus: SyncStatus;
  createdAt: string;
}

export interface RegisterSession {
  id: string;
  businessId: string;
  branchId: string;
  /** Display label, e.g. 'Register 1'. */
  registerName: string;
  openedBy: string;
  openedByName: string;
  openingFloat: number;
  closedBy?: string;
  closedByName?: string;
  closedAt?: string;
  /** Computed at close: float + cash sales - cash refunds. */
  expectedCash?: number;
  actualCash?: number;
  difference?: number;
  status: 'open' | 'closed';
  createdAt: string;
}

export type ReturnStatus = 'approved' | 'rejected';

export interface ReturnLine {
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  variantName?: string;
  qty: number;
  reason: string;
  /** Inspector decision: may the unit go back to sellable stock? */
  resellable: boolean;
  /** Pharmacy: resellable units are quarantined for verification, not sold. */
  quarantineInstead?: boolean;
}

export interface SalesReturn {
  id: string;
  businessId: string;
  branchId: string;
  saleId: string;
  receiptNo: string;
  /** Register session the original sale was rung up on (cash refunds attribute here). */
  registerSessionId?: string;
  status: ReturnStatus;
  lines: ReturnLine[];
  refundMethod: PaymentMethod;
  refundAmount: number;
  /** Exchange replacement note until the exchange workflow lands. */
  exchangeNote?: string;
  inspectionNotes?: string;
  createdBy: string;
  createdByName: string;
  resolvedBy?: string;
  resolvedByName?: string;
  resolvedAt?: string;
  createdAt: string;
}

export type ExceptionStatus = 'open' | 'resolved';
export type ExceptionResolution = 'written_off' | 'stock_replenished' | 'sold_offline_ok';

/** Reconciliation exception created when offline sync is rejected. */
export interface ReconciliationException {
  id: string;
  businessId: string;
  branchId: string;
  clientTransactionId: string;
  cashierName: string;
  /** Short human summary, e.g. '2× Rice 5kg'. */
  summary: string;
  /** First line that failed revalidation. */
  productName: string;
  variantName?: string;
  requestedQty: number;
  availableQty: number;
  reason: string;
  attempts: number;
  status: ExceptionStatus;
  resolution?: ExceptionResolution;
  resolutionNotes?: string;
  resolvedBy?: string;
  resolvedByName?: string;
  resolvedAt?: string;
  createdAt: string;
}

// -- Sellable catalog feed ---------------------------------------------------

/** One sellable row: a product, or one variant of a variant product. */
export interface SellableItem {
  productId: string;
  variantId?: string;
  name: string;
  sku: string;
  variantName?: string;
  variantSku?: string;
  categoryId?: string;
  industry: string;
  /** Selling price snapshot source (ETB). */
  price: number;
  unit: string;
  /** Authoritative available qty at the active branch. */
  available: number;
  lowStock: boolean;
  outOfStock: boolean;
  isPerishable?: boolean;
}

// -- Queries -----------------------------------------------------------------

export interface SaleQuery {
  branchId?: string;
  q?: string;
  method?: PaymentMethod | 'all';
  status?: SaleStatus | 'all';
  syncStatus?: SyncStatus | 'all';
  from?: string;
  to?: string;
  cashierId?: string;
  sort?: 'date' | '-date' | 'total' | '-total' | 'receipt';
  page?: number;
  pageSize?: number;
}

export interface SalePage {
  items: Sale[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CheckoutLineInput {
  productId: string;
  variantId?: string;
  qty: number;
}

export interface CheckoutInput {
  branchId: string;
  registerSessionId?: string;
  lines: CheckoutLineInput[];
  payment: {
    method: PaymentMethod;
    amountTendered?: number;
    /** Optional authorized order-level discount (ETB). */
    discount?: number;
  };
  /** Client-generated idempotency key (offline sales). */
  clientTransactionId?: string;
}

export interface CheckoutResult {
  sale: Sale;
  /** True when the sale was persisted as a pending offline transaction. */
  queuedOffline: boolean;
}

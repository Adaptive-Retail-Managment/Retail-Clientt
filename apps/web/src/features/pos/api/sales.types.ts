/**
 * POS / Sales domain types — sales records, register sessions, returns and
 * offline-sync reconciliation exceptions.
 *
 * Mirrors the future Retail-Server sales models closely enough for an
 * ApiSalesService to map without page changes. Line items snapshot product
 * name/SKU/price at sale time so later catalog edits never rewrite history.
 */

export type PaymentMethod = 'cash' | 'card';
export type BackendPaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_MONEY';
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
  /** Cash component of the sale in ETB — for split payments this is less than total. */
  cashAmount?: number;
  status: SaleStatus;
  /** Idempotency key — set for offline-originated sales. */
  clientTransactionId?: string;
  syncStatus: SyncStatus;
  createdAt: string;
}

export interface RegisterMovement {
  id: string;
  type: 'FLOAT_IN' | 'FLOAT_OUT' | 'CASH_IN' | 'CASH_OUT' | 'SALE' | 'REFUND';
  /** Positive magnitude; direction comes from `type`. */
  amount: number;
  reason?: string;
  createdBy?: string;
  createdAt: string;
}

export interface RegisterSession {
  id: string;
  businessId: string;
  branchId: string;
  terminalId?: string;
  /** Display label, e.g. 'Register 1'. */
  registerName: string;
  registerCode?: string;
  openedBy: string;
  openedByName: string;
  openingFloat: number;
  /** Where the float came from: MANUAL | TERMINAL | BRANCH | HANDOVER | DEFAULT. */
  openingSource?: string;
  previousShiftId?: string;
  closedBy?: string;
  closedByName?: string;
  closedAt?: string;
  /** Computed at close (or live for open sessions): float + signed cash movements. */
  expectedCash?: number;
  actualCash?: number;
  difference?: number;
  closingNotes?: string;
  /** True when |variance| exceeded the branch review threshold at close. */
  requiresReview?: boolean;
  reviewedAt?: string;
  shiftStatus?: 'OPEN' | 'CLOSING' | 'CLOSED' | 'RECONCILED';
  status: 'open' | 'closed';
  openedAt?: string;
  createdAt: string;
  /** Demo-mode only: in-session cash movements (backend uses ShiftCashMovement). */
  movements?: RegisterMovement[];
  /** Demo-mode only: handover record that created this session, if any. */
  handover?: RegisterHandover;
}

export interface RegisterHandover {
  id: string;
  /** Present on handover results; session-detail payloads omit them. */
  fromShiftId?: string;
  toShiftId?: string;
  fromMembershipId: string;
  toMembershipId: string;
  expectedCash: number;
  actualCash: number;
  variance: number;
  notes?: string;
  createdAt: string;
}

export interface RegisterBranchConfig {
  autoOpen: boolean;
  openingFloat: number | null;
  varianceReviewThreshold: number;
  staleHours: number;
  terminals: {
    id: string;
    code: string;
    name: string;
    status: string;
    defaultOpeningFloat: number | null;
  }[];
}

export interface RegisterCashier {
  membershipId: string;
  displayName: string;
  role: string;
  isOwner: boolean;
}

export interface HandoverResult {
  handover: RegisterHandover;
  fromSession: RegisterSession;
  toSession: RegisterSession;
}

export interface RegisterSessionDetail {
  session: RegisterSession;
  handovers: RegisterHandover[];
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

export interface CheckoutPaymentPart {
  method: PaymentMethod;
  /** Portion of the sale total covered by this payment (split payments). */
  amount?: number;
  amountTendered?: number;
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
  /** Split tender — when set, takes precedence over `payment`. */
  payments?: CheckoutPaymentPart[];
  /** Client-generated idempotency key (offline sales). */
  clientTransactionId?: string;
}

export interface CheckoutResult {
  sale: Sale;
  /** True when the sale was persisted as a pending offline transaction. */
  queuedOffline: boolean;
}

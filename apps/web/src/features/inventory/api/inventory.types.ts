/**
 * Inventory domain types — stock balances, movements, stocktakes, transfers,
 * receiving inspections and pharmacy expiry/quarantine records.
 *
 * Mirrors the Retail-Server Prisma inventory models (StockBalance,
 * StockMovement, InventoryBatch concepts, stocktake/transfer workflows)
 * closely enough for a future ApiInventoryService to map without page
 * changes. Demo-specific denormalized display fields (productName, sku…)
 * exist so lists render without joining the catalog; the API will resolve
 * those via relations instead.
 */

export type StockMovementType =
  | 'initial'
  | 'receiving'
  | 'sale'
  | 'adjustment'
  | 'stocktake'
  | 'transfer_out'
  | 'transfer_in'
  | 'return'
  | 'quarantine'
  | 'release';

export type StocktakeStatus =
  'draft' | 'in_progress' | 'pending_review' | 'completed' | 'cancelled';
export type TransferStatus =
  'draft' | 'requested' | 'approved' | 'in_transit' | 'received' | 'cancelled';
export type ReceivingStatus = 'pending' | 'inspected' | 'completed';
export type ExpiryReportStatus = 'reported' | 'verified' | 'quarantined' | 'released' | 'disposed';

export type AdjustmentReason =
  | 'damaged'
  | 'lost'
  | 'found'
  | 'correction'
  | 'expired'
  | 'internal_use'
  | 'other';

/** Authoritative per-branch stock position for a product or variant. */
export interface StockBalance {
  /** `${businessId}|${branchId}|${productId}|${variantId ?? '-'}` */
  id: string;
  businessId: string;
  branchId: string;
  productId: string;
  /** Absent for product-level (non-variant) stock. */
  variantId?: string;
  // Denormalized display fields — kept in sync at write time.
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  categoryId?: string;
  industry: string;
  onHand: number;
  reserved: number;
  /** Stock pulled out of sale (expiry quarantine); excluded from available. */
  quarantined: number;
  reorderLevel?: number;
  updatedAt: string;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'quarantined';

/**
 * Available = unrestricted on-hand minus reservations. Quarantined units are
 * already excluded from `onHand` (they live in the `quarantined` counter), so
 * they can never be sold or transferred as available stock.
 */
export function availableOf(b: Pick<StockBalance, 'onHand' | 'reserved'>): number {
  return b.onHand - b.reserved;
}

export function stockStatusOf(
  b: Pick<StockBalance, 'onHand' | 'reserved' | 'quarantined' | 'reorderLevel'>,
): StockStatus {
  const available = availableOf(b);
  if (available <= 0) return b.quarantined > 0 ? 'quarantined' : 'out_of_stock';
  if (available <= (b.reorderLevel ?? 5)) return 'low_stock';
  return 'in_stock';
}

/** Append-only audit record — never updated or deleted after creation. */
export interface StockMovement {
  id: string;
  businessId: string;
  branchId: string;
  productId: string;
  variantId?: string;
  type: StockMovementType;
  /** Signed change applied to onHand. */
  qtyDelta: number;
  onHandBefore: number;
  onHandAfter: number;
  /** Quarantined-counter snapshot — populated on quarantine/release/dispose movements. */
  quarantinedBefore?: number;
  quarantinedAfter?: number;
  reason?: string;
  /** e.g. stocktake id, transfer id, receiving id, expiry report id, sale id. */
  referenceId?: string;
  referenceType?: 'stocktake' | 'transfer' | 'receiving' | 'expiry' | 'sale' | 'return' | 'manual';
  performedBy: string;
  notes?: string;
  // Denormalized display fields.
  productName: string;
  productSku: string;
  variantName?: string;
  createdAt: string;
}

export interface StocktakeLine {
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  variantName?: string;
  /** Captured when the stocktake is created — never overwritten. */
  expectedQty: number;
  countedQty?: number;
  /** countedQty - expectedQty; computed on submit. */
  variance?: number;
  note?: string;
}

export interface Stocktake {
  id: string;
  /** Backend-generated document number when available (API mode). */
  number?: string;
  businessId: string;
  branchId: string;
  status: StocktakeStatus;
  scope: 'full' | 'partial';
  createdBy: string;
  reviewedBy?: string;
  notes?: string;
  lines: StocktakeLine[];
  createdAt: string;
  startedAt?: string;
  submittedAt?: string;
  completedAt?: string;
}

export interface TransferLine {
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  variantName?: string;
  qty: number;
}

export interface StockTransfer {
  id: string;
  /** Backend-generated document number when available (API mode). */
  number?: string;
  businessId: string;
  fromBranchId: string;
  toBranchId: string;
  status: TransferStatus;
  lines: TransferLine[];
  requestedBy: string;
  approvedBy?: string;
  dispatchedBy?: string;
  receivedBy?: string;
  notes?: string;
  createdAt: string;
  approvedAt?: string;
  dispatchedAt?: string;
  receivedAt?: string;
}

export interface ReceivingLine {
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  variantName?: string;
  expectedQty: number;
  deliveredQty: number;
  acceptedQty: number;
  rejectedQty: number;
  /** Optional lot/cost details captured at receiving time (API mode). */
  unitCost?: number;
  batchNumber?: string;
  expiryDate?: string;
  note?: string;
}

export interface ReceivingRecord {
  id: string;
  businessId: string;
  branchId: string;
  /** Free-form supplier/delivery reference until Purchasing exists. */
  reference?: string;
  /** Set when this delivery fulfils a purchase order (Purchasing module). */
  purchaseOrderId?: string;
  status: ReceivingStatus;
  lines: ReceivingLine[];
  createdBy: string;
  inspectedBy?: string;
  notes?: string;
  createdAt: string;
  inspectedAt?: string;
}

export interface ExpiryReport {
  id: string;
  businessId: string;
  branchId: string;
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  variantName?: string;
  /** Optional batch/lot label until InventoryBatch tracking lands. */
  batchLabel?: string;
  expiryDate?: string;
  reportedQty: number;
  status: ExpiryReportStatus;
  reason?: string;
  reportedBy: string;
  verifiedBy?: string;
  quarantinedQty: number;
  notes?: string;
  createdAt: string;
  verifiedAt?: string;
  quarantinedAt?: string;
  resolvedAt?: string;
}

// -- Queries & results -----------------------------------------------------

export interface BalanceQuery {
  branchId?: string;
  /** Free-text over product name / SKU. */
  q?: string;
  categoryId?: string;
  status?: StockStatus | 'all';
  industry?: string;
  sort?: 'name' | '-name' | 'sku' | 'qty' | '-qty' | 'updated' | '-updated';
  page?: number;
  pageSize?: number;
}

export interface BalancePage {
  items: StockBalance[];
  total: number;
  page: number;
  pageSize: number;
}

export interface MovementQuery {
  branchId?: string;
  productId?: string;
  type?: StockMovementType | 'all';
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface MovementPage {
  items: StockMovement[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdjustmentInput {
  branchId: string;
  productId: string;
  variantId?: string;
  /** Signed quantity change. */
  qtyDelta: number;
  reason: AdjustmentReason;
  notes?: string;
}

export interface StocktakeInput {
  branchId: string;
  notes?: string;
  /** Restrict to specific products; default = all products with balances. */
  productIds?: string[];
}

export interface TransferInput {
  fromBranchId: string;
  toBranchId: string;
  notes?: string;
  lines: { productId: string; variantId?: string; qty: number }[];
}

export interface ReceivingInput {
  branchId: string;
  reference?: string;
  /** Links this delivery to a purchase order for quantity rollup. */
  purchaseOrderId?: string;
  notes?: string;
  reason?: string;
  supplierReference?: string;
  otherExplanation?: string;
  lines: {
    productId: string;
    variantId?: string;
    expectedQty: number;
    deliveredQty: number;
    /** Optional receiving details — persisted as batch/cost on the receipt. */
    unitCost?: number;
    batchNumber?: string;
    expiryDate?: string;
  }[];
}

export interface ReceivingInspectionInput {
  lines: {
    productId: string;
    variantId?: string;
    acceptedQty: number;
    rejectedQty: number;
    note?: string;
  }[];
  notes?: string;
}

export interface ExpiryReportInput {
  branchId: string;
  productId: string;
  variantId?: string;
  batchLabel?: string;
  expiryDate?: string;
  reportedQty: number;
  reason?: string;
  notes?: string;
}

export interface InventorySummary {
  totalItems: number;
  totalUnits: number;
  availableUnits: number;
  quarantinedUnits: number;
  lowStockItems: number;
  outOfStockItems: number;
  quarantinedItems: number;
  pendingStocktakes: number;
  pendingTransfers: number;
  pendingReceiving: number;
  expiringSoonItems: number;
}

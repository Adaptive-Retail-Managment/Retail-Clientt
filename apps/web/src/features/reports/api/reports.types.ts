/**
 * Reports & Business Intelligence domain types.
 *
 * The reporting layer is READ-ONLY: it aggregates records owned by the
 * catalog, inventory, POS/sales and purchasing services. It never mutates
 * operational data and never stores its own copies.
 *
 * Financial definitions (ETB major units, same convention as POS):
 *  - grossSales    = Σ Sale.subtotal            (completed, synced sales)
 *  - discounts     = Σ Sale.discount
 *  - tax           = Σ Sale.tax                 (informational, 15% VAT demo)
 *  - saleTotals    = Σ Sale.total               (what the customer paid)
 *  - refunds       = Σ approved SalesReturn.refundAmount in range
 *  - netSales      = saleTotals − refunds       (net revenue collected)
 *  - avgTransaction= saleTotals / completed synced sale count
 * Pending-sync and rejected offline sales are EXCLUDED from revenue; a sale
 * synced later appears once with syncStatus 'synced' — no double counting.
 */

export type ReportDatePreset =
  'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'custom';

/**
 * Shared report filter. `from`/`to` are ISO date or datetime strings;
 * comparisons are lexicographic on the stored ISO timestamps, so callers
 * should pass full ISO bounds (the UI expands date-only presets).
 */
export interface ReportQuery {
  branchId?: string;
  from?: string;
  to?: string;
  categoryId?: string;
  productId?: string;
  supplierId?: string;
  /** Sales: 'completed' (default) | 'voided' | 'all'. Purchasing: PO status. */
  status?: string;
  /** Inventory movement type filter. */
  movementType?: string;
}

// -- Sales ------------------------------------------------------------------

export interface SalesDayPoint {
  /** YYYY-MM-DD (business-local approximation — see docs). */
  date: string;
  gross: number;
  discounts: number;
  refunds: number;
  net: number;
  transactions: number;
}

export interface SalesBreakdownRow {
  key: string;
  label: string;
  gross: number;
  transactions: number;
}

export interface SalesReport {
  grossSales: number;
  discounts: number;
  tax: number;
  saleTotals: number;
  refunds: number;
  refundCount: number;
  netSales: number;
  transactions: number;
  avgTransaction: number;
  /** Excluded-from-revenue counts, shown for transparency. */
  pendingSyncCount: number;
  rejectedSyncCount: number;
  voidedCount: number;
  byDay: SalesDayPoint[];
  byPaymentMethod: { method: string; total: number; count: number }[];
  byBranch: { branchId: string; total: number; count: number }[];
  byCashier: { cashierId: string; name: string; total: number; count: number }[];
}

// -- Inventory ---------------------------------------------------------------

export interface InventoryReport {
  trackedItems: number;
  totalUnits: number;
  onHandUnits: number;
  reservedUnits: number;
  availableUnits: number;
  quarantinedUnits: number;
  lowStockItems: number;
  outOfStockItems: number;
  quarantinedItems: number;
  /**
   * Inventory valuation at catalog cost price — ONLY populated when the
   * actor holds a cost-visible permission (reports.view). Null otherwise.
   */
  valuation: number | null;
  valuationBasis: 'cost' | 'unavailable';
  movements: {
    type: string;
    count: number;
    qtyDelta: number;
  }[];
  stocktakes: { status: string; count: number }[];
  transfers: { status: string; count: number }[];
  receiving: {
    status: string;
    count: number;
    deliveredQty: number;
    acceptedQty: number;
    rejectedQty: number;
  }[];
  pendingCounts: {
    stocktakes: number;
    transfers: number;
    receiving: number;
  };
}

// -- Product performance -------------------------------------------------------

export interface ProductPerformanceRow {
  productId: string;
  variantId?: string;
  name: string;
  sku: string;
  categoryId?: string;
  categoryName?: string;
  unitsSold: number;
  revenue: number;
  returnedUnits: number;
  /** Number of distinct completed sales containing the product. */
  transactions: number;
}

export interface ProductReport {
  /** Ranked by revenue desc. */
  topSellers: ProductPerformanceRow[];
  /** Ranked by unitsSold desc. */
  topByUnits: ProductPerformanceRow[];
  /** Active products with zero sales in range. */
  noSales: { productId: string; name: string; sku: string; categoryId?: string }[];
  byCategory: {
    categoryId: string;
    name: string;
    unitsSold: number;
    revenue: number;
    products: number;
  }[];
  /** True when the range contains too few sales to rank meaningfully. */
  insufficientData: boolean;
}

// -- Purchasing -----------------------------------------------------------------

export interface PurchasingReport {
  orderCount: number;
  draftCount: number;
  pendingApprovalCount: number;
  approvedCount: number;
  orderedCount: number;
  partiallyReceivedCount: number;
  receivedCount: number;
  cancelledCount: number;
  /** Σ PO.total for non-cancelled orders — ORDERED value, not received value. */
  orderedValue: number;
  /** Σ (acceptedQty × unitCost) across lines — actual accepted inventory cost. */
  acceptedValue: number;
  outstandingUnits: number;
  receivedUnits: number;
  bySupplier: {
    supplierId: string;
    name: string;
    orderCount: number;
    value: number;
    receivedOrders: number;
    outstandingUnits: number;
  }[];
  byMonth: { month: string; orders: number; value: number }[];
  recentEvents: {
    id: string;
    action: string;
    entityId: string;
    actorName: string;
    note?: string;
    at: string;
  }[];
}

// -- Branch comparison ------------------------------------------------------------

export interface BranchComparisonRow {
  branchId: string;
  name: string;
  /** null = metric unavailable for this branch (never invented). */
  salesTotal: number | null;
  transactions: number | null;
  availableUnits: number | null;
  lowStockItems: number | null;
  outOfStockItems: number | null;
  purchaseOrders: number | null;
  purchaseValue: number | null;
}

export interface BranchComparison {
  rows: BranchComparisonRow[];
  /** True when the actor may only see a subset of business branches. */
  scopedToAssignedBranches: boolean;
}

// -- Operational activity ---------------------------------------------------------

export type ActivityKind =
  | 'sale'
  | 'return'
  | 'movement'
  | 'stocktake'
  | 'transfer'
  | 'receiving'
  | 'purchase_order'
  | 'reconciliation';

export interface ActivityEntry {
  id: string;
  kind: ActivityKind;
  /** Short human label built from denormalized fields (already localized-ish). */
  label: string;
  status?: string;
  at: string;
  /** Optional deep link into the owning module. */
  href?: string;
}

export interface ActivityReport {
  entries: ActivityEntry[];
  openExceptions: number;
}

// -- Service port ------------------------------------------------------------------

export interface ReportsService {
  getSalesReport(businessId: string, query?: ReportQuery): Promise<SalesReport>;
  getInventoryReport(businessId: string, query?: ReportQuery): Promise<InventoryReport>;
  getProductReport(businessId: string, query?: ReportQuery): Promise<ProductReport>;
  getPurchasingReport(businessId: string, query?: ReportQuery): Promise<PurchasingReport>;
  getBranchComparison(businessId: string, query?: ReportQuery): Promise<BranchComparison>;
  getActivityReport(businessId: string, query?: ReportQuery): Promise<ActivityReport>;
}

import type {
  AdjustmentInput,
  BalancePage,
  BalanceQuery,
  ExpiryReport,
  ExpiryReportInput,
  InventorySummary,
  MovementPage,
  MovementQuery,
  ReceivingInput,
  ReceivingInspectionInput,
  ReceivingRecord,
  StockBalance,
  StockMovement,
  Stocktake,
  StocktakeInput,
  TransferInput,
  StockTransfer,
} from './inventory.types';

/**
 * Inventory service port — the single authority for stock mutations.
 *
 * Pages consume this interface only. The demo implementation is
 * IndexedDB-backed and permission-checked; a future ApiInventoryService maps
 * the same calls to /api/v1/businesses/{id}/inventory/* endpoints.
 *
 * Invariants the implementation MUST guarantee:
 * - Every balance change creates a StockMovement in the same atomic write.
 * - Balances never go negative (onHand >= 0, available >= 0 for deductions).
 * - Movements are append-only — no update/delete exists on this port.
 * - Transfers move stock between branches of ONE business; totals preserved.
 * - Quarantined units are excluded from available/sellable quantities.
 */
export interface InventoryService {
  // -- Balances ------------------------------------------------------------
  listBalances(businessId: string, query?: BalanceQuery): Promise<BalancePage>;
  getBalance(
    businessId: string,
    branchId: string,
    productId: string,
    variantId?: string,
  ): Promise<StockBalance | null>;

  // -- Adjustments & movements ----------------------------------------------
  adjustStock(businessId: string, input: AdjustmentInput): Promise<StockMovement>;
  listMovements(businessId: string, query?: MovementQuery): Promise<MovementPage>;

  // -- Stocktakes ------------------------------------------------------------
  listStocktakes(businessId: string): Promise<Stocktake[]>;
  getStocktake(businessId: string, stocktakeId: string): Promise<Stocktake | null>;
  createStocktake(businessId: string, input: StocktakeInput): Promise<Stocktake>;
  /** Save physical counts; computes variances. */
  submitStocktakeCounts(
    businessId: string,
    stocktakeId: string,
    counts: { productId: string; variantId?: string; countedQty: number; note?: string }[],
  ): Promise<Stocktake>;
  /** draft/in_progress → pending_review (manager hands off for approval). */
  submitStocktake(businessId: string, stocktakeId: string): Promise<Stocktake>;
  /** pending_review → completed; posts stocktake movements atomically. */
  approveStocktake(businessId: string, stocktakeId: string): Promise<Stocktake>;
  cancelStocktake(businessId: string, stocktakeId: string): Promise<Stocktake>;

  // -- Transfers ---------------------------------------------------------------
  listTransfers(businessId: string): Promise<StockTransfer[]>;
  getTransfer(businessId: string, transferId: string): Promise<StockTransfer | null>;
  createTransfer(businessId: string, input: TransferInput): Promise<StockTransfer>;
  approveTransfer(businessId: string, transferId: string): Promise<StockTransfer>;
  dispatchTransfer(businessId: string, transferId: string): Promise<StockTransfer>;
  receiveTransfer(businessId: string, transferId: string): Promise<StockTransfer>;
  cancelTransfer(businessId: string, transferId: string): Promise<StockTransfer>;

  // -- Receiving & inspection ---------------------------------------------------
  listReceiving(businessId: string): Promise<ReceivingRecord[]>;
  getReceiving(businessId: string, receivingId: string): Promise<ReceivingRecord | null>;
  createReceiving(businessId: string, input: ReceivingInput): Promise<ReceivingRecord>;
  inspectReceiving(
    businessId: string,
    receivingId: string,
    input: ReceivingInspectionInput,
  ): Promise<ReceivingRecord>;

  // -- Expiry & quarantine (pharmacy) ----------------------------------------------
  listExpiryReports(businessId: string): Promise<ExpiryReport[]>;
  getExpiryReport(businessId: string, reportId: string): Promise<ExpiryReport | null>;
  reportExpiry(businessId: string, input: ExpiryReportInput): Promise<ExpiryReport>;
  verifyExpiry(businessId: string, reportId: string): Promise<ExpiryReport>;
  quarantineExpiry(businessId: string, reportId: string, qty?: number): Promise<ExpiryReport>;
  resolveExpiry(
    businessId: string,
    reportId: string,
    outcome: 'released' | 'disposed',
  ): Promise<ExpiryReport>;

  // -- Summary & demo --------------------------------------------------------------
  getSummary(businessId: string, branchId?: string | null): Promise<InventorySummary>;
  /** Demo only: wipe inventory demo records and reseed fixtures. */
  resetDemoData(): Promise<void>;
}

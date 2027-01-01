import type { OfflineTransaction } from '../../../lib/offline';
import type {
  CheckoutInput,
  CheckoutResult,
  HandoverResult,
  RegisterBranchConfig,
  RegisterCashier,
  RegisterSession,
  RegisterSessionDetail,
  ReconciliationException,
  Sale,
  SalePage,
  SaleQuery,
  SalesReturn,
  SellableItem,
} from './sales.types';

/**
 * POS/Sales service port — the boundary between till UI and persistence.
 *
 * Pages consume this interface only. The demo implementation is
 * IndexedDB-backed, permission-checked and transaction-safe; a future
 * ApiSalesService maps the same calls to /api/v1/.../sales endpoints.
 *
 * Invariants the implementation MUST guarantee:
 * - Checkout is atomic: sale + payment + register totals + stock deduction
 *   + 'sale' movements commit together or not at all.
 * - Available stock can never go negative; quarantined stock is unsellable.
 * - clientTransactionId is the idempotency key — retries never duplicate.
 * - Offline sales stay 'pending_sync' until the sync engine accepts them;
 *   rejected syncs create reconciliation exceptions, never silent drops.
 * - Sale line prices are snapshots — later catalog edits don't rewrite history.
 */
export interface SalesService {
  // -- Sellable catalog feed -------------------------------------------------
  /** Active, sellable products/variants with authoritative branch availability. */
  listSellable(businessId: string, branchId: string): Promise<SellableItem[]>;

  // -- Register sessions -------------------------------------------------------
  listSessions(businessId: string): Promise<RegisterSession[]>;
  /** Session detail incl. handover records (register history view). */
  getSessionDetail(businessId: string, sessionId: string): Promise<RegisterSessionDetail>;
  getOpenSession(businessId: string, branchId: string): Promise<RegisterSession | null>;
  /**
   * Idempotent auto-open/resume: returns the caller's active session on the
   * branch, creating one from the configured float when none exists.
   */
  ensureSession(businessId: string, branchId: string): Promise<RegisterSession>;
  openSession(
    businessId: string,
    input: { branchId: string; registerName?: string; openingFloat?: number },
  ): Promise<RegisterSession>;
  closeSession(
    businessId: string,
    sessionId: string,
    input: { actualCash: number; notes?: string },
  ): Promise<RegisterSession>;
  /** Manual cash in/out against the caller's own open session. */
  recordMovement(
    businessId: string,
    sessionId: string,
    input: { type: 'CASH_IN' | 'CASH_OUT'; amount: number; reason?: string },
  ): Promise<void>;
  /** Count, close and transfer the register to another cashier. */
  handoverSession(
    businessId: string,
    sessionId: string,
    input: { toMembershipId: string; actualCash: number; notes?: string },
  ): Promise<HandoverResult>;
  /** All currently open sessions (manager oversight / stale monitoring). */
  listOpenSessions(businessId: string, branchId?: string): Promise<RegisterSession[]>;
  /** Members eligible to receive a handover on this branch. */
  listRegisterCashiers(businessId: string, branchId: string): Promise<RegisterCashier[]>;
  /** Branch register automation config + terminals (OWNER/MANAGER). */
  getRegisterConfig(businessId: string, branchId: string): Promise<RegisterBranchConfig>;
  updateRegisterConfig(
    businessId: string,
    branchId: string,
    input: Partial<{
      autoOpen: boolean;
      openingFloat: number | null;
      varianceReviewThreshold: number;
      staleHours: number;
    }>,
  ): Promise<RegisterBranchConfig>;
  updateTerminal(
    businessId: string,
    branchId: string,
    terminalId: string,
    input: { name?: string; defaultOpeningFloat?: number | null },
  ): Promise<RegisterBranchConfig['terminals'][number]>;

  // -- Checkout & sales ---------------------------------------------------------
  checkout(businessId: string, input: CheckoutInput): Promise<CheckoutResult>;
  listSales(businessId: string, query?: SaleQuery): Promise<SalePage>;
  getSale(businessId: string, saleId: string): Promise<Sale | null>;
  /** Void a completed sale and restore stock (sales.view+) */
  voidSale(businessId: string, saleId: string, reason: string): Promise<Sale>;
  /** Demo only: wipe sales-domain records and reseed fixtures. */
  resetDemoData(): Promise<void>;

  // -- Returns -------------------------------------------------------------------
  listReturns(businessId: string): Promise<SalesReturn[]>;
  getReturn(businessId: string, returnId: string): Promise<SalesReturn | null>;
  createReturn(
    businessId: string,
    input: {
      saleId: string;
      lines: {
        productId: string;
        variantId?: string;
        qty: number;
        reason: string;
        resellable: boolean;
      }[];
      refundMethod: 'cash' | 'card';
      inspectionNotes?: string;
      exchangeNote?: string;
    },
  ): Promise<SalesReturn>;

  // -- Offline sync & reconciliation ----------------------------------------------
  /** Pending offline transactions from the durable queue. */
  listPendingTransactions(): Promise<OfflineTransaction[]>;
  /** Simulate connectivity return: drain pending queue through the sync engine. */
  syncPending(): Promise<{ synced: number; rejected: number; remaining: number }>;
  /** Requeue a rejected/conflicted transaction for another audited attempt. */
  retryTransaction(clientTransactionId: string): Promise<void>;
  listExceptions(businessId: string): Promise<ReconciliationException[]>;
  resolveException(
    businessId: string,
    exceptionId: string,
    input: { resolution: 'written_off' | 'stock_replenished'; notes?: string },
  ): Promise<ReconciliationException>;
}

import {
  DEMO_ENVIRONMENT,
  DEMO_STORES,
  getDemoDatabase,
  type DemoDatabase,
  type DemoTransaction,
} from '../../../lib/demo/idb';
import {
  getOfflineStore,
  OfflineQueue,
  type OfflineTransaction,
  type SyncSubmission,
  type SyncSubmitter,
} from '../../../lib/offline';
import type { Product } from '../../catalog/api/catalog.types';
import {
  balanceId,
  DemoInventoryError,
  type InventoryActor,
} from '../../inventory/api/demo-inventory.service';
import { applyStockDelta, nowIso, productInfoTx, uid } from '../../inventory/api/stock-tx';
import { availableOf, type StockBalance } from '../../inventory/api/inventory.types';
import { buildSalesSeed } from './sales.seed';
import { computeSaleTotals, refundForLine, RETURN_WINDOW_DAYS, SALES_TAX_RATE } from './pricing';
import type { SalesService } from './sales.service';
import type {
  CheckoutInput,
  CheckoutResult,
  HandoverResult,
  RegisterBranchConfig,
  RegisterCashier,
  RegisterMovement,
  RegisterSession,
  ReconciliationException,
  Sale,
  SaleItem,
  SalePage,
  SaleQuery,
  SalesReturn,
  SellableItem,
  RegisterSessionDetail,
} from './sales.types';

const META_SEED_KEY = 'sales.seedVersion';
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

// Pricing/policy constants live in ./pricing — re-exported here so existing
// imports keep working. SALES_TAX_RATE is a demo assumption, not tax config.
export { SALES_TAX_RATE, RETURN_WINDOW_DAYS };

export class DemoSalesError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_FOUND' | 'VALIDATION' | 'FORBIDDEN' | 'CONFLICT',
  ) {
    super(message);
    this.name = 'DemoSalesError';
  }
}

/** Re-export so pages can type actors without importing inventory internals. */
export type SalesActor = InventoryActor;

const SALES_STORES = [
  DEMO_STORES.sales,
  DEMO_STORES.registerSessions,
  DEMO_STORES.salesReturns,
  DEMO_STORES.reconciliationExceptions,
] as const;

const CHECKOUT_STORES = [
  DEMO_STORES.products,
  DEMO_STORES.stockBalances,
  DEMO_STORES.stockMovements,
  DEMO_STORES.sales,
  DEMO_STORES.registerSessions,
  DEMO_STORES.salesReturns,
] as const;

const CONFIG_META_PREFIX = 'register.config.';
const DEFAULT_REGISTER_CONFIG: Omit<RegisterBranchConfig, 'terminals'> = {
  autoOpen: true,
  openingFloat: null,
  varianceReviewThreshold: 100,
  staleHours: 24,
};

/** pos.access = till operators (cashier). sales.view = back-office readers. */
const TILL_PERMS = ['pos.access'];
const VIEW_PERMS = ['sales.view', 'pos.access'];
/** Physical return inspection / exception resolution: owner or manager. */
const PHYSICAL_PERMS = ['inventory.manage', 'inventory.physical'];

/** Receipt prefix per demo business — stable, human-friendly numbering. */
const RECEIPT_PREFIX: Record<string, string> = {
  'biz-demo-grocery': 'G',
  'biz-demo-pharmacy': 'P',
  'biz-demo-fashion': 'F',
  'biz-demo-cosmetics': 'C',
};

interface OfflineSalePayload {
  clientTransactionId: string;
  branchId: string;
  registerSessionId?: string;
  cashierId: string;
  cashierName: string;
  lines: { productId: string; variantId?: string; qty: number }[];
  payment: { method: 'cash' | 'card'; amountTendered?: number; discount?: number };
  payments?: { method: 'cash' | 'card'; amount?: number; amountTendered?: number }[];
  createdAt: string;
}

/**
 * IndexedDB-backed SalesService — demo implementation of the POS domain.
 *
 * Checkout runs inside ONE `DemoDatabase.transact` spanning products,
 * stockBalances, stockMovements, sales and registerSessions, so a completed
 * sale can never exist without its payment record, stock deduction and
 * 'sale' movements — and a failure anywhere rolls everything back.
 * Stock writes go through the inventory module's `applyStockDelta`, keeping
 * DemoInventoryService the single authority for balance/movement logic.
 *
 * Offline sales enqueue into the shared `OfflineQueue` (lib/offline) with a
 * `clientTransactionId` idempotency key; `syncPending` drains them through a
 * local submitter that re-validates stock and commits via the same atomic
 * path. Rejections create ReconciliationException records — never silent.
 */
export class DemoSalesService implements SalesService {
  private readonly db: DemoDatabase;
  private readonly resolveActor: () => Promise<InventoryActor | null>;
  private readonly queue: OfflineQueue;
  private seeded: Promise<void> | null = null;

  constructor(
    db: DemoDatabase = getDemoDatabase(),
    resolveActor: (() => Promise<InventoryActor | null>) | InventoryActor | null = null,
    queue?: OfflineQueue,
  ) {
    this.db = db;
    if (typeof resolveActor === 'function') {
      this.resolveActor = resolveActor;
    } else {
      const fixed = resolveActor;
      this.resolveActor = async () => fixed;
    }
    this.queue = queue ?? new OfflineQueue(getOfflineStore());
  }

  // -- seeding -----------------------------------------------------------------

  private ensureSeeded(): Promise<void> {
    this.seeded ??= this.db
      .getMeta<unknown>(META_SEED_KEY)
      .then(async (version) => {
        // Accept the legacy string '1' written before versioning was aligned.
        const stored = typeof version === 'string' ? Number(version) : version;
        if (stored === DEMO_ENVIRONMENT.seedVersion) return;
        await this.reseed();
      })
      .catch((error) => {
        this.seeded = null;
        throw error;
      });
    return this.seeded;
  }

  private async reseed(): Promise<void> {
    await this.db.clearStores([...SALES_STORES]);
    const seed = buildSalesSeed();
    await this.db.bulkPut(DEMO_STORES.sales, seed.sales);
    await this.db.bulkPut(DEMO_STORES.registerSessions, seed.sessions);
    await this.db.bulkPut(DEMO_STORES.salesReturns, seed.returns);
    await this.db.setMeta(META_SEED_KEY, DEMO_ENVIRONMENT.seedVersion);
  }

  async resetDemoData(): Promise<void> {
    await this.requireActor([...TILL_PERMS, ...VIEW_PERMS, ...PHYSICAL_PERMS]);
    await this.reseed();
    this.seeded = Promise.resolve();
  }

  // -- actor & permission helpers -------------------------------------------------

  private async requireActor(perms: readonly string[]): Promise<InventoryActor> {
    const actor = await this.resolveActor();
    if (!actor) throw new DemoSalesError('Authentication required', 'FORBIDDEN');
    if (!perms.some((p) => actor.permissions.includes(p))) {
      throw new DemoSalesError('You do not have permission for this operation', 'FORBIDDEN');
    }
    return actor;
  }

  /** Non-manage actors are limited to their assigned branches; [] = demo-unscoped. */
  private assertBranchScope(actor: InventoryActor, branchId: string): void {
    const assigned = actor.branchIds ?? [];
    if (assigned.length > 0 && !assigned.includes(branchId)) {
      throw new DemoSalesError('This branch is not assigned to you', 'FORBIDDEN');
    }
  }

  private isOnline(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  // -- sellable catalog feed ---------------------------------------------------------

  async listSellable(businessId: string, branchId: string): Promise<SellableItem[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const [products, balances] = await Promise.all([
      this.db.getAll<Product>(DEMO_STORES.products, businessId),
      this.db.getAll<StockBalance>(DEMO_STORES.stockBalances, businessId),
    ]);
    const byBalanceId = new Map(balances.map((b) => [b.id, b]));

    const items: SellableItem[] = [];
    for (const p of products) {
      if (p.status !== 'active') continue;
      const push = (variantId?: string, sku?: string, name?: string, price?: number) => {
        const bal = byBalanceId.get(balanceId(businessId, branchId, p.id, variantId));
        const available = bal ? availableOf(bal) : 0;
        const reorder = p.reorderLevel ?? 5;
        items.push({
          productId: p.id,
          variantId,
          name: p.name,
          sku: p.sku,
          variantName: name,
          variantSku: sku,
          categoryId: p.categoryId,
          industry: p.industry,
          price: price ?? p.sellingPrice,
          unit: p.unit,
          available,
          lowStock: available > 0 && available <= reorder,
          outOfStock: available <= 0,
          isPerishable: p.isPerishable,
        });
      };
      if (p.variants.length > 0) {
        for (const v of p.variants) {
          if (v.status === 'archived') continue;
          push(v.id, v.sku, v.name, v.sellingPrice ?? p.sellingPrice);
        }
      } else {
        push();
      }
    }
    return items.sort((a, b) => a.name.localeCompare(b.name));
  }

  // -- register sessions ----------------------------------------------------------------

  async listSessions(businessId: string): Promise<RegisterSession[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<RegisterSession>(DEMO_STORES.registerSessions, businessId);
    const withExpected = await Promise.all(items.map((s) => this.withExpected(s)));
    return withExpected.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getOpenSession(businessId: string, branchId: string): Promise<RegisterSession | null> {
    await this.ensureSeeded();
    const actor = await this.requireActor(VIEW_PERMS);
    const sessions = await this.db.getAll<RegisterSession>(
      DEMO_STORES.registerSessions,
      businessId,
    );
    // Cashiers see only their own session; back-office roles see any open one.
    const open = sessions.filter((s) => s.branchId === branchId && s.status === 'open');
    if (actor.permissions.includes('sales.view')) {
      return open[0] ? this.withExpected(open[0]) : null;
    }
    const own = open.find((s) => s.openedBy === actor.userId);
    return own ? this.withExpected(own) : null;
  }

  /** Live expected drawer cash for open sessions (closed keep stored value). */
  private async withExpected(session: RegisterSession): Promise<RegisterSession> {
    if (session.status !== 'open') return session;
    return {
      ...session,
      expectedCash: await this.computeExpectedCash(session.businessId, session),
    };
  }

  /** Idempotent auto-open/resume, mirroring the backend ensure endpoint. */
  async ensureSession(businessId: string, branchId: string): Promise<RegisterSession> {
    await this.ensureSeeded();
    const actor = await this.requireActor(TILL_PERMS);
    this.assertBranchScope(actor, branchId);

    const sessions = await this.db.getAll<RegisterSession>(
      DEMO_STORES.registerSessions,
      businessId,
    );
    const open = sessions.filter((s) => s.branchId === branchId && s.status === 'open');
    const own = open.find((s) => s.openedBy === actor.userId);
    if (own) return this.withExpected(own);
    if (open.length > 0) {
      throw new DemoSalesError(
        'This register is assigned to another cashier — a manager handover is required',
        'CONFLICT',
      );
    }

    const config = await this.loadRegisterConfig(businessId, branchId);
    const float = config.openingFloat ?? 0;
    const session: RegisterSession = {
      id: uid('rs'),
      businessId,
      branchId,
      registerName: 'Register 1',
      openedBy: actor.userId,
      openedByName: actor.displayName,
      openingFloat: float,
      openingSource: config.openingFloat !== null ? 'BRANCH' : 'DEFAULT',
      expectedCash: float,
      status: 'open',
      openedAt: nowIso(),
      createdAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.registerSessions, session);
    return session;
  }

  async getSessionDetail(businessId: string, sessionId: string): Promise<RegisterSessionDetail> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const session = await this.mustGetSession(businessId, sessionId);
    const all = await this.db.getAll<RegisterSession>(DEMO_STORES.registerSessions, businessId);
    // The record is stored on both sides of the transfer — dedupe by id.
    const handovers = all
      .map((s) => s.handover)
      .filter(
        (h): h is NonNullable<typeof h> =>
          !!h && (h.fromShiftId === sessionId || h.toShiftId === sessionId),
      )
      .filter((h, i, arr) => arr.findIndex((x) => x.id === h.id) === i);
    return { session: await this.withExpected(session), handovers };
  }

  async openSession(
    businessId: string,
    input: { branchId: string; registerName?: string; openingFloat?: number },
  ): Promise<RegisterSession> {
    await this.ensureSeeded();
    const actor = await this.requireActor(TILL_PERMS);
    this.assertBranchScope(actor, input.branchId);
    if (
      input.openingFloat !== undefined &&
      (!Number.isFinite(input.openingFloat) || input.openingFloat < 0)
    ) {
      throw new DemoSalesError('Opening float must be a non-negative amount', 'VALIDATION');
    }
    const existing = await this.getOpenSession(businessId, input.branchId);
    if (existing) {
      throw new DemoSalesError('A register session is already open for this branch', 'CONFLICT');
    }
    const float =
      input.openingFloat ??
      (await this.loadRegisterConfig(businessId, input.branchId)).openingFloat ??
      0;
    const session: RegisterSession = {
      id: uid('rs'),
      businessId,
      branchId: input.branchId,
      registerName: input.registerName ?? 'Register 1',
      openedBy: actor.userId,
      openedByName: actor.displayName,
      openingFloat: float,
      openingSource: input.openingFloat !== undefined ? 'MANUAL' : 'BRANCH',
      expectedCash: float,
      status: 'open',
      openedAt: nowIso(),
      createdAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.registerSessions, session);
    return session;
  }

  /** Manual cash in/out against the caller's own open session. */
  async recordMovement(
    businessId: string,
    sessionId: string,
    input: { type: 'CASH_IN' | 'CASH_OUT'; amount: number; reason?: string },
  ): Promise<void> {
    await this.ensureSeeded();
    const actor = await this.requireActor(TILL_PERMS);
    const session = await this.mustGetSession(businessId, sessionId);
    if (session.status !== 'open') {
      throw new DemoSalesError('Session is already closed', 'CONFLICT');
    }
    this.assertBranchScope(actor, session.branchId);
    if (session.openedBy !== actor.userId && !actor.permissions.includes('sales.view')) {
      throw new DemoSalesError('Only the session cashier can record cash movements', 'FORBIDDEN');
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new DemoSalesError('Amount must be a positive number', 'VALIDATION');
    }
    const movement: RegisterMovement = {
      id: uid('mv'),
      type: input.type,
      amount: input.amount,
      reason: input.reason,
      createdBy: actor.displayName,
      createdAt: nowIso(),
    };
    const movements = [...(session.movements ?? []), movement];
    const expectedCash = await this.computeExpectedCash(businessId, { ...session, movements });
    await this.db.put(DEMO_STORES.registerSessions, {
      ...session,
      movements,
      expectedCash,
    });
  }

  /** Close the outgoing session with a physical count and open the incoming one. */
  async handoverSession(
    businessId: string,
    sessionId: string,
    input: { toMembershipId: string; actualCash: number; notes?: string },
  ): Promise<HandoverResult> {
    await this.ensureSeeded();
    const actor = await this.requireActor(TILL_PERMS);
    const session = await this.mustGetSession(businessId, sessionId);
    if (session.status !== 'open') {
      throw new DemoSalesError('Session is already closed', 'CONFLICT');
    }
    this.assertBranchScope(actor, session.branchId);
    const canHandover =
      session.openedBy === actor.userId || actor.permissions.includes('sales.view');
    if (!canHandover) {
      throw new DemoSalesError('Only the session cashier or a manager can hand over', 'FORBIDDEN');
    }
    if (!input.toMembershipId || input.toMembershipId === session.openedBy) {
      throw new DemoSalesError('Select a different cashier to receive the register', 'VALIDATION');
    }
    if (!Number.isFinite(input.actualCash) || input.actualCash < 0) {
      throw new DemoSalesError('Counted cash must be a non-negative amount', 'VALIDATION');
    }

    const expectedCash = await this.computeExpectedCash(businessId, session);
    const now = nowIso();
    const variance = Math.round((input.actualCash - expectedCash) * 100) / 100;

    const fromSession: RegisterSession = {
      ...session,
      status: 'closed',
      closedBy: actor.userId,
      closedByName: actor.displayName,
      closedAt: now,
      expectedCash,
      actualCash: input.actualCash,
      difference: variance,
      closingNotes: input.notes ?? `Handover to ${input.toMembershipId}`,
    };
    const handover = {
      id: uid('hnd'),
      fromShiftId: session.id,
      toShiftId: '', // filled after the incoming session id is known
      fromMembershipId: session.openedBy,
      toMembershipId: input.toMembershipId,
      expectedCash,
      actualCash: input.actualCash,
      variance,
      notes: input.notes,
      createdAt: now,
    };
    const toSession: RegisterSession = {
      id: uid('rs'),
      businessId,
      branchId: session.branchId,
      terminalId: session.terminalId,
      registerName: session.registerName,
      openedBy: input.toMembershipId,
      openedByName: input.toMembershipId,
      openingFloat: input.actualCash,
      openingSource: 'HANDOVER',
      previousShiftId: session.id,
      expectedCash: input.actualCash,
      status: 'open',
      openedAt: now,
      createdAt: now,
    };
    handover.toShiftId = toSession.id;
    toSession.handover = handover;
    fromSession.handover = handover;
    await this.db.transact([DEMO_STORES.registerSessions], async (tx) => {
      await tx.put(DEMO_STORES.registerSessions, fromSession);
      await tx.put(DEMO_STORES.registerSessions, toSession);
    });
    return { handover, fromSession, toSession };
  }

  async listOpenSessions(businessId: string, branchId?: string): Promise<RegisterSession[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const sessions = await this.db.getAll<RegisterSession>(
      DEMO_STORES.registerSessions,
      businessId,
    );
    const open = sessions.filter(
      (s) => s.status === 'open' && (!branchId || s.branchId === branchId),
    );
    const withExpected = await Promise.all(open.map((s) => this.withExpected(s)));
    return withExpected.sort((a, b) =>
      (a.openedAt ?? a.createdAt).localeCompare(b.openedAt ?? b.createdAt),
    );
  }

  /** Demo mode has no member directory — returns an empty list. */
  async listRegisterCashiers(_businessId: string, _branchId: string): Promise<RegisterCashier[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    return [];
  }

  // -- register config (demo: persisted in IDB meta) -------------------------------------

  private async loadRegisterConfig(
    businessId: string,
    branchId: string,
  ): Promise<RegisterBranchConfig> {
    const stored = await this.db.getMeta<Partial<RegisterBranchConfig>>(
      `${CONFIG_META_PREFIX}${businessId}.${branchId}`,
    );
    return { ...DEFAULT_REGISTER_CONFIG, ...stored, terminals: [] };
  }

  async getRegisterConfig(businessId: string, branchId: string): Promise<RegisterBranchConfig> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    return this.loadRegisterConfig(businessId, branchId);
  }

  async updateRegisterConfig(
    businessId: string,
    branchId: string,
    input: Partial<{
      autoOpen: boolean;
      openingFloat: number | null;
      varianceReviewThreshold: number;
      staleHours: number;
    }>,
  ): Promise<RegisterBranchConfig> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    this.assertBranchScope(actor, branchId);
    const current = await this.loadRegisterConfig(businessId, branchId);
    const next: RegisterBranchConfig = { ...current, ...input, terminals: current.terminals };
    if (
      next.openingFloat !== null &&
      (!Number.isFinite(next.openingFloat) || next.openingFloat < 0)
    ) {
      throw new DemoSalesError('Opening float must be a non-negative amount', 'VALIDATION');
    }
    await this.db.setMeta(`${CONFIG_META_PREFIX}${businessId}.${branchId}`, {
      autoOpen: next.autoOpen,
      openingFloat: next.openingFloat,
      varianceReviewThreshold: next.varianceReviewThreshold,
      staleHours: next.staleHours,
    });
    return next;
  }

  async updateTerminal(
    _businessId: string,
    _branchId: string,
    _terminalId: string,
    _input: { name?: string; defaultOpeningFloat?: number | null },
  ): Promise<RegisterBranchConfig['terminals'][number]> {
    throw new DemoSalesError('Registers are not configurable in demo mode', 'NOT_FOUND');
  }

  /** Expected drawer cash = float + signed movements + cash sales - cash refunds. */
  private async computeExpectedCash(businessId: string, session: RegisterSession): Promise<number> {
    const [sales, returns] = await Promise.all([
      this.db.getAll<Sale>(DEMO_STORES.sales, businessId),
      this.db.getAll<SalesReturn>(DEMO_STORES.salesReturns, businessId),
    ]);
    const cashSales = sales
      .filter((s) => s.registerSessionId === session.id && s.payment.method === 'cash')
      .reduce((sum, s) => sum + (s.cashAmount ?? s.total), 0);
    const cashRefunds = returns
      .filter(
        (r) =>
          r.refundMethod === 'cash' &&
          r.status === 'approved' &&
          (r.registerSessionId
            ? r.registerSessionId === session.id
            : r.branchId === session.branchId && r.createdAt >= session.createdAt),
      )
      .reduce((sum, r) => sum + r.refundAmount, 0);
    const movementNet = (session.movements ?? []).reduce((sum, m) => {
      const sign =
        m.type === 'CASH_IN' || m.type === 'FLOAT_IN' || m.type === 'SALE'
          ? 1
          : m.type === 'CASH_OUT' || m.type === 'FLOAT_OUT' || m.type === 'REFUND'
            ? -1
            : 0;
      return sum + sign * m.amount;
    }, 0);
    return Math.round((session.openingFloat + movementNet + cashSales - cashRefunds) * 100) / 100;
  }

  async closeSession(
    businessId: string,
    sessionId: string,
    input: { actualCash: number; notes?: string },
  ): Promise<RegisterSession> {
    await this.ensureSeeded();
    const actor = await this.requireActor(TILL_PERMS);
    const session = await this.mustGetSession(businessId, sessionId);
    if (session.status !== 'open') {
      throw new DemoSalesError('Session is already closed', 'CONFLICT');
    }
    this.assertBranchScope(actor, session.branchId);
    if (!Number.isFinite(input.actualCash) || input.actualCash < 0) {
      throw new DemoSalesError('Counted cash must be a non-negative amount', 'VALIDATION');
    }

    const expectedCash = await this.computeExpectedCash(businessId, session);
    const difference = Math.round((input.actualCash - expectedCash) * 100) / 100;
    const config = await this.loadRegisterConfig(businessId, session.branchId);
    const closed: RegisterSession = {
      ...session,
      status: 'closed',
      closedBy: actor.userId,
      closedByName: actor.displayName,
      closedAt: nowIso(),
      expectedCash,
      actualCash: input.actualCash,
      difference,
      closingNotes: input.notes,
      requiresReview: Math.abs(difference) > config.varianceReviewThreshold,
    };
    await this.db.put(DEMO_STORES.registerSessions, closed);
    return closed;
  }

  // -- checkout ------------------------------------------------------------------------

  async checkout(businessId: string, input: CheckoutInput): Promise<CheckoutResult> {
    await this.ensureSeeded();
    const actor = await this.requireActor(TILL_PERMS);
    this.assertBranchScope(actor, input.branchId);
    this.validateCheckoutShape(input);

    // Offline path: persist a pending transaction — stock is revalidated at sync.
    if (!this.isOnline()) {
      return this.enqueueOffline(businessId, input, actor);
    }

    const sale = await this.commitSale(businessId, input, actor);
    return { sale, queuedOffline: false };
  }

  private validateCheckoutShape(input: CheckoutInput): void {
    if (!input.branchId) throw new DemoSalesError('Branch is required', 'VALIDATION');
    if (!Array.isArray(input.lines) || input.lines.length === 0) {
      throw new DemoSalesError('Cart is empty', 'VALIDATION');
    }
    for (const line of input.lines) {
      if (!line.productId) throw new DemoSalesError('Invalid cart line', 'VALIDATION');
      if (!Number.isInteger(line.qty) || line.qty <= 0) {
        throw new DemoSalesError('Quantity must be a positive whole number', 'VALIDATION');
      }
    }
    // Split tender: explicit parts must each be valid; the sum vs. the sale
    // total is verified in commitSale once pricing is known.
    const parts: { method: 'cash' | 'card'; amount?: number }[] = input.payments?.length
      ? input.payments
      : [input.payment];
    for (const part of parts) {
      if (part.method !== 'cash' && part.method !== 'card') {
        throw new DemoSalesError('Unsupported payment method', 'VALIDATION');
      }
      if (part.method === 'cash' && input.payments?.length) {
        if (part.amount !== undefined && (!Number.isFinite(part.amount) || part.amount <= 0)) {
          throw new DemoSalesError('Cash payment amount must be positive', 'VALIDATION');
        }
      }
    }
    if (!input.payments?.length && input.payment.method === 'cash') {
      const tendered = input.payment.amountTendered;
      if (tendered === undefined || !Number.isFinite(tendered) || tendered < 0) {
        throw new DemoSalesError('Amount tendered is required for cash sales', 'VALIDATION');
      }
    }
    if (input.payment.discount !== undefined && input.payment.discount < 0) {
      throw new DemoSalesError('Discount cannot be negative', 'VALIDATION');
    }
  }

  /**
   * Atomic commit shared by online checkout and offline-sync acceptance:
   * validates register session, prices, stock — then writes sale + stock
   * deductions + movements in ONE transaction. Idempotent on
   * clientTransactionId.
   */
  private async commitSale(
    businessId: string,
    input: CheckoutInput,
    actor: InventoryActor,
  ): Promise<Sale> {
    return this.db.transact([...CHECKOUT_STORES], async (tx) => {
      // Idempotency: a sale with this clientTransactionId already exists.
      if (input.clientTransactionId) {
        const existing = await this.findSaleByClientTx(tx, businessId, input.clientTransactionId);
        if (existing) return existing;
      }

      // Register session must be open for this branch.
      const session = await this.openSessionInTx(
        tx,
        businessId,
        input.branchId,
        input.registerSessionId,
      );

      // Price every line from the catalog (snapshot) and check availability.
      const priced: { line: CheckoutInput['lines'][number]; item: SaleItem; available: number }[] =
        [];
      let subtotal = 0;
      for (const line of input.lines) {
        const info = await productInfoTx(tx, businessId, line.productId, line.variantId);
        if (info.product.status !== 'active') {
          throw new DemoInventoryError(
            `${info.product.name} is not available for sale`,
            'VALIDATION',
          );
        }
        const variant = line.variantId
          ? info.product.variants.find((v) => v.id === line.variantId)
          : undefined;
        if (variant?.status === 'archived') {
          throw new DemoInventoryError(
            `${info.productName} (${info.variantName ?? 'variant'}) is not available for sale`,
            'VALIDATION',
          );
        }
        const unitPrice = variant?.sellingPrice ?? info.product.sellingPrice;
        const balId = balanceId(businessId, input.branchId, line.productId, line.variantId);
        const bal = await tx.get<StockBalance>(DEMO_STORES.stockBalances, balId);
        const available = bal ? availableOf(bal) : 0;
        if (available < line.qty) {
          throw new DemoInventoryError(
            `Insufficient stock for ${info.productName}${info.variantName ? ` (${info.variantName})` : ''}: ${available} available`,
            'VALIDATION',
          );
        }
        const saleItem: SaleItem = {
          productId: line.productId,
          variantId: line.variantId,
          productName: info.productName,
          productSku: info.productSku,
          variantName: info.variantName,
          variantSku: info.variantSku,
          qty: line.qty,
          unitPrice,
          lineTotal: Math.round(line.qty * unitPrice * 100) / 100,
        };
        priced.push({ line, item: saleItem, available });
        subtotal += saleItem.lineTotal;
      }
      subtotal = Math.round(subtotal * 100) / 100;
      const { discount, tax, total } = computeSaleTotals(subtotal, input.payment.discount ?? 0);

      // Normalize to payment parts — legacy single `payment` becomes one part
      // covering the full total; `payments` (split tender) must sum to it.
      const parts: { method: 'cash' | 'card'; amount?: number; amountTendered?: number }[] = input
        .payments?.length
        ? input.payments
        : [
            {
              method: input.payment.method,
              amount: total,
              amountTendered: input.payment.amountTendered,
            },
          ];
      const partSum = parts.reduce((a, p) => a + (p.amount ?? 0), 0);
      if (Math.abs(partSum - total) > 0.01) {
        throw new DemoSalesError(
          `Split payments (${Math.round(partSum * 100) / 100}) must add up to the total (${total})`,
          'VALIDATION',
        );
      }
      let cashTotal = 0;
      let cashTendered = 0;
      for (const p of parts) {
        if (p.method === 'cash') {
          cashTotal += p.amount ?? 0;
          cashTendered += p.amountTendered ?? p.amount ?? 0;
        }
      }
      if (cashTotal > 0 && cashTendered < cashTotal - 0.001) {
        throw new DemoSalesError(
          input.payments?.length
            ? `Amount tendered (${Math.round(cashTendered * 100) / 100}) is less than the cash portion (${Math.round(cashTotal * 100) / 100})`
            : `Amount tendered (${Math.round(cashTendered * 100) / 100}) is less than the total (${total})`,
          'VALIDATION',
        );
      }
      cashTotal = Math.round(cashTotal * 100) / 100;
      cashTendered = Math.round(cashTendered * 100) / 100;

      const count = (await tx.getAll<Sale>(DEMO_STORES.sales, businessId)).length;
      const receiptNo = `RCP-${RECEIPT_PREFIX[businessId] ?? 'X'}-${String(count + 1).padStart(4, '0')}`;

      const sale: Sale = {
        id: uid('sale'),
        receiptNo,
        businessId,
        branchId: input.branchId,
        registerSessionId: session.id,
        cashierId: actor.userId,
        cashierName: actor.displayName,
        items: priced.map((p) => p.item),
        itemCount: priced.reduce((n, p) => n + p.line.qty, 0),
        subtotal,
        discount,
        tax,
        total,
        payment:
          cashTotal > 0
            ? {
                method: 'cash',
                amountTendered: cashTendered,
                changeGiven: Math.round((cashTendered - cashTotal) * 100) / 100,
                status: 'completed',
              }
            : {
                method: 'card',
                cardReference: `SIM-${Math.floor(100000 + Math.random() * 900000)}`,
                status: 'simulated',
              },
        cashAmount: cashTotal > 0 ? cashTotal : undefined,
        status: 'completed',
        clientTransactionId: input.clientTransactionId,
        syncStatus: 'synced',
        createdAt: nowIso(),
      };

      tx.put(DEMO_STORES.sales, sale);
      for (const p of priced) {
        await applyStockDelta(tx, {
          businessId,
          branchId: input.branchId,
          productId: p.line.productId,
          variantId: p.line.variantId,
          qtyDelta: -p.line.qty,
          type: 'sale',
          reason: `Sale ${receiptNo}`,
          referenceId: sale.id,
          referenceType: 'sale',
          performedBy: actor.displayName,
          notes: input.clientTransactionId ? `offline:${input.clientTransactionId}` : undefined,
        });
      }
      return sale;
    });
  }

  /** Find the open session for the branch inside a transaction. */
  private async openSessionInTx(
    tx: DemoTransaction,
    businessId: string,
    branchId: string,
    registerSessionId?: string,
  ): Promise<RegisterSession> {
    const sessions = await tx.getAll<RegisterSession>(DEMO_STORES.registerSessions, businessId);
    const session = registerSessionId
      ? sessions.find((s) => s.id === registerSessionId)
      : sessions.find((s) => s.branchId === branchId && s.status === 'open');
    if (!session || session.branchId !== branchId) {
      throw new DemoSalesError('No open register session for this branch', 'CONFLICT');
    }
    if (session.status !== 'open') {
      throw new DemoSalesError('Register session is closed', 'CONFLICT');
    }
    return session;
  }

  private async findSaleByClientTx(
    tx: DemoTransaction,
    businessId: string,
    clientTransactionId: string,
  ): Promise<Sale | undefined> {
    const sales = await tx.getAll<Sale>(DEMO_STORES.sales, businessId);
    return sales.find((s) => s.clientTransactionId === clientTransactionId);
  }

  /** Offline checkout: validate shape only, persist pending queue record. */
  private async enqueueOffline(
    businessId: string,
    input: CheckoutInput,
    actor: InventoryActor,
  ): Promise<CheckoutResult> {
    const clientTransactionId = input.clientTransactionId ?? uid('ctx');
    const payload: OfflineSalePayload = {
      clientTransactionId,
      branchId: input.branchId,
      registerSessionId: input.registerSessionId,
      cashierId: actor.userId,
      cashierName: actor.displayName,
      lines: input.lines.map((l) => ({
        productId: l.productId,
        variantId: l.variantId,
        qty: l.qty,
      })),
      payment: {
        method: input.payment.method,
        amountTendered: input.payment.amountTendered,
        discount: input.payment.discount,
      },
      payments: input.payments,
      createdAt: nowIso(),
    };

    // Resolve prices and validate BEFORE persisting the queue record — a
    // sale that can never sync (e.g. tendered cash below the total) must
    // fail here, not linger as an undrainable pending transaction.
    const products = await this.db.getAll<Product>(DEMO_STORES.products, businessId);
    const items: SaleItem[] = [];
    let subtotal = 0;
    for (const line of input.lines) {
      const p = products.find((prod) => prod.id === line.productId);
      const v = line.variantId ? p?.variants.find((vv) => vv.id === line.variantId) : undefined;
      const unitPrice = v?.sellingPrice ?? p?.sellingPrice ?? 0;
      items.push({
        productId: line.productId,
        variantId: line.variantId,
        productName: p?.name ?? line.productId,
        productSku: p?.sku ?? '',
        variantName: v?.name,
        variantSku: v?.sku,
        qty: line.qty,
        unitPrice,
        lineTotal: Math.round(line.qty * unitPrice * 100) / 100,
      });
      subtotal += line.qty * unitPrice;
    }
    subtotal = Math.round(subtotal * 100) / 100;
    const {
      discount,
      tax,
      total: pendingTotal,
    } = computeSaleTotals(subtotal, input.payment.discount ?? 0);
    // Fail fast on tendered cash that can never cover the queued total —
    // otherwise sync would reject it later as a permanent validation error.
    const pendingParts: { method: 'cash' | 'card'; amount?: number; amountTendered?: number }[] =
      input.payments?.length
        ? input.payments
        : [
            {
              method: input.payment.method,
              amount: pendingTotal,
              amountTendered: input.payment.amountTendered,
            },
          ];
    const pendingPartSum = pendingParts.reduce((a, p) => a + (p.amount ?? 0), 0);
    if (Math.abs(pendingPartSum - pendingTotal) > 0.01) {
      throw new DemoSalesError(
        `Split payments must add up to the total (${pendingTotal})`,
        'VALIDATION',
      );
    }
    const pendingCash = pendingParts
      .filter((p) => p.method === 'cash')
      .reduce((a, p) => a + (p.amount ?? 0), 0);
    const pendingCashTendered = pendingParts
      .filter((p) => p.method === 'cash')
      .reduce((a, p) => a + (p.amountTendered ?? p.amount ?? 0), 0);
    if (pendingCash > 0 && pendingCashTendered < pendingCash - 0.001) {
      throw new DemoSalesError(
        input.payments?.length
          ? `Amount tendered is less than the cash portion (${Math.round(pendingCash * 100) / 100})`
          : `Amount tendered is less than the total (${pendingTotal})`,
        'VALIDATION',
      );
    }

    await this.queue.enqueue({
      clientTransactionId,
      kind: 'sale',
      businessId,
      branchId: input.branchId,
      payload,
    });

    const pendingSale: Sale = {
      id: `pending-${clientTransactionId}`,
      receiptNo: `PENDING-${clientTransactionId.slice(-6).toUpperCase()}`,
      businessId,
      branchId: input.branchId,
      cashierId: actor.userId,
      cashierName: actor.displayName,
      items,
      itemCount: input.lines.reduce((n, l) => n + l.qty, 0),
      subtotal,
      discount,
      tax,
      total: pendingTotal,
      payment:
        pendingCash > 0
          ? {
              method: 'cash',
              amountTendered: pendingCashTendered,
              changeGiven: Math.round((pendingCashTendered - pendingCash) * 100) / 100,
              status: 'completed',
            }
          : { method: 'card', cardReference: 'SIM-PENDING', status: 'simulated' },
      cashAmount: pendingCash > 0 ? pendingCash : undefined,
      status: 'completed',
      clientTransactionId,
      syncStatus: 'pending_sync',
      createdAt: payload.createdAt,
    };
    return { sale: pendingSale, queuedOffline: true };
  }

  // -- sales reads ---------------------------------------------------------------------

  async listSales(businessId: string, query: SaleQuery = {}): Promise<SalePage> {
    await this.ensureSeeded();
    const actor = await this.requireActor(VIEW_PERMS);
    let items = await this.db.getAll<Sale>(DEMO_STORES.sales, businessId);

    // Offline sales that never synced aren't Sale records — surface them
    // from the queue so the sync-status filters can find them (same as
    // API mode, where they are answered from the local queue).
    if (query.syncStatus === 'pending_sync' || query.syncStatus === 'rejected') {
      items = [...items, ...(await this.queuedSales(businessId, query.syncStatus))];
    }

    // Cashiers see only their own sales; sales.view roles see the business.
    if (!actor.permissions.includes('sales.view')) {
      items = items.filter((s) => s.cashierId === actor.userId);
    }
    if (query.branchId) items = items.filter((s) => s.branchId === query.branchId);
    if (query.method && query.method !== 'all') {
      items = items.filter((s) => s.payment.method === query.method);
    }
    if (query.status && query.status !== 'all')
      items = items.filter((s) => s.status === query.status);
    if (query.syncStatus && query.syncStatus !== 'all') {
      items = items.filter((s) => s.syncStatus === query.syncStatus);
    }
    if (query.cashierId) items = items.filter((s) => s.cashierId === query.cashierId);
    if (query.from) items = items.filter((s) => s.createdAt >= query.from!);
    if (query.to) items = items.filter((s) => s.createdAt <= `${query.to}T23:59:59.999Z`);
    const q = query.q?.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (s) =>
          s.receiptNo.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          (s.clientTransactionId ?? '').toLowerCase().includes(q) ||
          s.cashierName.toLowerCase().includes(q),
      );
    }

    const dir = query.sort?.startsWith('-') ? -1 : 1;
    const sortKey = (query.sort ?? '-date').replace(/^-/, '');
    items = [...items].sort((a, b) => compareSales(a, b, sortKey) * dir);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
  }

  /**
   * Sale-shaped projection of non-synced queue records for the sync-status
   * history filters — mirrors the checkout `pendingSale` shape, resolved
   * against the current catalog for item names/prices.
   */
  private async queuedSales(
    businessId: string,
    syncStatus: 'pending_sync' | 'rejected',
  ): Promise<Sale[]> {
    const pending = syncStatus === 'pending_sync';
    const txs = (await this.queue.list()).filter(
      (t) =>
        t.businessId === businessId &&
        (pending
          ? t.state === 'pending' || t.state === 'syncing'
          : t.state === 'rejected' || t.state === 'conflict'),
    );
    if (!txs.length) return [];
    const products = await this.db.getAll<Product>(DEMO_STORES.products, businessId);
    return txs.map((tx) => {
      const payload = tx.payload as OfflineSalePayload;
      const saleItems: SaleItem[] = payload.lines.map((l) => {
        const p = products.find((prod) => prod.id === l.productId);
        const v = l.variantId ? p?.variants.find((vv) => vv.id === l.variantId) : undefined;
        const unitPrice = v?.sellingPrice ?? p?.sellingPrice ?? 0;
        return {
          productId: l.productId,
          variantId: l.variantId,
          productName: p?.name ?? l.productId,
          productSku: p?.sku ?? '',
          variantName: v?.name,
          variantSku: v?.sku,
          qty: l.qty,
          unitPrice,
          lineTotal: Math.round(l.qty * unitPrice * 100) / 100,
        };
      });
      const subtotal = Math.round(saleItems.reduce((a, i) => a + i.lineTotal, 0) * 100) / 100;
      const discount = payload.payment.discount ?? 0;
      const { tax, total } = computeSaleTotals(subtotal, discount);
      const parts = payload.payments?.length
        ? payload.payments
        : [
            {
              method: payload.payment.method,
              amount: total,
              amountTendered: payload.payment.amountTendered,
            },
          ];
      const cashParts = parts.filter((p) => p.method === 'cash');
      const cash = cashParts.reduce((a, p) => a + (p.amount ?? 0), 0);
      const cashTendered = cashParts.reduce(
        (a, p) => a + (p.amountTendered ?? p.amount ?? 0),
        0,
      );
      const sale: Sale = {
        id: `pending-${payload.clientTransactionId}`,
        receiptNo: `PENDING-${payload.clientTransactionId.slice(-6).toUpperCase()}`,
        businessId,
        branchId: payload.branchId,
        registerSessionId: payload.registerSessionId,
        cashierId: payload.cashierId,
        cashierName: payload.cashierName,
        items: saleItems,
        itemCount: payload.lines.reduce((n, l) => n + l.qty, 0),
        subtotal,
        discount,
        tax,
        total,
        payment:
          cash > 0
            ? {
                method: 'cash',
                amountTendered: cashTendered,
                changeGiven: Math.round((cashTendered - cash) * 100) / 100,
                status: 'completed',
              }
            : { method: 'card', cardReference: 'SIM-PENDING', status: 'simulated' },
        cashAmount: cash > 0 ? cash : undefined,
        status: 'completed',
        clientTransactionId: payload.clientTransactionId,
        syncStatus,
        createdAt: payload.createdAt,
      };
      return sale;
    });
  }

  async getSale(businessId: string, saleId: string): Promise<Sale | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const sale = await this.db.get<Sale>(DEMO_STORES.sales, saleId);
    return sale && sale.businessId === businessId ? sale : null;
  }

  // -- returns ---------------------------------------------------------------------------

  async listReturns(businessId: string): Promise<SalesReturn[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<SalesReturn>(DEMO_STORES.salesReturns, businessId);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getReturn(businessId: string, returnId: string): Promise<SalesReturn | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const r = await this.db.get<SalesReturn>(DEMO_STORES.salesReturns, returnId);
    return r && r.businessId === businessId ? r : null;
  }

  async createReturn(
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
  ): Promise<SalesReturn> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    if (!input.lines.length) throw new DemoSalesError('Return has no lines', 'VALIDATION');

    return this.db.transact([...CHECKOUT_STORES, DEMO_STORES.salesReturns], async (tx) => {
      const sale = await tx.get<Sale>(DEMO_STORES.sales, input.saleId);
      if (!sale || sale.businessId !== businessId) {
        throw new DemoSalesError('Sale not found', 'NOT_FOUND');
      }
      this.assertBranchScope(actor, sale.branchId);
      if (sale.status !== 'completed') {
        throw new DemoSalesError('Only completed sales can be returned', 'VALIDATION');
      }

      const industry = (
        await productInfoTx(tx, businessId, sale.items[0]!.productId, sale.items[0]!.variantId)
      ).industry;

      // Exchange window for inspected goods (fashion/cosmetics demo policy).
      const ageDays = (Date.now() - new Date(sale.createdAt).getTime()) / (1000 * 60 * 60 * 24);
      if ((industry === 'fashion' || industry === 'cosmetics') && ageDays > RETURN_WINDOW_DAYS) {
        throw new DemoSalesError(
          `Returns are only accepted within ${RETURN_WINDOW_DAYS} days for this industry`,
          'VALIDATION',
        );
      }

      // Already-returned quantities per line — prevent excessive returns.
      const priorReturns = (
        await tx.getAll<SalesReturn>(DEMO_STORES.salesReturns, businessId)
      ).filter((r) => r.saleId === sale.id && r.status === 'approved');
      const returnedQty = (pid: string, vid?: string) =>
        priorReturns.reduce(
          (n, r) =>
            n +
            r.lines
              .filter((l) => l.productId === pid && l.variantId === vid)
              .reduce((m, l) => m + l.qty, 0),
          0,
        );

      const lines = [];
      let refundAmount = 0;
      for (const req of input.lines) {
        if (!Number.isInteger(req.qty) || req.qty <= 0) {
          throw new DemoSalesError('Return quantity must be a positive whole number', 'VALIDATION');
        }
        const saleItem = sale.items.find(
          (i) => i.productId === req.productId && i.variantId === req.variantId,
        );
        if (!saleItem) {
          throw new DemoSalesError('Item is not part of this sale', 'VALIDATION');
        }
        const already = returnedQty(req.productId, req.variantId);
        if (already + req.qty > saleItem.qty) {
          throw new DemoSalesError(
            `Cannot return ${req.qty} — only ${saleItem.qty - already} of ${saleItem.productName} remain returnable`,
            'VALIDATION',
          );
        }
        const resellable = req.resellable;
        const quarantineInstead = industry === 'pharmacy' && resellable;
        lines.push({
          productId: req.productId,
          variantId: req.variantId,
          productName: saleItem.productName,
          productSku: saleItem.productSku,
          variantName: saleItem.variantName,
          qty: req.qty,
          reason: req.reason,
          resellable,
          quarantineInstead: quarantineInstead || undefined,
        });
        // Refund mirrors the sale's tax-inclusive pricing with the order
        // discount prorated across lines — a discounted sale never
        // over-refunds (see pricing.refundForLine).
        refundAmount += refundForLine(saleItem, req.qty, sale);
      }
      refundAmount = Math.round(refundAmount * 100) / 100;

      const ret: SalesReturn = {
        id: uid('ret'),
        businessId,
        branchId: sale.branchId,
        saleId: sale.id,
        receiptNo: sale.receiptNo,
        registerSessionId: sale.registerSessionId,
        status: 'approved',
        lines,
        refundMethod: input.refundMethod,
        refundAmount,
        exchangeNote: input.exchangeNote,
        inspectionNotes: input.inspectionNotes,
        createdBy: actor.userId,
        createdByName: actor.displayName,
        resolvedBy: actor.userId,
        resolvedByName: actor.displayName,
        resolvedAt: nowIso(),
        createdAt: nowIso(),
      };
      tx.put(DEMO_STORES.salesReturns, ret);

      // Restock only resellable, non-quarantined lines — one 'return'
      // movement each, referencing the return record.
      for (const line of lines) {
        if (!line.resellable || line.quarantineInstead) continue;
        await applyStockDelta(tx, {
          businessId,
          branchId: sale.branchId,
          productId: line.productId,
          variantId: line.variantId,
          qtyDelta: line.qty,
          type: 'return',
          reason: `Return ${ret.id} — ${line.reason}`,
          referenceId: ret.id,
          referenceType: 'return',
          performedBy: actor.displayName,
        });
      }
      return ret;
    });
  }

  // -- offline sync & reconciliation -----------------------------------------------------

  async listPendingTransactions(): Promise<OfflineTransaction[]> {
    return this.queue.list();
  }

  /**
   * Drain the pending queue through the demo sync engine. Each transaction is
   * re-validated against authoritative stock; insufficient stock rejects the
   * sync and opens a reconciliation exception — the pending record is kept.
   */
  async syncPending(): Promise<{ synced: number; rejected: number; remaining: number }> {
    const countByState = (list: OfflineTransaction[]) => ({
      synced: list.filter((t) => t.state === 'synced').length,
      rejected: list.filter((t) => t.state === 'rejected' || t.state === 'conflict').length,
      remaining: list.filter((t) => t.state === 'pending' || t.state === 'syncing').length,
    });
    const before = countByState(await this.queue.list());
    await this.queue.processPending(this.syncSubmitter());
    const after = countByState(await this.queue.list());
    return {
      synced: after.synced - before.synced,
      rejected: after.rejected - before.rejected,
      remaining: after.remaining,
    };
  }

  /**
   * The demo "server": re-validates the payload against current catalog and
   * inventory state, then commits through the same atomic path as online
   * checkout. Idempotent — an already-committed clientTransactionId reports
   * accepted without duplicating anything.
   */
  private syncSubmitter(): SyncSubmitter {
    return {
      submit: async (tx): Promise<SyncSubmission> => {
        const payload = tx.payload as OfflineSalePayload;
        try {
          // Idempotent replay: sale already committed for this key.
          const dup = await this.saleForClientTx(tx.businessId, payload.clientTransactionId);
          if (dup) return { outcome: 'accepted', serverTransactionId: dup.id };

          const actor: InventoryActor = {
            userId: payload.cashierId,
            displayName: payload.cashierName,
            permissions: ['pos.access'],
            branchIds: [],
          };
          const sale = await this.commitSale(
            tx.businessId,
            {
              branchId: payload.branchId,
              registerSessionId: payload.registerSessionId,
              lines: payload.lines,
              payment: payload.payment,
              payments: payload.payments,
              clientTransactionId: payload.clientTransactionId,
            },
            actor,
          );
          return { outcome: 'accepted', serverTransactionId: sale.id };
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Sync failed';
          if (this.isPermanentRejection(error)) {
            await this.openException(tx, payload, message);
            return { outcome: 'rejected', reason: message };
          }
          return { outcome: 'retryable', reason: message };
        }
      },
    };
  }

  /**
   * Permanent failures can never succeed on retry — the payload is immutable
   * and the underlying record state (product, price, stock rules) will not
   * change by resubmitting. These reject the transaction and open a
   * reconciliation exception instead of looping forever as 'retryable'.
   * CONFLICT errors (e.g. register session closed) stay retryable because
   * reopening the session legitimately resolves them.
   */
  private isPermanentRejection(error: unknown): boolean {
    const code = (error as { code?: string } | null)?.code;
    return code === 'VALIDATION' || code === 'NOT_FOUND' || code === 'FORBIDDEN';
  }

  private async saleForClientTx(
    businessId: string,
    clientTransactionId: string,
  ): Promise<Sale | undefined> {
    const sales = await this.db.getAll<Sale>(DEMO_STORES.sales, businessId);
    return sales.find((s) => s.clientTransactionId === clientTransactionId);
  }

  /** Create (or refresh) a reconciliation exception for a rejected sync. */
  private async openException(
    tx: OfflineTransaction,
    payload: OfflineSalePayload,
    reason: string,
  ): Promise<void> {
    const failing = payload.lines[0]!;
    const product = await this.db.get<Product>(DEMO_STORES.products, failing.productId);
    const bal = await this.db.get<StockBalance>(
      DEMO_STORES.stockBalances,
      balanceId(tx.businessId, tx.branchId, failing.productId, failing.variantId),
    );
    const variant = failing.variantId
      ? product?.variants.find((v) => v.id === failing.variantId)
      : undefined;
    const exception: ReconciliationException = {
      id: uid('exc'),
      businessId: tx.businessId,
      branchId: tx.branchId,
      clientTransactionId: tx.clientTransactionId,
      cashierName: payload.cashierName,
      summary: payload.lines
        .map((l) => {
          const p = l.productId === failing.productId ? product : undefined;
          return `${l.qty}× ${p?.name ?? l.productId}`;
        })
        .join(', '),
      productName: product?.name ?? failing.productId,
      variantName: variant?.name,
      requestedQty: failing.qty,
      availableQty: bal ? availableOf(bal) : 0,
      reason,
      attempts: tx.attempts,
      status: 'open',
      createdAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.reconciliationExceptions, exception);
  }

  async listExceptions(businessId: string): Promise<ReconciliationException[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<ReconciliationException>(
      DEMO_STORES.reconciliationExceptions,
      businessId,
    );
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async resolveException(
    businessId: string,
    exceptionId: string,
    input: { resolution: 'written_off' | 'stock_replenished'; notes?: string },
  ): Promise<ReconciliationException> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const exception = await this.db.get<ReconciliationException>(
      DEMO_STORES.reconciliationExceptions,
      exceptionId,
    );
    if (!exception || exception.businessId !== businessId) {
      throw new DemoSalesError('Exception not found', 'NOT_FOUND');
    }
    this.assertBranchScope(actor, exception.branchId);
    if (exception.status !== 'open') {
      throw new DemoSalesError('Exception is already resolved', 'CONFLICT');
    }

    const txRecord = await this.queue.get(exception.clientTransactionId);
    const payload = txRecord?.payload as OfflineSalePayload | undefined;

    if (input.resolution === 'stock_replenished') {
      // Restock the reported shortfall so a retry can succeed. This is an
      // explicit, audited manager decision — not a silent stock creation.
      if (!payload) {
        throw new DemoSalesError('Original transaction payload is missing', 'CONFLICT');
      }
      await this.db.transact(
        [DEMO_STORES.products, DEMO_STORES.stockBalances, DEMO_STORES.stockMovements],
        async (tx) => {
          // Replenish EVERY line's shortfall — a multi-line offline sale must
          // not leave later lines unreplenished (previously only lines[0]).
          for (const line of payload.lines) {
            await applyStockDelta(tx, {
              businessId,
              branchId: exception.branchId,
              productId: line.productId,
              variantId: line.variantId,
              qtyDelta: line.qty,
              type: 'adjustment',
              reason: `Reconciliation restock for ${exception.clientTransactionId}`,
              referenceId: exception.id,
              referenceType: 'manual',
              performedBy: actor.displayName,
              notes: input.notes,
            });
          }
        },
      );
    }

    const resolved: ReconciliationException = {
      ...exception,
      status: 'resolved',
      resolution: input.resolution,
      resolutionNotes: input.notes,
      resolvedBy: actor.userId,
      resolvedByName: actor.displayName,
      resolvedAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.reconciliationExceptions, resolved);
    return resolved;
  }

  /** Requeue a rejected/conflicted transaction for one audited retry. */
  async retryTransaction(clientTransactionId: string): Promise<void> {
    await this.ensureSeeded();
    await this.requireActor(TILL_PERMS);
    const tx = await this.queue.get(clientTransactionId);
    if (!tx) throw new DemoSalesError('Transaction not found', 'NOT_FOUND');
    if (tx.state === 'pending') return; // already queued for the next drain
    if (tx.state !== 'rejected' && tx.state !== 'conflict') {
      throw new DemoSalesError(
        'Only rejected or conflicted transactions can be retried',
        'VALIDATION',
      );
    }
    const syncing = await this.queue.markSyncing(clientTransactionId);
    if (!syncing || syncing.state !== 'syncing') {
      throw new DemoSalesError('Retry limit reached for this transaction', 'CONFLICT');
    }
    const submission = await this.syncSubmitter().submit(syncing);
    switch (submission.outcome) {
      case 'accepted':
        await this.queue.markSynced(clientTransactionId, submission.serverTransactionId);
        break;
      case 'rejected':
        await this.queue.markRejected(clientTransactionId, submission.reason);
        break;
      case 'conflict':
        await this.queue.markConflict(clientTransactionId, submission.reason);
        break;
      case 'retryable':
        await this.queue.markRetryable(clientTransactionId, submission.reason);
        break;
    }
  }

  private async mustGetSession(businessId: string, id: string): Promise<RegisterSession> {
    const s = await this.db.get<RegisterSession>(DEMO_STORES.registerSessions, id);
    if (!s || s.businessId !== businessId) {
      throw new DemoSalesError('Register session not found', 'NOT_FOUND');
    }
    return s;
  }
}

function compareSales(a: Sale, b: Sale, sort: string): number {
  switch (sort) {
    case 'date':
      return a.createdAt.localeCompare(b.createdAt);
    case 'total':
      return a.total - b.total;
    case 'receipt':
      return a.receiptNo.localeCompare(b.receiptNo);
    default:
      return 0;
  }
}

import {
  DEMO_ENVIRONMENT,
  DEMO_STORES,
  getDemoDatabase,
  type DemoDatabase,
  type DemoTransaction,
} from '../../../lib/demo/idb';
import type { Product } from '../../catalog/api/catalog.types';
import { buildInventorySeed } from './inventory.seed';
import type { InventoryService } from './inventory.service';
import {
  availableOf,
  stockStatusOf,
  type AdjustmentInput,
  type BalancePage,
  type BalanceQuery,
  type ExpiryReport,
  type ExpiryReportInput,
  type InventorySummary,
  type MovementPage,
  type MovementQuery,
  type ReceivingInput,
  type ReceivingInspectionInput,
  type ReceivingRecord,
  type StockBalance,
  type StockMovement,
  type Stocktake,
  type StocktakeInput,
  type StockTransfer,
  type TransferInput,
} from './inventory.types';

export const INVENTORY_SEED_META_KEY = 'inventory.seedVersion';
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const EXPIRING_SOON_DAYS = 90;

export class DemoInventoryError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_FOUND' | 'VALIDATION' | 'FORBIDDEN' | 'CONFLICT' | 'DEMO_ONLY',
  ) {
    super(message);
    this.name = 'DemoInventoryError';
  }
}

/**
 * The acting user for a service call. Pages obtain this from session +
 * workspace contexts; tests inject fixed actors. `branchIds` scopes physical
 * operations for non-owner roles (manager = assigned branches only).
 */
export interface InventoryActor {
  userId: string;
  displayName: string;
  permissions: readonly string[];
  branchIds?: string[];
}

/** Permissions that may VIEW inventory records (any inventory role). */
const VIEW_PERMS = ['inventory.manage', 'inventory.records', 'inventory.physical'];
/** Physical operations: owner (manage) or manager (physical). Admin excluded. */
const PHYSICAL_PERMS = ['inventory.manage', 'inventory.physical'];
/** Approval/oversight authority: owner only. */
const APPROVE_PERMS = ['inventory.manage'];

const INVENTORY_STORES = [
  DEMO_STORES.stockBalances,
  DEMO_STORES.stockMovements,
  DEMO_STORES.stocktakes,
  DEMO_STORES.transfers,
  DEMO_STORES.receivingRecords,
  DEMO_STORES.expiryReports,
] as const;

export function balanceId(
  businessId: string,
  branchId: string,
  productId: string,
  variantId?: string,
): string {
  return `${businessId}|${branchId}|${productId}|${variantId ?? '-'}`;
}

/**
 * Rebuilds every inventory store from the demo seed and stamps the current
 * seedVersion. Shared with DemoSalesService — POS sellable/checkout reads
 * stockBalances, so the till must be able to seed inventory even when no
 * inventory page has been visited yet (e.g. a cashier landing on /pos).
 */
export async function reseedInventorySeed(db: DemoDatabase): Promise<void> {
  await db.clearStores([...INVENTORY_STORES]);
  const seed = buildInventorySeed();
  await db.bulkPut(DEMO_STORES.stockBalances, seed.balances);
  await db.bulkPut(DEMO_STORES.stockMovements, seed.movements);
  await db.bulkPut(DEMO_STORES.stocktakes, seed.stocktakes);
  await db.bulkPut(DEMO_STORES.transfers, seed.transfers);
  await db.bulkPut(DEMO_STORES.receivingRecords, seed.receivingRecords);
  await db.bulkPut(DEMO_STORES.expiryReports, seed.expiryReports);
  await db.setMeta(INVENTORY_SEED_META_KEY, DEMO_ENVIRONMENT.seedVersion);
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface ProductInfo {
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  categoryId?: string;
  industry: string;
  reorderLevel?: number;
}

function nowIso(): string {
  return new Date().toISOString();
}

/**
 * IndexedDB-backed InventoryService — the demo implementation and the single
 * authority for stock mutations.
 *
 * Every balance change is written together with its StockMovement inside one
 * `DemoDatabase.transact` call, so balances and audit records can never
 * diverge and failed operations leave no partial state. Movements are
 * append-only: the port exposes no update/delete for them.
 *
 * Permission checks mirror ROLE_PERMISSIONS: physical operations require
 * `inventory.manage` (owner) or `inventory.physical` (manager);
 * approvals/reconciliation require `inventory.manage`; the legacy
 * `inventory.records` grant remains read-only visibility for any actor
 * that still holds it.
 */
export class DemoInventoryService implements InventoryService {
  private readonly db: DemoDatabase;
  private readonly resolveActor: () => Promise<InventoryActor | null>;
  private seeded: Promise<void> | null = null;

  constructor(
    db: DemoDatabase = getDemoDatabase(),
    resolveActor: (() => Promise<InventoryActor | null>) | InventoryActor | null = null,
  ) {
    this.db = db;
    if (typeof resolveActor === 'function') {
      this.resolveActor = resolveActor;
    } else {
      const fixed = resolveActor;
      this.resolveActor = async () => fixed;
    }
  }

  // -- seeding -------------------------------------------------------------

  private ensureSeeded(): Promise<void> {
    this.seeded ??= this.db
      .getMeta<number>(INVENTORY_SEED_META_KEY)
      .then(async (version) => {
        if (version === DEMO_ENVIRONMENT.seedVersion) return;
        await this.reseed();
      })
      .catch((error) => {
        this.seeded = null;
        throw error;
      });
    return this.seeded;
  }

  private async reseed(): Promise<void> {
    await reseedInventorySeed(this.db);
  }

  async resetDemoData(): Promise<void> {
    const actor = await this.requireActor(PHYSICAL_PERMS.concat(APPROVE_PERMS));
    void actor;
    await this.reseed();
    this.seeded = Promise.resolve();
  }

  // -- actor & permission helpers -------------------------------------------

  private async actor(): Promise<InventoryActor | null> {
    return this.resolveActor();
  }

  private async requireActor(perms: readonly string[]): Promise<InventoryActor> {
    const actor = await this.actor();
    if (!actor) throw new DemoInventoryError('Authentication required', 'FORBIDDEN');
    if (!perms.some((p) => actor.permissions.includes(p))) {
      throw new DemoInventoryError('You do not have permission for this operation', 'FORBIDDEN');
    }
    return actor;
  }

  /** Business-wide actors (inventory.manage) skip branch scoping. */
  private assertBranchScope(actor: InventoryActor, branchId: string): void {
    if (actor.permissions.includes('inventory.manage')) return;
    const assigned = actor.branchIds ?? [];
    if (!assigned.includes(branchId)) {
      throw new DemoInventoryError('This branch is not assigned to you', 'FORBIDDEN');
    }
  }

  // -- balances --------------------------------------------------------------

  async listBalances(businessId: string, query: BalanceQuery = {}): Promise<BalancePage> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    let items = await this.db.getAll<StockBalance>(DEMO_STORES.stockBalances, businessId);

    if (query.branchId) items = items.filter((b) => b.branchId === query.branchId);
    if (query.categoryId) items = items.filter((b) => b.categoryId === query.categoryId);
    if (query.industry) items = items.filter((b) => b.industry === query.industry);
    const q = query.q?.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (b) =>
          b.productName.toLowerCase().includes(q) ||
          b.productSku.toLowerCase().includes(q) ||
          (b.variantName ?? '').toLowerCase().includes(q) ||
          (b.variantSku ?? '').toLowerCase().includes(q),
      );
    }
    if (query.status && query.status !== 'all') {
      items = items.filter((b) => stockStatusOf(b) === query.status);
    } else {
      // Hide fully-empty rows by default? No — keep them; status filter handles it.
    }

    const dir = query.sort?.startsWith('-') ? -1 : 1;
    const sortKey = (query.sort ?? 'name').replace(/^-/, '');
    items = [...items].sort((a, b) => compareBalances(a, b, sortKey) * dir);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
  }

  /**
   * Internal: every balance for a business, unpaginated. Used by the catalog
   * stock overlay — not part of the InventoryService port (pages must use
   * the paginated listBalances).
   */
  async allBalances(businessId: string): Promise<StockBalance[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    return this.db.getAll<StockBalance>(DEMO_STORES.stockBalances, businessId);
  }

  async getBalance(
    businessId: string,
    branchId: string,
    productId: string,
    variantId?: string,
  ): Promise<StockBalance | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const bal = await this.db.get<StockBalance>(
      DEMO_STORES.stockBalances,
      balanceId(businessId, branchId, productId, variantId),
    );
    return bal && bal.businessId === businessId ? bal : null;
  }

  /**
   * Catalog-internal hook: create zero-stock balances for every branch a
   * product covers — one base balance plus one per variant, mirroring the
   * seed shape. Idempotent (existing balances are never overwritten) and
   * records NO movement, because initialization is not a stock event.
   *
   * Not part of the InventoryService interface: only the catalog service
   * calls this, right after writing a product, so the item is visible in
   * inventory and POS stock checks immediately.
   */
  async ensureBalancesForProduct(businessId: string, product: Product): Promise<void> {
    await this.ensureSeeded();
    const now = nowIso();
    const targets: { branchId: string; variantId?: string }[] = [];
    for (const s of product.stockByBranch) targets.push({ branchId: s.branchId });
    for (const v of product.variants) {
      for (const s of v.stockByBranch) targets.push({ branchId: s.branchId, variantId: v.id });
    }
    for (const t of targets) {
      const id = balanceId(businessId, t.branchId, product.id, t.variantId);
      const existing = await this.db.get<StockBalance>(DEMO_STORES.stockBalances, id);
      if (existing) continue;
      const info = await this.productInfo(null, businessId, product.id, t.variantId);
      await this.db.put<StockBalance>(DEMO_STORES.stockBalances, {
        id,
        businessId,
        branchId: t.branchId,
        productId: product.id,
        variantId: t.variantId,
        ...info,
        onHand: 0,
        reserved: 0,
        quarantined: 0,
        reorderLevel: info.reorderLevel,
        updatedAt: now,
      });
    }
  }

  // -- adjustments & movements -------------------------------------------------

  async adjustStock(businessId: string, input: AdjustmentInput): Promise<StockMovement> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    this.assertBranchScope(actor, input.branchId);
    this.validateAdjustment(input);

    return this.db.transact(
      [DEMO_STORES.products, DEMO_STORES.stockBalances, DEMO_STORES.stockMovements],
      async (tx) => {
        const info = await this.productInfo(tx, businessId, input.productId, input.variantId);
        const id = balanceId(businessId, input.branchId, input.productId, input.variantId);
        const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
        const before = existing?.onHand ?? 0;
        const reserved = existing?.reserved ?? 0;
        const after = before + input.qtyDelta;
        if (after < 0 || after < reserved) {
          throw new DemoInventoryError('Adjustment would make stock negative', 'VALIDATION');
        }
        const balance: StockBalance = {
          id,
          businessId,
          branchId: input.branchId,
          productId: input.productId,
          variantId: input.variantId,
          ...info,
          onHand: after,
          reserved,
          quarantined: existing?.quarantined ?? 0,
          reorderLevel: info.reorderLevel,
          updatedAt: nowIso(),
        };
        const movement = this.movementRecord({
          businessId,
          branchId: input.branchId,
          productId: input.productId,
          variantId: input.variantId,
          type: 'adjustment',
          qtyDelta: input.qtyDelta,
          onHandBefore: before,
          onHandAfter: after,
          reason: input.reason,
          performedBy: actor.displayName,
          notes: input.notes,
          info,
        });
        tx.put(DEMO_STORES.stockBalances, balance);
        tx.put(DEMO_STORES.stockMovements, movement);
        return movement;
      },
    );
  }

  async listMovements(businessId: string, query: MovementQuery = {}): Promise<MovementPage> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    let items = await this.db.getAll<StockMovement>(DEMO_STORES.stockMovements, businessId);

    if (query.branchId) items = items.filter((m) => m.branchId === query.branchId);
    if (query.productId) items = items.filter((m) => m.productId === query.productId);
    if (query.type && query.type !== 'all') items = items.filter((m) => m.type === query.type);
    if (query.from) items = items.filter((m) => m.createdAt >= query.from!);
    if (query.to) items = items.filter((m) => m.createdAt <= `${query.to}T23:59:59.999Z`);
    const q = query.q?.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (m) =>
          m.productName.toLowerCase().includes(q) ||
          m.productSku.toLowerCase().includes(q) ||
          (m.variantName ?? '').toLowerCase().includes(q) ||
          m.performedBy.toLowerCase().includes(q),
      );
    }
    items = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
  }

  // -- stocktakes -----------------------------------------------------------------

  async listStocktakes(businessId: string): Promise<Stocktake[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<Stocktake>(DEMO_STORES.stocktakes, businessId);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getStocktake(businessId: string, stocktakeId: string): Promise<Stocktake | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const st = await this.db.get<Stocktake>(DEMO_STORES.stocktakes, stocktakeId);
    return st && st.businessId === businessId ? st : null;
  }

  async createStocktake(businessId: string, input: StocktakeInput): Promise<Stocktake> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    this.assertBranchScope(actor, input.branchId);

    const existing = await this.db.getAll<Stocktake>(DEMO_STORES.stocktakes, businessId);
    const duplicate = existing.find(
      (s) =>
        s.branchId === input.branchId &&
        ['draft', 'in_progress', 'pending_review'].includes(s.status),
    );
    if (duplicate) {
      throw new DemoInventoryError(
        'An active stocktake already exists for this branch',
        'CONFLICT',
      );
    }

    const balances = await this.db.getAll<StockBalance>(DEMO_STORES.stockBalances, businessId);
    const wanted = input.productIds ? new Set(input.productIds) : null;
    const lines = balances
      .filter((b) => b.branchId === input.branchId && (!wanted || wanted.has(b.productId)))
      .map((b) => ({
        productId: b.productId,
        variantId: b.variantId,
        productName: b.productName,
        productSku: b.productSku,
        variantName: b.variantName,
        expectedQty: b.onHand,
      }));
    if (lines.length === 0) {
      throw new DemoInventoryError('No stocked products in scope for this stocktake', 'VALIDATION');
    }

    const stocktake: Stocktake = {
      id: uid('st'),
      businessId,
      branchId: input.branchId,
      status: 'draft',
      scope: wanted ? 'partial' : 'full',
      createdBy: actor.displayName,
      notes: input.notes,
      lines,
      createdAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.stocktakes, stocktake);
    return stocktake;
  }

  async submitStocktakeCounts(
    businessId: string,
    stocktakeId: string,
    counts: { productId: string; variantId?: string; countedQty: number; note?: string }[],
  ): Promise<Stocktake> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const stocktake = await this.mustGetStocktake(businessId, stocktakeId);
    this.assertBranchScope(actor, stocktake.branchId);
    if (!['draft', 'in_progress'].includes(stocktake.status)) {
      throw new DemoInventoryError('Counts can only be entered before review', 'VALIDATION');
    }
    for (const c of counts) {
      if (!Number.isInteger(c.countedQty) || c.countedQty < 0) {
        throw new DemoInventoryError(
          'Counted quantities must be non-negative integers',
          'VALIDATION',
        );
      }
    }

    const byKey = new Map(counts.map((c) => [`${c.productId}|${c.variantId ?? '-'}`, c]));
    const lines = stocktake.lines.map((line) => {
      const count = byKey.get(`${line.productId}|${line.variantId ?? '-'}`);
      if (!count) return line;
      return {
        ...line,
        countedQty: count.countedQty,
        variance: count.countedQty - line.expectedQty,
        note: count.note,
      };
    });

    const updated: Stocktake = {
      ...stocktake,
      lines,
      status: 'in_progress',
      startedAt: stocktake.startedAt ?? nowIso(),
    };
    await this.db.put(DEMO_STORES.stocktakes, updated);
    return updated;
  }

  async submitStocktake(businessId: string, stocktakeId: string): Promise<Stocktake> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const stocktake = await this.mustGetStocktake(businessId, stocktakeId);
    this.assertBranchScope(actor, stocktake.branchId);
    if (stocktake.status !== 'in_progress') {
      throw new DemoInventoryError('Stocktake must be in progress before submission', 'VALIDATION');
    }
    const uncounted = stocktake.lines.filter((l) => l.countedQty === undefined);
    if (uncounted.length > 0) {
      throw new DemoInventoryError(
        `${uncounted.length} line(s) still need a physical count`,
        'VALIDATION',
      );
    }
    const updated: Stocktake = { ...stocktake, status: 'pending_review', submittedAt: nowIso() };
    await this.db.put(DEMO_STORES.stocktakes, updated);
    return updated;
  }

  async approveStocktake(businessId: string, stocktakeId: string): Promise<Stocktake> {
    await this.ensureSeeded();
    const actor = await this.requireActor(APPROVE_PERMS);
    const stocktake = await this.mustGetStocktake(businessId, stocktakeId);
    if (stocktake.status !== 'pending_review') {
      throw new DemoInventoryError('Only stocktakes pending review can be approved', 'VALIDATION');
    }

    // Post corrections atomically: delta is counted vs CURRENT on-hand so
    // intervening movements can't corrupt the reconciliation.
    const updated = await this.db.transact(
      [
        DEMO_STORES.products,
        DEMO_STORES.stocktakes,
        DEMO_STORES.stockBalances,
        DEMO_STORES.stockMovements,
      ],
      async (tx) => {
        const fresh = await tx.get<Stocktake>(DEMO_STORES.stocktakes, stocktakeId);
        if (!fresh || fresh.status !== 'pending_review') {
          throw new DemoInventoryError('Stocktake is no longer pending review', 'CONFLICT');
        }
        const movements: StockMovement[] = [];
        for (const line of fresh.lines) {
          if (line.countedQty === undefined || line.variance === 0) continue;
          const id = balanceId(businessId, fresh.branchId, line.productId, line.variantId);
          const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
          const info = await this.productInfo(tx, businessId, line.productId, line.variantId);
          const before = existing?.onHand ?? 0;
          const after = line.countedQty!;
          const balance: StockBalance = {
            id,
            businessId,
            branchId: fresh.branchId,
            productId: line.productId,
            variantId: line.variantId,
            ...info,
            onHand: after,
            reserved: existing?.reserved ?? 0,
            quarantined: existing?.quarantined ?? 0,
            reorderLevel: info.reorderLevel,
            updatedAt: nowIso(),
          };
          tx.put(DEMO_STORES.stockBalances, balance);
          movements.push(
            this.movementRecord({
              businessId,
              branchId: fresh.branchId,
              productId: line.productId,
              variantId: line.variantId,
              type: 'stocktake',
              qtyDelta: after - before,
              onHandBefore: before,
              onHandAfter: after,
              reason: `Stocktake ${fresh.id} correction`,
              referenceId: fresh.id,
              referenceType: 'stocktake',
              performedBy: actor.displayName,
              notes: line.note,
              info,
            }),
          );
        }
        for (const m of movements) tx.put(DEMO_STORES.stockMovements, m);
        const done: Stocktake = {
          ...fresh,
          status: 'completed',
          reviewedBy: actor.displayName,
          completedAt: nowIso(),
        };
        tx.put(DEMO_STORES.stocktakes, done);
        return done;
      },
    );
    void updated;
    return this.mustGetStocktake(businessId, stocktakeId);
  }

  async cancelStocktake(businessId: string, stocktakeId: string): Promise<Stocktake> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS.concat(APPROVE_PERMS));
    const stocktake = await this.mustGetStocktake(businessId, stocktakeId);
    this.assertBranchScope(actor, stocktake.branchId);
    if (stocktake.status === 'completed') {
      throw new DemoInventoryError('Completed stocktakes cannot be cancelled', 'VALIDATION');
    }
    const updated: Stocktake = { ...stocktake, status: 'cancelled' };
    await this.db.put(DEMO_STORES.stocktakes, updated);
    return updated;
  }

  // -- transfers -------------------------------------------------------------------

  async listTransfers(businessId: string): Promise<StockTransfer[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<StockTransfer>(DEMO_STORES.transfers, businessId);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getTransfer(businessId: string, transferId: string): Promise<StockTransfer | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const t = await this.db.get<StockTransfer>(DEMO_STORES.transfers, transferId);
    return t && t.businessId === businessId ? t : null;
  }

  async createTransfer(businessId: string, input: TransferInput): Promise<StockTransfer> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    this.assertTransferBranches(actor, input.fromBranchId, input.toBranchId);
    if (input.fromBranchId === input.toBranchId) {
      throw new DemoInventoryError('Source and destination branches must differ', 'VALIDATION');
    }
    if (!input.lines.length) {
      throw new DemoInventoryError('Add at least one product line', 'VALIDATION');
    }
    for (const line of input.lines) {
      if (!Number.isInteger(line.qty) || line.qty <= 0) {
        throw new DemoInventoryError('Transfer quantities must be positive integers', 'VALIDATION');
      }
      await this.productInfo(null, businessId, line.productId, line.variantId);
    }

    const balances = await this.db.getAll<StockBalance>(DEMO_STORES.stockBalances, businessId);
    const lines = input.lines.map((line) => {
      const bal = balances.find(
        (b) =>
          b.branchId === input.fromBranchId &&
          b.productId === line.productId &&
          (b.variantId ?? undefined) === (line.variantId ?? undefined),
      );
      if (!bal) {
        throw new DemoInventoryError(
          `No stock record for ${line.productId} at the source branch`,
          'VALIDATION',
        );
      }
      if (availableOf(bal) < line.qty) {
        throw new DemoInventoryError(
          `Insufficient available stock for ${bal.productName}${bal.variantName ? ` (${bal.variantName})` : ''}`,
          'VALIDATION',
        );
      }
      return {
        productId: bal.productId,
        variantId: bal.variantId,
        productName: bal.productName,
        productSku: bal.productSku,
        variantName: bal.variantName,
        qty: line.qty,
      };
    });

    const transfer: StockTransfer = {
      id: uid('tr'),
      businessId,
      fromBranchId: input.fromBranchId,
      toBranchId: input.toBranchId,
      status: 'requested',
      lines,
      requestedBy: actor.displayName,
      notes: input.notes,
      createdAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.transfers, transfer);
    return transfer;
  }

  async approveTransfer(businessId: string, transferId: string): Promise<StockTransfer> {
    await this.ensureSeeded();
    const actor = await this.requireActor(APPROVE_PERMS);
    const transfer = await this.mustGetTransfer(businessId, transferId);
    if (transfer.status !== 'requested') {
      throw new DemoInventoryError('Only requested transfers can be approved', 'VALIDATION');
    }
    const updated: StockTransfer = {
      ...transfer,
      status: 'approved',
      approvedBy: actor.displayName,
      approvedAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.transfers, updated);
    return updated;
  }

  async dispatchTransfer(businessId: string, transferId: string): Promise<StockTransfer> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const transfer = await this.mustGetTransfer(businessId, transferId);
    this.assertBranchScope(actor, transfer.fromBranchId);
    if (transfer.status !== 'approved') {
      throw new DemoInventoryError('Only approved transfers can be dispatched', 'VALIDATION');
    }

    // Source deduction + movements in one transaction — totals preserved:
    // destination credit happens at receiveTransfer.
    return this.db.transact(
      [
        DEMO_STORES.products,
        DEMO_STORES.transfers,
        DEMO_STORES.stockBalances,
        DEMO_STORES.stockMovements,
      ],
      async (tx) => {
        const fresh = await tx.get<StockTransfer>(DEMO_STORES.transfers, transferId);
        if (!fresh || fresh.status !== 'approved') {
          throw new DemoInventoryError('Transfer is no longer approved', 'CONFLICT');
        }
        for (const line of fresh.lines) {
          const id = balanceId(businessId, fresh.fromBranchId, line.productId, line.variantId);
          const bal = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
          const before = bal?.onHand ?? 0;
          const after = before - line.qty;
          if (after < 0 || after < (bal?.reserved ?? 0)) {
            throw new DemoInventoryError(
              `Insufficient stock to dispatch ${line.productName}`,
              'VALIDATION',
            );
          }
          const info = await this.productInfo(tx, businessId, line.productId, line.variantId);
          tx.put(DEMO_STORES.stockBalances, {
            id,
            businessId,
            branchId: fresh.fromBranchId,
            productId: line.productId,
            variantId: line.variantId,
            ...info,
            onHand: after,
            reserved: bal?.reserved ?? 0,
            quarantined: bal?.quarantined ?? 0,
            reorderLevel: info.reorderLevel,
            updatedAt: nowIso(),
          });
          tx.put(
            DEMO_STORES.stockMovements,
            this.movementRecord({
              businessId,
              branchId: fresh.fromBranchId,
              productId: line.productId,
              variantId: line.variantId,
              type: 'transfer_out',
              qtyDelta: -line.qty,
              onHandBefore: before,
              onHandAfter: after,
              reason: `Transfer ${fresh.id} → ${fresh.toBranchId}`,
              referenceId: fresh.id,
              referenceType: 'transfer',
              performedBy: actor.displayName,
              info,
            }),
          );
        }
        const done: StockTransfer = {
          ...fresh,
          status: 'in_transit',
          dispatchedBy: actor.displayName,
          dispatchedAt: nowIso(),
        };
        tx.put(DEMO_STORES.transfers, done);
        return done;
      },
    );
  }

  async receiveTransfer(businessId: string, transferId: string): Promise<StockTransfer> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const transfer = await this.mustGetTransfer(businessId, transferId);
    this.assertBranchScope(actor, transfer.toBranchId);
    if (transfer.status !== 'in_transit') {
      throw new DemoInventoryError('Only in-transit transfers can be received', 'VALIDATION');
    }

    return this.db.transact(
      [
        DEMO_STORES.products,
        DEMO_STORES.transfers,
        DEMO_STORES.stockBalances,
        DEMO_STORES.stockMovements,
      ],
      async (tx) => {
        const fresh = await tx.get<StockTransfer>(DEMO_STORES.transfers, transferId);
        if (!fresh || fresh.status !== 'in_transit') {
          throw new DemoInventoryError('Transfer is no longer in transit', 'CONFLICT');
        }
        for (const line of fresh.lines) {
          const id = balanceId(businessId, fresh.toBranchId, line.productId, line.variantId);
          const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
          const info = await this.productInfo(tx, businessId, line.productId, line.variantId);
          const before = existing?.onHand ?? 0;
          const after = before + line.qty;
          tx.put(DEMO_STORES.stockBalances, {
            id,
            businessId,
            branchId: fresh.toBranchId,
            productId: line.productId,
            variantId: line.variantId,
            ...info,
            onHand: after,
            reserved: existing?.reserved ?? 0,
            quarantined: existing?.quarantined ?? 0,
            reorderLevel: info.reorderLevel,
            updatedAt: nowIso(),
          });
          tx.put(
            DEMO_STORES.stockMovements,
            this.movementRecord({
              businessId,
              branchId: fresh.toBranchId,
              productId: line.productId,
              variantId: line.variantId,
              type: 'transfer_in',
              qtyDelta: line.qty,
              onHandBefore: before,
              onHandAfter: after,
              reason: `Transfer ${fresh.id} from ${fresh.fromBranchId}`,
              referenceId: fresh.id,
              referenceType: 'transfer',
              performedBy: actor.displayName,
              info,
            }),
          );
        }
        const done: StockTransfer = {
          ...fresh,
          status: 'received',
          receivedBy: actor.displayName,
          receivedAt: nowIso(),
        };
        tx.put(DEMO_STORES.transfers, done);
        return done;
      },
    );
  }

  async cancelTransfer(businessId: string, transferId: string): Promise<StockTransfer> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS.concat(APPROVE_PERMS));
    const transfer = await this.mustGetTransfer(businessId, transferId);
    this.assertBranchScope(actor, transfer.fromBranchId);
    if (!['draft', 'requested', 'approved'].includes(transfer.status)) {
      throw new DemoInventoryError('Only pre-dispatch transfers can be cancelled', 'VALIDATION');
    }
    const updated: StockTransfer = { ...transfer, status: 'cancelled' };
    await this.db.put(DEMO_STORES.transfers, updated);
    return updated;
  }

  // -- receiving & inspection ---------------------------------------------------------

  async listReceiving(businessId: string): Promise<ReceivingRecord[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<ReceivingRecord>(DEMO_STORES.receivingRecords, businessId);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getReceiving(businessId: string, receivingId: string): Promise<ReceivingRecord | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const r = await this.db.get<ReceivingRecord>(DEMO_STORES.receivingRecords, receivingId);
    return r && r.businessId === businessId ? r : null;
  }

  async createReceiving(businessId: string, input: ReceivingInput): Promise<ReceivingRecord> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    this.assertBranchScope(actor, input.branchId);
    if (!input.lines.length) {
      throw new DemoInventoryError('Add at least one product line', 'VALIDATION');
    }
    const infos = new Map<string, ProductInfo>();
    for (const line of input.lines) {
      if (!Number.isInteger(line.expectedQty) || line.expectedQty < 0) {
        throw new DemoInventoryError(
          'Expected quantities must be non-negative integers',
          'VALIDATION',
        );
      }
      if (!Number.isInteger(line.deliveredQty) || line.deliveredQty < 0) {
        throw new DemoInventoryError(
          'Delivered quantities must be non-negative integers',
          'VALIDATION',
        );
      }
      const info = await this.productInfo(null, businessId, line.productId, line.variantId);
      infos.set(`${line.productId}|${line.variantId ?? '-'}`, info);
    }

    const lines = input.lines.map((line) => {
      const key = `${line.productId}|${line.variantId ?? '-'}`;
      const info = infos.get(key)!;
      return {
        productId: line.productId,
        variantId: line.variantId,
        productName: info.productName,
        productSku: info.productSku,
        variantName: info.variantName,
        expectedQty: line.expectedQty,
        deliveredQty: line.deliveredQty,
        acceptedQty: 0,
        rejectedQty: 0,
        unitCost: line.unitCost,
        batchNumber: line.batchNumber,
        expiryDate: line.expiryDate,
      };
    });

    const record: ReceivingRecord = {
      id: uid('rcv'),
      businessId,
      branchId: input.branchId,
      reference: input.reference,
      purchaseOrderId: input.purchaseOrderId,
      status: 'pending',
      lines,
      createdBy: actor.displayName,
      notes: input.notes,
      createdAt: nowIso(),
    };

    // Auto-generate reference if not provided (REC-YYYY-000001 format)
    if (!record.reference) {
      const year = new Date().getFullYear();
      const allRecords = await this.db.getAll<ReceivingRecord>(
        DEMO_STORES.receivingRecords,
        businessId,
      );
      const yearRecords = allRecords.filter((r) => r.createdAt.startsWith(`${year}`));
      record.reference = `REC-${year}-${String(yearRecords.length + 1).padStart(6, '0')}`;
    }

    // Add reason and supplier reference to notes for demo storage
    const noteParts = [
      input.reference ? `Ref: ${input.reference}` : null,
      input.reason ? `Reason: ${input.reason}` : null,
      input.supplierReference ? `Supplier: ${input.supplierReference}` : null,
      input.reason === 'other' ? input.otherExplanation : null,
      input.notes,
    ].filter(Boolean);
    if (noteParts.length > 0) {
      record.notes = noteParts.join(' | ');
    }

    await this.db.put(DEMO_STORES.receivingRecords, record);
    return record;
  }

  async inspectReceiving(
    businessId: string,
    receivingId: string,
    input: ReceivingInspectionInput,
  ): Promise<ReceivingRecord> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const record = await this.mustGetReceiving(businessId, receivingId);
    this.assertBranchScope(actor, record.branchId);
    if (record.status !== 'pending') {
      throw new DemoInventoryError('This delivery has already been inspected', 'VALIDATION');
    }

    const byKey = new Map(input.lines.map((l) => [`${l.productId}|${l.variantId ?? '-'}`, l]));
    for (const line of record.lines) {
      const inspection = byKey.get(`${line.productId}|${line.variantId ?? '-'}`);
      if (!inspection) continue;
      if (
        !Number.isInteger(inspection.acceptedQty) ||
        !Number.isInteger(inspection.rejectedQty) ||
        inspection.acceptedQty < 0 ||
        inspection.rejectedQty < 0 ||
        inspection.acceptedQty + inspection.rejectedQty !== line.deliveredQty
      ) {
        throw new DemoInventoryError(
          `Accepted + rejected must equal delivered quantity for ${line.productName}`,
          'VALIDATION',
        );
      }
    }

    return this.db.transact(
      [
        DEMO_STORES.products,
        DEMO_STORES.receivingRecords,
        DEMO_STORES.stockBalances,
        DEMO_STORES.stockMovements,
      ],
      async (tx) => {
        const fresh = await tx.get<ReceivingRecord>(DEMO_STORES.receivingRecords, receivingId);
        if (!fresh || fresh.status !== 'pending') {
          throw new DemoInventoryError('Delivery is no longer pending inspection', 'CONFLICT');
        }
        const movements: StockMovement[] = [];
        const lines = fresh.lines.map((line) => {
          const inspection = byKey.get(`${line.productId}|${line.variantId ?? '-'}`);
          if (!inspection) return line;
          return {
            ...line,
            acceptedQty: inspection.acceptedQty,
            rejectedQty: inspection.rejectedQty,
            note: inspection.note,
          };
        });

        // Accepted stock enters inventory via auditable 'receiving' movements;
        // rejected stock never touches balances.
        for (const line of lines) {
          if (!line.acceptedQty) continue;
          const id = balanceId(businessId, fresh.branchId, line.productId, line.variantId);
          const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
          const info = await this.productInfo(tx, businessId, line.productId, line.variantId);
          const before = existing?.onHand ?? 0;
          const after = before + line.acceptedQty;
          tx.put(DEMO_STORES.stockBalances, {
            id,
            businessId,
            branchId: fresh.branchId,
            productId: line.productId,
            variantId: line.variantId,
            ...info,
            onHand: after,
            reserved: existing?.reserved ?? 0,
            quarantined: existing?.quarantined ?? 0,
            reorderLevel: info.reorderLevel,
            updatedAt: nowIso(),
          });
          movements.push(
            this.movementRecord({
              businessId,
              branchId: fresh.branchId,
              productId: line.productId,
              variantId: line.variantId,
              type: 'receiving',
              qtyDelta: line.acceptedQty,
              onHandBefore: before,
              onHandAfter: after,
              reason: `Delivery ${fresh.reference ?? fresh.id} accepted`,
              referenceId: fresh.id,
              referenceType: 'receiving',
              performedBy: actor.displayName,
              notes: line.note,
              info,
            }),
          );
        }
        for (const m of movements) tx.put(DEMO_STORES.stockMovements, m);

        const done: ReceivingRecord = {
          ...fresh,
          lines,
          status: 'completed',
          inspectedBy: actor.displayName,
          inspectedAt: nowIso(),
          notes: input.notes ?? fresh.notes,
        };
        tx.put(DEMO_STORES.receivingRecords, done);
        return done;
      },
    );
  }

  // -- expiry & quarantine (pharmacy) -----------------------------------------------------

  async listExpiryReports(businessId: string): Promise<ExpiryReport[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const items = await this.db.getAll<ExpiryReport>(DEMO_STORES.expiryReports, businessId);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getExpiryReport(businessId: string, reportId: string): Promise<ExpiryReport | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const r = await this.db.get<ExpiryReport>(DEMO_STORES.expiryReports, reportId);
    return r && r.businessId === businessId ? r : null;
  }

  async reportExpiry(businessId: string, input: ExpiryReportInput): Promise<ExpiryReport> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    this.assertBranchScope(actor, input.branchId);
    if (!Number.isInteger(input.reportedQty) || input.reportedQty <= 0) {
      throw new DemoInventoryError('Reported quantity must be a positive integer', 'VALIDATION');
    }
    const info = await this.productInfo(null, businessId, input.productId, input.variantId);
    if (info.industry !== 'pharmacy') {
      throw new DemoInventoryError(
        'Expiry reporting is only available for pharmacy products',
        'VALIDATION',
      );
    }

    const report: ExpiryReport = {
      id: uid('exp'),
      businessId,
      branchId: input.branchId,
      productId: input.productId,
      variantId: input.variantId,
      productName: info.productName,
      productSku: info.productSku,
      variantName: info.variantName,
      batchLabel: input.batchLabel,
      expiryDate: input.expiryDate,
      reportedQty: input.reportedQty,
      status: 'reported',
      reason: input.reason,
      reportedBy: actor.displayName,
      quarantinedQty: 0,
      notes: input.notes,
      createdAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.expiryReports, report);
    return report;
  }

  async verifyExpiry(businessId: string, reportId: string): Promise<ExpiryReport> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const report = await this.mustGetExpiry(businessId, reportId);
    this.assertBranchScope(actor, report.branchId);
    if (report.status !== 'reported') {
      throw new DemoInventoryError('Only reported items can be verified', 'VALIDATION');
    }
    const updated: ExpiryReport = {
      ...report,
      status: 'verified',
      verifiedBy: actor.displayName,
      verifiedAt: nowIso(),
    };
    await this.db.put(DEMO_STORES.expiryReports, updated);
    return updated;
  }

  async quarantineExpiry(
    businessId: string,
    reportId: string,
    qty?: number,
  ): Promise<ExpiryReport> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const report = await this.mustGetExpiry(businessId, reportId);
    this.assertBranchScope(actor, report.branchId);
    if (report.status !== 'verified') {
      throw new DemoInventoryError('Verify the report before quarantining stock', 'VALIDATION');
    }
    const amount = qty ?? report.reportedQty;
    if (!Number.isInteger(amount) || amount <= 0 || amount > report.reportedQty) {
      throw new DemoInventoryError('Quarantine quantity is invalid', 'VALIDATION');
    }

    return this.db.transact(
      [
        DEMO_STORES.products,
        DEMO_STORES.expiryReports,
        DEMO_STORES.stockBalances,
        DEMO_STORES.stockMovements,
      ],
      async (tx) => {
        const fresh = await tx.get<ExpiryReport>(DEMO_STORES.expiryReports, reportId);
        if (!fresh || fresh.status !== 'verified') {
          throw new DemoInventoryError('Report is no longer awaiting quarantine', 'CONFLICT');
        }
        const id = balanceId(businessId, fresh.branchId, fresh.productId, fresh.variantId);
        const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
        const before = existing?.onHand ?? 0;
        if (before < amount) {
          throw new DemoInventoryError('Not enough stock on hand to quarantine', 'VALIDATION');
        }
        const info = await this.productInfo(tx, businessId, fresh.productId, fresh.variantId);
        const after = before - amount;
        tx.put(DEMO_STORES.stockBalances, {
          id,
          businessId,
          branchId: fresh.branchId,
          productId: fresh.productId,
          variantId: fresh.variantId,
          ...info,
          onHand: after,
          reserved: existing?.reserved ?? 0,
          quarantined: (existing?.quarantined ?? 0) + amount,
          reorderLevel: info.reorderLevel,
          updatedAt: nowIso(),
        });
        tx.put(
          DEMO_STORES.stockMovements,
          this.movementRecord({
            businessId,
            branchId: fresh.branchId,
            productId: fresh.productId,
            variantId: fresh.variantId,
            type: 'quarantine',
            qtyDelta: -amount,
            onHandBefore: before,
            onHandAfter: after,
            quarantinedBefore: existing?.quarantined ?? 0,
            quarantinedAfter: (existing?.quarantined ?? 0) + amount,
            reason: fresh.reason ?? 'Expiry quarantine',
            referenceId: fresh.id,
            referenceType: 'expiry',
            performedBy: actor.displayName,
            notes: fresh.batchLabel ? `Batch ${fresh.batchLabel}` : undefined,
            info,
          }),
        );
        const done: ExpiryReport = {
          ...fresh,
          status: 'quarantined',
          quarantinedQty: amount,
          quarantinedAt: nowIso(),
        };
        tx.put(DEMO_STORES.expiryReports, done);
        return done;
      },
    );
  }

  async resolveExpiry(
    businessId: string,
    reportId: string,
    outcome: 'released' | 'disposed',
  ): Promise<ExpiryReport> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PHYSICAL_PERMS);
    const report = await this.mustGetExpiry(businessId, reportId);
    this.assertBranchScope(actor, report.branchId);
    if (report.status !== 'quarantined') {
      throw new DemoInventoryError('Only quarantined items can be resolved', 'VALIDATION');
    }

    return this.db.transact(
      [
        DEMO_STORES.products,
        DEMO_STORES.expiryReports,
        DEMO_STORES.stockBalances,
        DEMO_STORES.stockMovements,
      ],
      async (tx) => {
        const fresh = await tx.get<ExpiryReport>(DEMO_STORES.expiryReports, reportId);
        if (!fresh || fresh.status !== 'quarantined') {
          throw new DemoInventoryError('Report is no longer quarantined', 'CONFLICT');
        }
        const id = balanceId(businessId, fresh.branchId, fresh.productId, fresh.variantId);
        const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
        const info = await this.productInfo(tx, businessId, fresh.productId, fresh.variantId);
        const qty = fresh.quarantinedQty;
        const released = outcome === 'released';
        const before = existing?.onHand ?? 0;
        const after = released ? before + qty : before;
        tx.put(DEMO_STORES.stockBalances, {
          id,
          businessId,
          branchId: fresh.branchId,
          productId: fresh.productId,
          variantId: fresh.variantId,
          ...info,
          onHand: after,
          reserved: existing?.reserved ?? 0,
          quarantined: Math.max(0, (existing?.quarantined ?? 0) - qty),
          reorderLevel: info.reorderLevel,
          updatedAt: nowIso(),
        });
        tx.put(
          DEMO_STORES.stockMovements,
          this.movementRecord({
            businessId,
            branchId: fresh.branchId,
            productId: fresh.productId,
            variantId: fresh.variantId,
            type: 'release',
            qtyDelta: released ? qty : 0,
            onHandBefore: before,
            onHandAfter: after,
            quarantinedBefore: existing?.quarantined ?? 0,
            quarantinedAfter: Math.max(0, (existing?.quarantined ?? 0) - qty),
            reason: released ? 'Released from quarantine' : 'Quarantined stock disposed',
            referenceId: fresh.id,
            referenceType: 'expiry',
            performedBy: actor.displayName,
            notes: fresh.batchLabel ? `Batch ${fresh.batchLabel}` : undefined,
            info,
          }),
        );
        const done: ExpiryReport = {
          ...fresh,
          status: outcome === 'released' ? 'released' : 'disposed',
          resolvedAt: nowIso(),
        };
        tx.put(DEMO_STORES.expiryReports, done);
        return done;
      },
    );
  }

  // -- summary -------------------------------------------------------------------------

  async getSummary(businessId: string, branchId?: string | null): Promise<InventorySummary> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const [balances, stocktakes, transfers, receiving, expiry] = await Promise.all([
      this.db.getAll<StockBalance>(DEMO_STORES.stockBalances, businessId),
      this.db.getAll<Stocktake>(DEMO_STORES.stocktakes, businessId),
      this.db.getAll<StockTransfer>(DEMO_STORES.transfers, businessId),
      this.db.getAll<ReceivingRecord>(DEMO_STORES.receivingRecords, businessId),
      this.db.getAll<ExpiryReport>(DEMO_STORES.expiryReports, businessId),
    ]);

    const scoped = branchId ? balances.filter((b) => b.branchId === branchId) : balances;
    const active = scoped.filter((b) => b.onHand > 0 || b.quarantined > 0);
    const soonCutoff = Date.now() + EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000;

    return {
      totalItems: active.length,
      totalUnits: scoped.reduce((s, b) => s + b.onHand, 0),
      availableUnits: scoped.reduce((s, b) => s + availableOf(b), 0),
      quarantinedUnits: scoped.reduce((s, b) => s + b.quarantined, 0),
      lowStockItems: scoped.filter((b) => stockStatusOf(b) === 'low_stock').length,
      outOfStockItems: scoped.filter((b) => stockStatusOf(b) === 'out_of_stock').length,
      quarantinedItems: scoped.filter((b) => b.quarantined > 0).length,
      pendingStocktakes: stocktakes.filter((s) =>
        ['draft', 'in_progress', 'pending_review'].includes(s.status),
      ).length,
      pendingTransfers: transfers.filter((t) =>
        ['requested', 'approved', 'in_transit'].includes(t.status),
      ).length,
      pendingReceiving: receiving.filter((r) => r.status === 'pending').length,
      expiringSoonItems: expiry.filter(
        (e) =>
          ['reported', 'verified', 'quarantined'].includes(e.status) &&
          e.expiryDate &&
          new Date(e.expiryDate).getTime() <= soonCutoff,
      ).length,
    };
  }

  // -- internals ---------------------------------------------------------------------------

  private validateAdjustment(input: AdjustmentInput): void {
    if (!Number.isInteger(input.qtyDelta) || input.qtyDelta === 0) {
      throw new DemoInventoryError('Adjustment quantity must be a non-zero integer', 'VALIDATION');
    }
    if (!input.reason) {
      throw new DemoInventoryError('An adjustment reason is required', 'VALIDATION');
    }
  }

  private assertTransferBranches(actor: InventoryActor, from: string, to: string): void {
    this.assertBranchScope(actor, from);
    this.assertBranchScope(actor, to);
  }

  private async mustGetStocktake(businessId: string, id: string): Promise<Stocktake> {
    const st = await this.db.get<Stocktake>(DEMO_STORES.stocktakes, id);
    if (!st || st.businessId !== businessId) {
      throw new DemoInventoryError('Stocktake not found', 'NOT_FOUND');
    }
    return st;
  }

  private async mustGetTransfer(businessId: string, id: string): Promise<StockTransfer> {
    const t = await this.db.get<StockTransfer>(DEMO_STORES.transfers, id);
    if (!t || t.businessId !== businessId) {
      throw new DemoInventoryError('Transfer not found', 'NOT_FOUND');
    }
    return t;
  }

  private async mustGetReceiving(businessId: string, id: string): Promise<ReceivingRecord> {
    const r = await this.db.get<ReceivingRecord>(DEMO_STORES.receivingRecords, id);
    if (!r || r.businessId !== businessId) {
      throw new DemoInventoryError('Receiving record not found', 'NOT_FOUND');
    }
    return r;
  }

  private async mustGetExpiry(businessId: string, id: string): Promise<ExpiryReport> {
    const r = await this.db.get<ExpiryReport>(DEMO_STORES.expiryReports, id);
    if (!r || r.businessId !== businessId) {
      throw new DemoInventoryError('Expiry report not found', 'NOT_FOUND');
    }
    return r;
  }

  /**
   * Denormalized display fields + reorder level for a product/variant.
   * `tx` may be null for read-only lookups outside a transaction.
   */
  private async productInfo(
    tx: DemoTransaction | null,
    businessId: string,
    productId: string,
    variantId?: string,
  ): Promise<ProductInfo> {
    const product = tx
      ? await tx.get<Product>(DEMO_STORES.products, productId)
      : await this.db.get<Product>(DEMO_STORES.products, productId);
    if (!product || product.businessId !== businessId) {
      throw new DemoInventoryError('Product not found in this business', 'VALIDATION');
    }
    const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
    if (variantId && !variant) {
      throw new DemoInventoryError('Variant not found on this product', 'VALIDATION');
    }
    return {
      productName: product.name,
      productSku: product.sku,
      variantName: variant?.name,
      variantSku: variant?.sku,
      categoryId: product.categoryId,
      industry: product.industry,
      reorderLevel: product.reorderLevel,
    };
  }

  private movementRecord(input: {
    businessId: string;
    branchId: string;
    productId: string;
    variantId?: string;
    type: StockMovement['type'];
    qtyDelta: number;
    onHandBefore: number;
    onHandAfter: number;
    reason?: string;
    referenceId?: string;
    referenceType?: StockMovement['referenceType'];
    performedBy: string;
    notes?: string;
    quarantinedBefore?: number;
    quarantinedAfter?: number;
    info: {
      productName: string;
      productSku: string;
      variantName?: string;
    };
  }): StockMovement {
    return {
      id: uid('mov'),
      businessId: input.businessId,
      branchId: input.branchId,
      productId: input.productId,
      variantId: input.variantId,
      type: input.type,
      qtyDelta: input.qtyDelta,
      onHandBefore: input.onHandBefore,
      onHandAfter: input.onHandAfter,
      reason: input.reason,
      referenceId: input.referenceId,
      referenceType: input.referenceType,
      performedBy: input.performedBy,
      notes: input.notes,
      quarantinedBefore: input.quarantinedBefore,
      quarantinedAfter: input.quarantinedAfter,
      productName: input.info.productName,
      productSku: input.info.productSku,
      variantName: input.info.variantName,
      createdAt: nowIso(),
    };
  }
}

function compareBalances(a: StockBalance, b: StockBalance, sort: string): number {
  switch (sort) {
    case 'name':
      return a.productName.localeCompare(b.productName);
    case 'sku':
      return a.productSku.localeCompare(b.productSku);
    case 'qty':
      return availableOf(a) - availableOf(b);
    case 'updated':
      return a.updatedAt.localeCompare(b.updatedAt);
    default:
      return 0;
  }
}

/**
 * Owner-scoped service for internal consumers (catalog stock overlay,
 * non-React callers). Pages must build actor-bound instances via the
 * `useInventoryService` hook so permission checks reflect the session.
 */
export const defaultInventoryService: InventoryService = new DemoInventoryService(
  getDemoDatabase(),
  {
    userId: 'system',
    displayName: 'System',
    permissions: ['inventory.manage', 'inventory.records', 'inventory.physical'],
    branchIds: [],
  },
);

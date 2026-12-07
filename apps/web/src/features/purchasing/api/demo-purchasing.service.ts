import {
  DEMO_STORES,
  getDemoDatabase,
  type DemoDatabase,
  type DemoStoreName,
} from '../../../lib/demo/idb';
import { DEMO_ENVIRONMENT } from '../../../lib/demo/mode';
import type { CatalogService } from '../../catalog/api/catalog.service';
import type { InventoryService } from '../../inventory/api/inventory.service';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';
import type { BusinessContextService } from '../../dashboard/api/business-context.service';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';
import { buildPurchasingSeed } from './purchasing.seed';
import type {
  DeliveryInput,
  DeliveryInspectionInput,
  OrderPage,
  OrderQuery,
  PurchaseOrder,
  PurchaseOrderEvent,
  PurchaseOrderInput,
  PurchaseOrderLine,
  PurchaseOrderStatus,
  PurchasingSummary,
  StoredPurchaseOrderStatus,
  Supplier,
  SupplierInput,
  SupplierPage,
  SupplierQuery,
} from './purchasing.types';
import type { PurchasingService } from './purchasing.service';

const META_SEED_KEY = 'purchasing.seedVersion';
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class DemoPurchasingError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_FOUND' | 'VALIDATION' | 'FORBIDDEN' | 'CONFLICT' | 'DEMO_ONLY',
  ) {
    super(message);
    this.name = 'DemoPurchasingError';
  }
}

export type PurchasingActor = InventoryActor;

/** Any purchasing visibility: owner, business admin (records), manager (prepare). */
const VIEW_PERMS = ['purchasing.manage', 'purchasing.records', 'purchasing.prepare'];
/** Supplier directory writes: owner + business admin only. */
const SUPPLIER_WRITE_PERMS = ['suppliers.manage'];
/** PO create/edit/submit: owner, admin (digital records), manager (prepare). */
const PO_WRITE_PERMS = ['purchasing.manage', 'purchasing.records', 'purchasing.prepare'];
/** Approval authority: owner only. */
const PO_APPROVE_PERMS = ['purchasing.manage'];
/** Placing an order with the supplier: owner + admin digital records. */
const PO_PLACE_PERMS = ['purchasing.manage', 'purchasing.records'];
/** Business-wide digital roles skip branch scoping; manager is branch-scoped. */
const BUSINESS_WIDE_PERMS = ['purchasing.manage', 'purchasing.records'];

const PURCHASING_STORES: readonly DemoStoreName[] = [
  DEMO_STORES.suppliers,
  DEMO_STORES.purchaseOrders,
  DEMO_STORES.purchasingEvents,
] as const;

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function poLineKey(productId: string, variantId?: string): string {
  return `${productId}|${variantId ?? '-'}`;
}

function seqKey(businessId: string): string {
  return `po-seq:${businessId}`;
}

/**
 * IndexedDB-backed PurchasingService — the demo implementation.
 *
 * Integration boundaries:
 * - Products/variants/costs come from the CatalogService port (snapshotted
 *   onto PO lines at order time; catalog stays authoritative).
 * - Deliveries are ReceivingRecords created and inspected through the
 *   InventoryService port — stock moves exactly once, on inspection, and
 *   rejected quantities never touch balances.
 * - PO line accepted/rejected/outstanding quantities and the effective
 *   partially_received/received status are DERIVED on every read from the
 *   linked ReceivingRecords, so inspections performed anywhere (PO page or
 *   the inventory Receiving page) are always reflected. Stored PO status
 *   only tracks the explicit lifecycle (draft → … → ordered | cancelled).
 *
 * Permission checks mirror ROLE_PERMISSIONS: suppliers.manage for the
 * supplier directory; purchasing.* for orders; physical receiving is
 * enforced by the injected InventoryService's own actor checks.
 */
export class DemoPurchasingService implements PurchasingService {
  private readonly db: DemoDatabase;
  private readonly resolveActor: () => Promise<PurchasingActor | null>;
  private readonly catalog: CatalogService;
  private readonly inventory: InventoryService;
  private readonly businessContext: BusinessContextService;
  private seeded: Promise<void> | null = null;

  constructor(
    db: DemoDatabase = getDemoDatabase(),
    resolveActor: (() => Promise<PurchasingActor | null>) | PurchasingActor | null = null,
    deps: {
      catalog: CatalogService;
      inventory: InventoryService;
      businessContext?: BusinessContextService;
    },
  ) {
    this.db = db;
    if (typeof resolveActor === 'function') {
      this.resolveActor = resolveActor;
    } else {
      const fixed = resolveActor;
      this.resolveActor = async () => fixed;
    }
    this.catalog = deps.catalog;
    this.inventory = deps.inventory;
    this.businessContext = deps.businessContext ?? defaultBusinessContextService;
  }

  // -- seeding ---------------------------------------------------------------

  private ensureSeeded(): Promise<void> {
    this.seeded ??= this.db
      .getMeta<number>(META_SEED_KEY)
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
    await this.db.clearStores([...PURCHASING_STORES]);
    // Receiving records are inventory-owned; only remove the ones that are
    // purchase-order links (they belong to this domain's seed/reset scope).
    const receipts = await this.db.getAll<ReceivingRecord>(DEMO_STORES.receivingRecords);
    for (const r of receipts) {
      if (r.purchaseOrderId) await this.db.delete(DEMO_STORES.receivingRecords, r.id);
    }
    const seed = buildPurchasingSeed();
    await this.db.bulkPut(DEMO_STORES.suppliers, seed.suppliers);
    await this.db.bulkPut(DEMO_STORES.purchaseOrders, seed.orders);
    await this.db.bulkPut(DEMO_STORES.purchasingEvents, seed.events);
    await this.db.bulkPut(DEMO_STORES.receivingRecords, seed.receivingRecords);
    for (const [businessId, next] of Object.entries(seed.sequences)) {
      await this.db.setMeta(seqKey(businessId), next);
    }
    await this.db.setMeta(META_SEED_KEY, DEMO_ENVIRONMENT.seedVersion);
  }

  async resetDemoData(): Promise<void> {
    await this.requireActor(['purchasing.manage']);
    await this.reseed();
    this.seeded = Promise.resolve();
  }

  // -- actor & permission helpers ----------------------------------------------

  private async actor(): Promise<PurchasingActor | null> {
    return this.resolveActor();
  }

  private async requireActor(perms: readonly string[]): Promise<PurchasingActor> {
    const actor = await this.actor();
    if (!actor) throw new DemoPurchasingError('Authentication required', 'FORBIDDEN');
    if (!perms.some((p) => actor.permissions.includes(p))) {
      throw new DemoPurchasingError('You do not have permission for this operation', 'FORBIDDEN');
    }
    return actor;
  }

  private assertBranchScope(actor: PurchasingActor, branchId: string): void {
    if (BUSINESS_WIDE_PERMS.some((p) => actor.permissions.includes(p))) return;
    const assigned = actor.branchIds ?? [];
    if (!assigned.includes(branchId)) {
      throw new DemoPurchasingError('This branch is not assigned to you', 'FORBIDDEN');
    }
  }

  private async assertBusinessBranch(businessId: string, branchId: string): Promise<void> {
    const profile = await this.businessContext.getContext(businessId);
    if (!profile.branches.some((b) => b.branchId === branchId)) {
      throw new DemoPurchasingError('Unknown branch for this business', 'VALIDATION');
    }
  }

  // -- events -------------------------------------------------------------------

  private event(
    actor: PurchasingActor,
    businessId: string,
    action: PurchaseOrderEvent['action'],
    entityType: PurchaseOrderEvent['entityType'],
    entityId: string,
    opts: { branchId?: string; note?: string } = {},
  ): PurchaseOrderEvent {
    return {
      id: uid('pev'),
      businessId,
      branchId: opts.branchId,
      actorId: actor.userId,
      actorName: actor.displayName,
      action,
      entityType,
      entityId,
      note: opts.note,
      createdAt: nowIso(),
    };
  }

  // -- quantity derivation ---------------------------------------------------------

  /**
   * Loads all receiving records for the business once and derives per-line
   * received quantities + the effective PO status. Completed deliveries
   * contribute accepted+rejected; pending deliveries contribute their
   * deliveredQty as in-transit so outstanding never over-promises.
   */
  private async deriveOrders(
    businessId: string,
    orders: PurchaseOrder[],
  ): Promise<PurchaseOrder[]> {
    if (orders.length === 0) return orders;
    const receipts = await this.db.getAll<ReceivingRecord>(
      DEMO_STORES.receivingRecords,
      businessId,
    );
    const byPo = new Map<string, ReceivingRecord[]>();
    for (const r of receipts) {
      if (!r.purchaseOrderId) continue;
      const list = byPo.get(r.purchaseOrderId) ?? [];
      list.push(r);
      byPo.set(r.purchaseOrderId, list);
    }
    return orders.map((po) => {
      const linked = byPo.get(po.id) ?? [];
      const lines = po.lines.map((l) => {
        let accepted = 0;
        let rejected = 0;
        let inTransit = 0;
        for (const r of linked) {
          for (const rl of r.lines) {
            if (poLineKey(rl.productId, rl.variantId) !== poLineKey(l.productId, l.variantId)) {
              continue;
            }
            if (r.status === 'completed') {
              accepted += rl.acceptedQty;
              rejected += rl.rejectedQty;
            } else {
              inTransit += rl.deliveredQty;
            }
          }
        }
        return {
          ...l,
          acceptedQty: accepted,
          rejectedQty: rejected,
          outstandingQty: Math.max(0, l.orderedQty - accepted - rejected - inTransit),
        };
      });
      const receivedUnits = lines.reduce((s, l) => s + l.acceptedQty + l.rejectedQty, 0);
      const fullyReceived =
        receivedUnits > 0 && lines.every((l) => l.acceptedQty + l.rejectedQty >= l.orderedQty);
      const anyReceived = receivedUnits > 0;
      const status: PurchaseOrderStatus =
        po.status === 'ordered'
          ? fullyReceived
            ? 'received'
            : anyReceived
              ? 'partially_received'
              : 'ordered'
          : po.status;
      return { ...po, lines, status };
    });
  }

  // -- suppliers -----------------------------------------------------------------

  async listSuppliers(businessId: string, query: SupplierQuery = {}): Promise<SupplierPage> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    let items = await this.db.getAll<Supplier>(DEMO_STORES.suppliers, businessId);

    if (query.status && query.status !== 'all') {
      items = items.filter((s) => s.status === query.status);
    }
    if (query.industry && query.industry !== 'all') {
      const industry = query.industry;
      items = items.filter((s) => s.industries.includes(industry));
    }
    if (query.q) {
      const q = query.q.trim().toLowerCase();
      items = items.filter((s) =>
        [s.name, s.contactPerson, s.phone, s.email, s.address]
          .filter(Boolean)
          .some((v) => v!.toLowerCase().includes(q)),
      );
    }
    const sort = query.sort ?? 'name';
    items.sort((a, b) => {
      switch (sort) {
        case '-name':
          return b.name.localeCompare(a.name);
        case 'updated':
          return a.updatedAt.localeCompare(b.updatedAt);
        case '-updated':
          return b.updatedAt.localeCompare(a.updatedAt);
        default:
          return a.name.localeCompare(b.name);
      }
    });

    const total = items.length;
    const pageSize = Math.min(Math.max(query.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(query.page ?? 1, 1), pageCount);
    return { items: items.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
  }

  async getSupplier(businessId: string, supplierId: string): Promise<Supplier | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const s = await this.db.get<Supplier>(DEMO_STORES.suppliers, supplierId);
    return s && s.businessId === businessId ? s : null;
  }

  private validateSupplierInput(input: SupplierInput): void {
    if (!input.name.trim()) {
      throw new DemoPurchasingError('Supplier name is required', 'VALIDATION');
    }
    if (input.email && !EMAIL_RE.test(input.email.trim())) {
      throw new DemoPurchasingError('Enter a valid email address', 'VALIDATION');
    }
    if (input.phone && !/^[+\d][\d\s()-]{4,}$/.test(input.phone.trim())) {
      throw new DemoPurchasingError('Enter a valid phone number', 'VALIDATION');
    }
    if (!input.industries.length) {
      throw new DemoPurchasingError('Select at least one industry', 'VALIDATION');
    }
  }

  private async assertUniqueSupplierName(
    businessId: string,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const all = await this.db.getAll<Supplier>(DEMO_STORES.suppliers, businessId);
    const norm = normalizeName(name);
    if (all.some((s) => s.id !== excludeId && normalizeName(s.name) === norm)) {
      throw new DemoPurchasingError('A supplier with this name already exists', 'VALIDATION');
    }
  }

  async createSupplier(businessId: string, input: SupplierInput): Promise<Supplier> {
    await this.ensureSeeded();
    const actor = await this.requireActor(SUPPLIER_WRITE_PERMS);
    this.validateSupplierInput(input);
    await this.assertUniqueSupplierName(businessId, input.name);
    const at = nowIso();
    const record: Supplier = {
      id: uid('sup'),
      businessId,
      name: input.name.trim(),
      contactPerson: input.contactPerson?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      email: input.email?.trim() || undefined,
      address: input.address?.trim() || undefined,
      industries: [...new Set(input.industries)],
      paymentTerms: input.paymentTerms?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      status: 'active',
      createdBy: actor.userId,
      createdAt: at,
      updatedAt: at,
    };
    const ev = this.event(actor, businessId, 'supplier.created', 'supplier', record.id);
    await this.db.transact([DEMO_STORES.suppliers, DEMO_STORES.purchasingEvents], async (tx) => {
      tx.put(DEMO_STORES.suppliers, record);
      tx.put(DEMO_STORES.purchasingEvents, ev);
    });
    return record;
  }

  async updateSupplier(
    businessId: string,
    supplierId: string,
    input: SupplierInput,
  ): Promise<Supplier> {
    await this.ensureSeeded();
    const actor = await this.requireActor(SUPPLIER_WRITE_PERMS);
    const existing = await this.db.get<Supplier>(DEMO_STORES.suppliers, supplierId);
    if (!existing || existing.businessId !== businessId) {
      throw new DemoPurchasingError('Supplier not found', 'NOT_FOUND');
    }
    this.validateSupplierInput(input);
    await this.assertUniqueSupplierName(businessId, input.name, supplierId);
    const updated: Supplier = {
      ...existing,
      name: input.name.trim(),
      contactPerson: input.contactPerson?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      email: input.email?.trim() || undefined,
      address: input.address?.trim() || undefined,
      industries: [...new Set(input.industries)],
      paymentTerms: input.paymentTerms?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      updatedAt: nowIso(),
    };
    const ev = this.event(actor, businessId, 'supplier.updated', 'supplier', supplierId);
    await this.db.transact([DEMO_STORES.suppliers, DEMO_STORES.purchasingEvents], async (tx) => {
      tx.put(DEMO_STORES.suppliers, updated);
      tx.put(DEMO_STORES.purchasingEvents, ev);
    });
    return updated;
  }

  async setSupplierStatus(
    businessId: string,
    supplierId: string,
    status: 'active' | 'inactive',
  ): Promise<Supplier> {
    await this.ensureSeeded();
    const actor = await this.requireActor(SUPPLIER_WRITE_PERMS);
    const existing = await this.db.get<Supplier>(DEMO_STORES.suppliers, supplierId);
    if (!existing || existing.businessId !== businessId) {
      throw new DemoPurchasingError('Supplier not found', 'NOT_FOUND');
    }
    const updated: Supplier = { ...existing, status, updatedAt: nowIso() };
    const ev = this.event(actor, businessId, 'supplier.status_changed', 'supplier', supplierId, {
      note: status,
    });
    await this.db.transact([DEMO_STORES.suppliers, DEMO_STORES.purchasingEvents], async (tx) => {
      tx.put(DEMO_STORES.suppliers, updated);
      tx.put(DEMO_STORES.purchasingEvents, ev);
    });
    return updated;
  }

  async listSupplierOrders(businessId: string, supplierId: string): Promise<PurchaseOrder[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const all = await this.db.getAll<PurchaseOrder>(DEMO_STORES.purchaseOrders, businessId);
    const mine = all.filter((o) => o.supplierId === supplierId);
    return this.deriveOrders(businessId, mine);
  }

  // -- purchase orders ------------------------------------------------------------

  async listOrders(businessId: string, query: OrderQuery = {}): Promise<OrderPage> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    let items = await this.db.getAll<PurchaseOrder>(DEMO_STORES.purchaseOrders, businessId);

    if (query.status && query.status !== 'all') {
      const derived = await this.deriveOrders(businessId, items);
      items = derived.filter((o) => o.status === query.status);
    }
    if (query.branchId) items = items.filter((o) => o.branchId === query.branchId);
    if (query.supplierId) items = items.filter((o) => o.supplierId === query.supplierId);
    if (query.from) items = items.filter((o) => o.createdAt >= query.from!);
    if (query.to) items = items.filter((o) => o.createdAt <= `${query.to}T23:59:59.999Z`);
    if (query.q) {
      const q = query.q.trim().toLowerCase();
      items = items.filter(
        (o) =>
          o.poNumber.toLowerCase().includes(q) ||
          o.supplierName.toLowerCase().includes(q) ||
          o.lines.some((l) => l.productName.toLowerCase().includes(q)),
      );
    }
    items = await this.deriveOrders(businessId, items);
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const total = items.length;
    const pageSize = Math.min(Math.max(query.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(query.page ?? 1, 1), pageCount);
    return { items: items.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
  }

  async getOrder(businessId: string, orderId: string): Promise<PurchaseOrder | null> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const po = await this.db.get<PurchaseOrder>(DEMO_STORES.purchaseOrders, orderId);
    if (!po || po.businessId !== businessId) return null;
    const [derived] = await this.deriveOrders(businessId, [po]);
    return derived!;
  }

  /** Loads and validates the product/variant for an order line. */
  private async resolveOrderLine(
    businessId: string,
    input: PurchaseOrderInput['lines'][number],
  ): Promise<Omit<PurchaseOrderLine, 'id' | 'acceptedQty' | 'rejectedQty' | 'outstandingQty'>> {
    if (!Number.isInteger(input.orderedQty) || input.orderedQty <= 0) {
      throw new DemoPurchasingError('Ordered quantities must be positive integers', 'VALIDATION');
    }
    const product = await this.catalog.getProduct(businessId, input.productId);
    if (!product) {
      throw new DemoPurchasingError('Product not found in this business', 'NOT_FOUND');
    }
    if (product.status !== 'active') {
      throw new DemoPurchasingError(
        `${product.name} is not active and cannot be ordered`,
        'VALIDATION',
      );
    }
    let variantName: string | undefined;
    let unitCost = input.unitCost;
    if (input.variantId) {
      const variant = product.variants.find((v) => v.id === input.variantId);
      if (!variant) {
        throw new DemoPurchasingError(`Variant not found for ${product.name}`, 'VALIDATION');
      }
      variantName = variant.name;
      unitCost ??= variant.costPrice ?? product.costPrice;
    } else {
      unitCost ??= product.costPrice;
    }
    if (unitCost === undefined || unitCost < 0) {
      throw new DemoPurchasingError(`Unit cost is required for ${product.name}`, 'VALIDATION');
    }
    return {
      productId: product.id,
      variantId: input.variantId,
      productName: product.name,
      productSku: product.sku,
      variantName,
      unitCost: round2(unitCost),
      orderedQty: input.orderedQty,
    };
  }

  private async buildLines(
    businessId: string,
    input: PurchaseOrderInput,
  ): Promise<PurchaseOrderLine[]> {
    if (!input.lines.length) {
      throw new DemoPurchasingError('Add at least one product line', 'VALIDATION');
    }
    const seen = new Set<string>();
    const lines: PurchaseOrderLine[] = [];
    for (const l of input.lines) {
      const key = poLineKey(l.productId, l.variantId);
      if (seen.has(key)) {
        throw new DemoPurchasingError('Duplicate product line in this order', 'VALIDATION');
      }
      seen.add(key);
      const resolved = await this.resolveOrderLine(businessId, l);
      lines.push({
        ...resolved,
        id: uid('pol'),
        acceptedQty: 0,
        rejectedQty: 0,
        outstandingQty: resolved.orderedQty,
      });
    }
    return lines;
  }

  private computeTotals(
    lines: PurchaseOrderLine[],
    discount: number | undefined,
    tax: number | undefined,
  ): { subtotal: number; discount: number; tax: number; total: number } {
    const subtotal = round2(lines.reduce((s, l) => s + l.unitCost * l.orderedQty, 0));
    const disc = round2(discount ?? 0);
    const tx = round2(tax ?? 0);
    if (disc < 0 || tx < 0 || disc > subtotal) {
      throw new DemoPurchasingError('Invalid discount or tax amount', 'VALIDATION');
    }
    return { subtotal, discount: disc, tax: tx, total: round2(subtotal - disc + tx) };
  }

  async createOrder(businessId: string, input: PurchaseOrderInput): Promise<PurchaseOrder> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PO_WRITE_PERMS);
    this.assertBranchScope(actor, input.branchId);
    await this.assertBusinessBranch(businessId, input.branchId);
    const supplier = await this.db.get<Supplier>(DEMO_STORES.suppliers, input.supplierId);
    if (!supplier || supplier.businessId !== businessId) {
      throw new DemoPurchasingError('Supplier not found in this business', 'NOT_FOUND');
    }
    if (supplier.status !== 'active') {
      throw new DemoPurchasingError(
        'This supplier is inactive and cannot receive new orders',
        'VALIDATION',
      );
    }
    const lines = await this.buildLines(businessId, input);
    const totals = this.computeTotals(lines, input.discount, input.tax);
    const at = nowIso();

    return this.db.transact(
      [DEMO_STORES.purchaseOrders, DEMO_STORES.purchasingEvents, DEMO_STORES.meta],
      async (tx) => {
        // Persistent per-business sequence inside the same transaction —
        // order numbers stay unique and are never reused.
        const key = seqKey(businessId);
        const rec = await tx.get<{ key: string; value: number } & { id: string }>(
          DEMO_STORES.meta,
          key,
        );
        const next = (rec?.value ?? 0) + 1;
        tx.put(DEMO_STORES.meta, {
          key,
          value: next,
        } as unknown as { id: string });

        const po: PurchaseOrder = {
          id: uid('po'),
          poNumber: `PO-${String(next).padStart(4, '0')}`,
          businessId,
          branchId: input.branchId,
          supplierId: supplier.id,
          supplierName: supplier.name,
          status: 'draft',
          expectedDeliveryDate: input.expectedDeliveryDate,
          notes: input.notes?.trim() || undefined,
          lines,
          ...totals,
          createdBy: actor.userId,
          createdByName: actor.displayName,
          createdAt: at,
          updatedAt: at,
        };
        tx.put(DEMO_STORES.purchaseOrders, po);
        tx.put(
          DEMO_STORES.purchasingEvents,
          this.event(actor, businessId, 'po.created', 'purchase_order', po.id, {
            branchId: po.branchId,
          }),
        );
        return po;
      },
    );
  }

  private async mustGetStoredOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    const po = await this.db.get<PurchaseOrder>(DEMO_STORES.purchaseOrders, orderId);
    if (!po || po.businessId !== businessId) {
      throw new DemoPurchasingError('Purchase order not found', 'NOT_FOUND');
    }
    return po;
  }

  async updateOrder(
    businessId: string,
    orderId: string,
    input: PurchaseOrderInput,
  ): Promise<PurchaseOrder> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PO_WRITE_PERMS);
    const existing = await this.mustGetStoredOrder(businessId, orderId);
    if (existing.status !== 'draft') {
      throw new DemoPurchasingError('Only draft orders can be edited', 'CONFLICT');
    }
    this.assertBranchScope(actor, input.branchId);
    await this.assertBusinessBranch(businessId, input.branchId);
    const supplier = await this.db.get<Supplier>(DEMO_STORES.suppliers, input.supplierId);
    if (!supplier || supplier.businessId !== businessId) {
      throw new DemoPurchasingError('Supplier not found in this business', 'NOT_FOUND');
    }
    if (supplier.status !== 'active') {
      throw new DemoPurchasingError(
        'This supplier is inactive and cannot receive new orders',
        'VALIDATION',
      );
    }
    const lines = await this.buildLines(businessId, input);
    const totals = this.computeTotals(lines, input.discount, input.tax);
    const updated: PurchaseOrder = {
      ...existing,
      branchId: input.branchId,
      supplierId: supplier.id,
      supplierName: supplier.name,
      expectedDeliveryDate: input.expectedDeliveryDate,
      notes: input.notes?.trim() || undefined,
      lines,
      ...totals,
      updatedAt: nowIso(),
    };
    await this.db.transact(
      [DEMO_STORES.purchaseOrders, DEMO_STORES.purchasingEvents],
      async (tx) => {
        tx.put(DEMO_STORES.purchaseOrders, updated);
        tx.put(
          DEMO_STORES.purchasingEvents,
          this.event(actor, businessId, 'po.updated', 'purchase_order', orderId, {
            branchId: updated.branchId,
          }),
        );
      },
    );
    return updated;
  }

  private async transitionOrder(
    businessId: string,
    orderId: string,
    perms: readonly string[],
    from: readonly StoredPurchaseOrderStatus[],
    to: StoredPurchaseOrderStatus,
    action: PurchaseOrderEvent['action'],
    patch: (po: PurchaseOrder, at: string, actor: PurchasingActor) => Partial<PurchaseOrder>,
  ): Promise<PurchaseOrder> {
    await this.ensureSeeded();
    const actor = await this.requireActor(perms);
    return this.db.transact(
      [DEMO_STORES.purchaseOrders, DEMO_STORES.purchasingEvents],
      async (tx) => {
        const fresh = await tx.get<PurchaseOrder>(DEMO_STORES.purchaseOrders, orderId);
        if (!fresh || fresh.businessId !== businessId) {
          throw new DemoPurchasingError('Purchase order not found', 'NOT_FOUND');
        }
        if (!from.includes(fresh.status as StoredPurchaseOrderStatus)) {
          throw new DemoPurchasingError(`Cannot move a ${fresh.status} order to ${to}`, 'CONFLICT');
        }
        this.assertBranchScope(actor, fresh.branchId);
        const at = nowIso();
        const updated: PurchaseOrder = {
          ...fresh,
          ...patch(fresh, at, actor),
          status: to,
          updatedAt: at,
        };
        tx.put(DEMO_STORES.purchaseOrders, updated);
        tx.put(
          DEMO_STORES.purchasingEvents,
          this.event(actor, businessId, action, 'purchase_order', orderId, {
            branchId: fresh.branchId,
          }),
        );
        return updated;
      },
    );
  }

  async submitOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    return this.transitionOrder(
      businessId,
      orderId,
      PO_WRITE_PERMS,
      ['draft'],
      'pending_approval',
      'po.submitted',
      (_po, at, actor) => ({ submittedAt: at, submittedByName: actor.displayName }),
    );
  }

  async approveOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    return this.transitionOrder(
      businessId,
      orderId,
      PO_APPROVE_PERMS,
      ['pending_approval'],
      'approved',
      'po.approved',
      (_po, at, actor) => ({ approvedAt: at, approvedByName: actor.displayName }),
    );
  }

  async placeOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    return this.transitionOrder(
      businessId,
      orderId,
      PO_PLACE_PERMS,
      ['approved'],
      'ordered',
      'po.ordered',
      (_po, at) => ({ orderedAt: at }),
    );
  }

  async cancelOrder(businessId: string, orderId: string, reason?: string): Promise<PurchaseOrder> {
    await this.ensureSeeded();
    const actor = await this.requireActor(PO_WRITE_PERMS);
    const existing = await this.mustGetStoredOrder(businessId, orderId);
    this.assertBranchScope(actor, existing.branchId);

    const cancellable: StoredPurchaseOrderStatus[] = [
      'draft',
      'pending_approval',
      'approved',
      'ordered',
    ];
    if (!cancellable.includes(existing.status as StoredPurchaseOrderStatus)) {
      throw new DemoPurchasingError('This order cannot be cancelled', 'CONFLICT');
    }
    // Approved/ordered cancellations are digital-record actions — managers
    // (purchasing.prepare) may only cancel their own draft/submitted orders.
    if (existing.status === 'approved' || existing.status === 'ordered') {
      if (!PO_PLACE_PERMS.some((p) => actor.permissions.includes(p))) {
        throw new DemoPurchasingError('You do not have permission for this operation', 'FORBIDDEN');
      }
    }
    // An ordered order can only be cancelled before any delivery starts.
    if (existing.status === 'ordered') {
      const receipts = await this.db.getAll<ReceivingRecord>(
        DEMO_STORES.receivingRecords,
        businessId,
      );
      if (receipts.some((r) => r.purchaseOrderId === orderId)) {
        throw new DemoPurchasingError(
          'This order already has deliveries and cannot be cancelled',
          'CONFLICT',
        );
      }
    }

    const at = nowIso();
    const updated: PurchaseOrder = {
      ...existing,
      status: 'cancelled',
      cancelledAt: at,
      cancelReason: reason?.trim() || undefined,
      updatedAt: at,
    };
    await this.db.transact(
      [DEMO_STORES.purchaseOrders, DEMO_STORES.purchasingEvents],
      async (tx) => {
        tx.put(DEMO_STORES.purchaseOrders, updated);
        tx.put(
          DEMO_STORES.purchasingEvents,
          this.event(actor, businessId, 'po.cancelled', 'purchase_order', orderId, {
            branchId: existing.branchId,
            note: reason?.trim() || undefined,
          }),
        );
      },
    );
    return updated;
  }

  // -- deliveries -------------------------------------------------------------------

  async listOrderDeliveries(businessId: string, orderId: string): Promise<ReceivingRecord[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    await this.mustGetStoredOrder(businessId, orderId);
    const all = await this.db.getAll<ReceivingRecord>(DEMO_STORES.receivingRecords, businessId);
    return all
      .filter((r) => r.purchaseOrderId === orderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Committed qty per order-line key: completed acc+rej plus pending delivered. */
  private committedQuantities(
    order: PurchaseOrder,
    receipts: ReceivingRecord[],
  ): Map<string, number> {
    const committed = new Map<string, number>();
    for (const r of receipts) {
      if (r.purchaseOrderId !== order.id) continue;
      for (const rl of r.lines) {
        const key = poLineKey(rl.productId, rl.variantId);
        const qty = r.status === 'completed' ? rl.acceptedQty + rl.rejectedQty : rl.deliveredQty;
        committed.set(key, (committed.get(key) ?? 0) + qty);
      }
    }
    return committed;
  }

  async createDelivery(
    businessId: string,
    orderId: string,
    input: DeliveryInput,
  ): Promise<ReceivingRecord> {
    await this.ensureSeeded();
    // The inventory service enforces physical receiving permissions itself.
    const order = await this.mustGetStoredOrder(businessId, orderId);
    const [derived] = await this.deriveOrders(businessId, [order]);
    const effective = derived!;
    if (effective.status !== 'ordered' && effective.status !== 'partially_received') {
      throw new DemoPurchasingError(
        'Deliveries can only be recorded against an ordered purchase order',
        'CONFLICT',
      );
    }
    if (!input.lines.length) {
      throw new DemoPurchasingError('Add at least one delivered product line', 'VALIDATION');
    }

    const receipts = await this.db.getAll<ReceivingRecord>(
      DEMO_STORES.receivingRecords,
      businessId,
    );
    const committed = this.committedQuantities(order, receipts);
    const lineByKey = new Map(effective.lines.map((l) => [poLineKey(l.productId, l.variantId), l]));

    const seen = new Set<string>();
    const lines = input.lines.map((l) => {
      if (!Number.isInteger(l.deliveredQty) || l.deliveredQty <= 0) {
        throw new DemoPurchasingError(
          'Delivered quantities must be positive integers',
          'VALIDATION',
        );
      }
      const key = poLineKey(l.productId, l.variantId);
      if (seen.has(key)) {
        throw new DemoPurchasingError('Duplicate product line in this delivery', 'VALIDATION');
      }
      seen.add(key);
      const orderLine = lineByKey.get(key);
      if (!orderLine) {
        throw new DemoPurchasingError('This product is not on the purchase order', 'VALIDATION');
      }
      const already = committed.get(key) ?? 0;
      const remaining = orderLine.orderedQty - already;
      if (l.deliveredQty > remaining) {
        throw new DemoPurchasingError(
          `Cannot deliver ${l.deliveredQty} × ${orderLine.productName}: only ${remaining} outstanding`,
          'VALIDATION',
        );
      }
      return {
        productId: l.productId,
        variantId: l.variantId,
        expectedQty: remaining,
        deliveredQty: l.deliveredQty,
      };
    });

    const record = await this.inventory.createReceiving(businessId, {
      branchId: order.branchId,
      reference: `${order.poNumber} — delivery`,
      purchaseOrderId: order.id,
      notes: input.notes?.trim() || undefined,
      lines,
    });

    const actor = await this.actor();
    if (actor) {
      await this.db.put(
        DEMO_STORES.purchasingEvents,
        this.event(actor, businessId, 'po.delivery_created', 'purchase_order', order.id, {
          branchId: order.branchId,
          note: record.reference,
        }),
      );
    }
    return record;
  }

  async inspectDelivery(
    businessId: string,
    orderId: string,
    receivingId: string,
    input: DeliveryInspectionInput,
  ): Promise<ReceivingRecord> {
    await this.ensureSeeded();
    await this.mustGetStoredOrder(businessId, orderId);
    const record = await this.db.get<ReceivingRecord>(DEMO_STORES.receivingRecords, receivingId);
    if (!record || record.businessId !== businessId || record.purchaseOrderId !== orderId) {
      throw new DemoPurchasingError('Delivery not found for this order', 'NOT_FOUND');
    }
    // Inventory service enforces physical permissions and validates
    // accepted + rejected = delivered per line, then posts stock atomically.
    const done = await this.inventory.inspectReceiving(businessId, receivingId, input);

    const actor = await this.actor();
    if (actor) {
      await this.db.put(
        DEMO_STORES.purchasingEvents,
        this.event(actor, businessId, 'po.delivery_inspected', 'purchase_order', orderId, {
          branchId: record.branchId,
          note: record.reference,
        }),
      );
    }
    return done;
  }

  // -- reporting & audit --------------------------------------------------------------

  async getSummary(businessId: string): Promise<PurchasingSummary> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    const [suppliers, orders, receipts] = await Promise.all([
      this.db.getAll<Supplier>(DEMO_STORES.suppliers, businessId),
      this.db.getAll<PurchaseOrder>(DEMO_STORES.purchaseOrders, businessId),
      this.db.getAll<ReceivingRecord>(DEMO_STORES.receivingRecords, businessId),
    ]);
    const derived = await this.deriveOrders(businessId, orders);
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const receivedThisMonth = receipts.filter(
      (r) =>
        r.purchaseOrderId && r.status === 'completed' && r.inspectedAt?.startsWith(monthPrefix),
    ).length;
    return {
      activeSuppliers: suppliers.filter((s) => s.status === 'active').length,
      draftOrders: derived.filter((o) => o.status === 'draft').length,
      pendingApproval: derived.filter((o) => o.status === 'pending_approval').length,
      awaitingDelivery: derived.filter((o) => o.status === 'approved' || o.status === 'ordered')
        .length,
      partiallyReceived: derived.filter((o) => o.status === 'partially_received').length,
      completedOrders: derived.filter((o) => o.status === 'received').length,
      cancelledOrders: derived.filter((o) => o.status === 'cancelled').length,
      outstandingUnits: derived.reduce(
        (s, o) => s + o.lines.reduce((a, l) => a + l.outstandingQty, 0),
        0,
      ),
      receivedThisMonth,
    };
  }

  async listEvents(businessId: string, entityId?: string): Promise<PurchaseOrderEvent[]> {
    await this.ensureSeeded();
    await this.requireActor(VIEW_PERMS);
    let items = await this.db.getAll<PurchaseOrderEvent>(DEMO_STORES.purchasingEvents, businessId);
    if (entityId) items = items.filter((e) => e.entityId === entityId);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

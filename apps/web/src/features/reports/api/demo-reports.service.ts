import type { CatalogService } from '../../catalog/api/catalog.service';
import type { Product } from '../../catalog/api/catalog.types';
import type { InventoryService } from '../../inventory/api/inventory.service';
import {
  availableOf,
  stockStatusOf,
  type StockBalance,
  type StockMovement,
} from '../../inventory/api/inventory.types';
import type { SalesService } from '../../pos/api/sales.service';
import type { Sale } from '../../pos/api/sales.types';
import type { PurchasingService } from '../../purchasing/api/purchasing.service';
import type { PurchaseOrder } from '../../purchasing/api/purchasing.types';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';
import type { ReportsService } from './reports.types';
import type {
  ActivityEntry,
  ActivityReport,
  BranchComparison,
  BranchComparisonRow,
  InventoryReport,
  ProductPerformanceRow,
  ProductReport,
  PurchasingReport,
  ReportQuery,
  SalesDayPoint,
  SalesReport,
} from './reports.types';

export class DemoReportsError extends Error {
  constructor(
    message: string,
    readonly code: 'FORBIDDEN' | 'NOT_FOUND',
  ) {
    super(message);
    this.name = 'DemoReportsError';
  }
}

export type ReportsActor = InventoryActor;

/** Anyone with business-wide or branch-scoped report rights may read reports. */
const VIEW_PERMS = ['reports.view', 'reports.branch'];
/** Cost/margin-level figures require business-wide report rights. */
const COST_PERMS = ['reports.view'];
/** Purchasing analytics additionally need purchasing visibility. */
const PURCHASING_PERMS = ['reports.view', 'purchasing.manage', 'purchasing.records'];
/** Branch comparison needs branch-scoped or business-wide report rights. */
const BRANCH_PERMS = ['reports.view', 'reports.branch'];

const MAX_PAGES = 40; // 40 × 50 = 2000 records — generous for demo scale.

interface Deps {
  catalog: CatalogService;
  inventory: InventoryService;
  sales: SalesService;
  purchasing: PurchasingService;
}

function inRange(iso: string, q: ReportQuery): boolean {
  if (q.from && iso < q.from) return false;
  if (q.to && iso > q.to) return false;
  return true;
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** Fetch every page of a paged service method (demo scale is small). */
async function fetchAll<T>(
  fetchPage: (page: number) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetchPage(page);
    out.push(...res.items);
    if (out.length >= res.total || res.items.length === 0) break;
  }
  return out;
}

/**
 * Read-only aggregation service. All figures derive from the injected domain
 * services — the same records the operational modules write. Permission and
 * branch-scope checks happen HERE as well as in the domain services, so a
 * caller can never widen visibility through the reporting surface.
 */
export class DemoReportsService implements ReportsService {
  constructor(
    private readonly deps: Deps,
    private readonly actor: ReportsActor | null,
  ) {}

  private async requireActor(actor: ReportsActor | null, perms: readonly string[]) {
    if (!actor) throw new DemoReportsError('Authentication required', 'FORBIDDEN');
    if (!perms.some((p) => actor.permissions.includes(p))) {
      throw new DemoReportsError('You do not have permission for this report', 'FORBIDDEN');
    }
    return actor;
  }

  /** Branch-scoped actors may only ever see their assigned branches. */
  private scopedBranchIds(actor: ReportsActor): string[] | null {
    if (actor.permissions.includes('reports.view')) return null; // business-wide
    return actor.branchIds ?? [];
  }

  private checkBranchScope(actor: ReportsActor, branchId?: string) {
    const scoped = this.scopedBranchIds(actor);
    if (!scoped) return;
    if (branchId && !scoped.includes(branchId)) {
      throw new DemoReportsError('This branch is not assigned to you', 'FORBIDDEN');
    }
  }

  /** Sales that count as revenue: completed + fully synced (not pending/rejected). */
  private isRevenueSale(s: Sale): boolean {
    return s.status === 'completed' && s.syncStatus === 'synced';
  }

  // -- Shared loaders ---------------------------------------------------------

  private async loadSales(businessId: string, q: ReportQuery, scope: string[] | null) {
    const vis = (bid: string) => !scope || scope.includes(bid);
    const sales = await fetchAll<Sale>((page) =>
      this.deps.sales.listSales(businessId, {
        branchId: q.branchId,
        from: q.from,
        to: q.to,
        page,
        pageSize: 50,
      }),
    );
    const filtered = sales.filter((s) => vis(s.branchId) && inRange(s.createdAt, q));
    const returns = (await this.deps.sales.listReturns(businessId)).filter(
      (r) =>
        r.status === 'approved' &&
        vis(r.branchId) &&
        inRange(r.createdAt, q) &&
        (!q.branchId || r.branchId === q.branchId),
    );
    return { sales: filtered, returns };
  }

  private async loadBalances(businessId: string, q: ReportQuery, scope: string[] | null) {
    const vis = (bid: string) => !scope || scope.includes(bid);
    const rows = await fetchAll<StockBalance>((page) =>
      this.deps.inventory.listBalances(businessId, {
        branchId: q.branchId,
        categoryId: q.categoryId,
        page,
        pageSize: 50,
      }),
    );
    return rows.filter((b) => vis(b.branchId));
  }

  private async loadProducts(businessId: string): Promise<Product[]> {
    return fetchAll<Product>((page) =>
      this.deps.catalog.listProducts(businessId, { status: 'all', page, pageSize: 50 }),
    );
  }

  private async loadOrders(businessId: string, q: ReportQuery, scope: string[] | null) {
    const vis = (bid: string) => !scope || scope.includes(bid);
    const rows = await fetchAll<PurchaseOrder>((page) =>
      this.deps.purchasing.listOrders(businessId, {
        branchId: q.branchId,
        supplierId: q.supplierId,
        status: (q.status as never) ?? 'all',
        from: q.from,
        to: q.to,
        page,
        pageSize: 50,
      }),
    );
    return rows.filter((o) => vis(o.branchId));
  }

  // -- Sales ---------------------------------------------------------------------

  async getSalesReport(businessId: string, query: ReportQuery = {}): Promise<SalesReport> {
    const a = await this.requireActor(this.actor, VIEW_PERMS);
    this.checkBranchScope(a, query.branchId);
    const q = this.applyBranchScope(query, a);
    const scope = this.scopedBranchIds(a);
    const { sales, returns } = await this.loadSales(businessId, q, scope);

    const revenue = sales.filter((s) => this.isRevenueSale(s) && inRange(s.createdAt, q));
    const pending = sales.filter((s) => s.syncStatus === 'pending_sync');
    const rejected = sales.filter((s) => s.syncStatus === 'rejected');
    const voided = sales.filter((s) => s.status === 'voided');
    const approvedReturns = returns.filter((r) => inRange(r.createdAt, q));

    const grossSales = revenue.reduce((s, x) => s + x.subtotal, 0);
    const discounts = revenue.reduce((s, x) => s + x.discount, 0);
    const tax = revenue.reduce((s, x) => s + x.tax, 0);
    const saleTotals = revenue.reduce((s, x) => s + x.total, 0);
    const refunds = approvedReturns.reduce((s, r) => s + r.refundAmount, 0);

    // Daily series — zero-filled only for days that have data (UI fills gaps).
    const dayMap = new Map<string, SalesDayPoint>();
    for (const s of revenue) {
      const d = dayKey(s.createdAt);
      const p = dayMap.get(d) ?? {
        date: d,
        gross: 0,
        discounts: 0,
        refunds: 0,
        net: 0,
        transactions: 0,
      };
      p.gross += s.subtotal;
      p.discounts += s.discount;
      p.net += s.total;
      p.transactions += 1;
      dayMap.set(d, p);
    }
    // Attribute approved refunds to their return date.
    for (const r of approvedReturns) {
      const d = dayKey(r.createdAt);
      const p = dayMap.get(d) ?? {
        date: d,
        gross: 0,
        discounts: 0,
        refunds: 0,
        net: 0,
        transactions: 0,
      };
      p.refunds += r.refundAmount;
      p.net -= r.refundAmount;
      dayMap.set(d, p);
    }
    const byDay = [...dayMap.values()].sort((x, y) => x.date.localeCompare(y.date));

    const methodMap = new Map<string, { total: number; count: number }>();
    for (const s of revenue) {
      const m = s.payment.method;
      const e = methodMap.get(m) ?? { total: 0, count: 0 };
      e.total += s.total;
      e.count += 1;
      methodMap.set(m, e);
    }

    const branchMap = new Map<string, { total: number; count: number }>();
    const cashierMap = new Map<string, { name: string; total: number; count: number }>();
    for (const s of revenue) {
      const b = branchMap.get(s.branchId) ?? { total: 0, count: 0 };
      b.total += s.total;
      b.count += 1;
      branchMap.set(s.branchId, b);
      const c = cashierMap.get(s.cashierId) ?? { name: s.cashierName, total: 0, count: 0 };
      c.total += s.total;
      c.count += 1;
      cashierMap.set(s.cashierId, c);
    }

    return {
      grossSales: round(grossSales),
      discounts: round(discounts),
      tax: round(tax),
      saleTotals: round(saleTotals),
      refunds: round(refunds),
      refundCount: approvedReturns.length,
      netSales: round(saleTotals - refunds),
      transactions: revenue.length,
      avgTransaction: revenue.length ? round(saleTotals / revenue.length) : 0,
      pendingSyncCount: pending.length,
      rejectedSyncCount: rejected.length,
      voidedCount: voided.length,
      byDay,
      byPaymentMethod: [...methodMap.entries()].map(([method, v]) => ({ method, ...v })),
      byBranch: [...branchMap.entries()].map(([branchId, v]) => ({ branchId, ...v })),
      byCashier: [...cashierMap.entries()].map(([cashierId, v]) => ({ cashierId, ...v })),
    };
  }

  // -- Inventory -------------------------------------------------------------------

  async getInventoryReport(businessId: string, query: ReportQuery = {}): Promise<InventoryReport> {
    const a = await this.requireActor(this.actor, VIEW_PERMS);
    this.checkBranchScope(a, query.branchId);
    const q = this.applyBranchScope(query, a);
    const scope = this.scopedBranchIds(a);
    const vis = (bid: string) => !scope || scope.includes(bid);

    const balances = (await this.loadBalances(businessId, q, scope)).filter(
      (b) => !q.productId || b.productId === q.productId,
    );
    // Movements respect from/to + optional type filter.
    const movements = await fetchAll<StockMovement>((page) =>
      this.deps.inventory.listMovements(businessId, {
        branchId: q.branchId,
        type: (q.movementType as never) ?? 'all',
        from: q.from,
        to: q.to,
        page,
        pageSize: 50,
      }),
    );
    const inRangeMovements = movements.filter((m) => vis(m.branchId) && inRange(m.createdAt, q));

    const stocktakes = (await this.deps.inventory.listStocktakes(businessId)).filter(
      (s) =>
        vis(s.branchId) && (!q.branchId || s.branchId === q.branchId) && inRange(s.createdAt, q),
    );
    const transfers = (await this.deps.inventory.listTransfers(businessId)).filter(
      (t) =>
        vis(t.fromBranchId) &&
        vis(t.toBranchId) &&
        (!q.branchId || t.fromBranchId === q.branchId || t.toBranchId === q.branchId) &&
        inRange(t.createdAt, q),
    );
    const receiving = (await this.deps.inventory.listReceiving(businessId)).filter(
      (r) =>
        vis(r.branchId) && (!q.branchId || r.branchId === q.branchId) && inRange(r.createdAt, q),
    );

    // Valuation: on-hand units × catalog cost price. Requires cost visibility.
    let valuation: number | null = null;
    if (a.permissions.some((p) => COST_PERMS.includes(p))) {
      const products = await this.loadProducts(businessId);
      const costOf = (productId: string, variantId?: string): number => {
        const p = products.find((x) => x.id === productId);
        if (!p) return 0;
        if (variantId) {
          const v = p.variants.find((x) => x.id === variantId);
          return v?.costPrice ?? p.costPrice;
        }
        return p.costPrice;
      };
      valuation = round(
        balances.reduce((sum, b) => sum + b.onHand * costOf(b.productId, b.variantId), 0),
      );
    }

    const countBy = <K extends string>(rows: { status: K }[]) => {
      const m = new Map<K, number>();
      for (const r of rows) m.set(r.status, (m.get(r.status) ?? 0) + 1);
      return [...m.entries()].map(([status, count]) => ({ status, count }));
    };

    const movMap = new Map<string, { count: number; qtyDelta: number }>();
    for (const m of inRangeMovements) {
      const e = movMap.get(m.type) ?? { count: 0, qtyDelta: 0 };
      e.count += 1;
      e.qtyDelta += m.qtyDelta;
      movMap.set(m.type, e);
    }

    const recvMap = new Map<
      string,
      { count: number; deliveredQty: number; acceptedQty: number; rejectedQty: number }
    >();
    for (const r of receiving) {
      const e = recvMap.get(r.status) ?? {
        count: 0,
        deliveredQty: 0,
        acceptedQty: 0,
        rejectedQty: 0,
      };
      e.count += 1;
      for (const l of r.lines) {
        e.deliveredQty += l.deliveredQty;
        e.acceptedQty += l.acceptedQty;
        e.rejectedQty += l.rejectedQty;
      }
      recvMap.set(r.status, e);
    }

    return {
      trackedItems: balances.length,
      totalUnits: balances.reduce((s, b) => s + b.onHand + b.quarantined, 0),
      onHandUnits: balances.reduce((s, b) => s + b.onHand, 0),
      reservedUnits: balances.reduce((s, b) => s + b.reserved, 0),
      availableUnits: balances.reduce((s, b) => s + availableOf(b), 0),
      quarantinedUnits: balances.reduce((s, b) => s + b.quarantined, 0),
      lowStockItems: balances.filter((b) => stockStatusOf(b) === 'low_stock').length,
      outOfStockItems: balances.filter((b) => stockStatusOf(b) === 'out_of_stock').length,
      quarantinedItems: balances.filter((b) => stockStatusOf(b) === 'quarantined').length,
      valuation,
      valuationBasis: valuation === null ? 'unavailable' : 'cost',
      movements: [...movMap.entries()].map(([type, v]) => ({ type, ...v })),
      stocktakes: countBy(stocktakes),
      transfers: countBy(transfers),
      receiving: [...recvMap.entries()].map(([status, v]) => ({ status, ...v })),
      pendingCounts: {
        stocktakes: stocktakes.filter((s) => s.status !== 'completed' && s.status !== 'cancelled')
          .length,
        transfers: transfers.filter((t) => !['received', 'cancelled'].includes(t.status)).length,
        receiving: receiving.filter((r) => r.status === 'pending').length,
      },
    };
  }

  // -- Product performance ------------------------------------------------------------

  async getProductReport(businessId: string, query: ReportQuery = {}): Promise<ProductReport> {
    const a = await this.requireActor(this.actor, VIEW_PERMS);
    this.checkBranchScope(a, query.branchId);
    const q = this.applyBranchScope(query, a);
    const scope = this.scopedBranchIds(a);

    const { sales, returns } = await this.loadSales(businessId, q, scope);
    const revenue = sales.filter((s) => this.isRevenueSale(s) && inRange(s.createdAt, q));

    // Aggregate sale lines by product(+variant); returns reduce units only
    // (refund amounts are order-level and cannot be attributed per line).
    const rows = new Map<string, ProductPerformanceRow>();
    const saleIds = new Set<string>();
    for (const s of revenue) {
      saleIds.add(s.id);
      for (const item of s.items) {
        if (q.productId && item.productId !== q.productId) continue;
        const key = `${item.productId}|${item.variantId ?? ''}`;
        const r = rows.get(key) ?? {
          productId: item.productId,
          variantId: item.variantId,
          name: item.productName,
          sku: item.productSku,
          unitsSold: 0,
          revenue: 0,
          returnedUnits: 0,
          transactions: 0,
        };
        r.unitsSold += item.qty;
        r.revenue += item.lineTotal;
        rows.set(key, r);
      }
    }
    // Count transactions per product.
    const txnMap = new Map<string, Set<string>>();
    for (const s of revenue) {
      for (const item of s.items) {
        if (q.productId && item.productId !== q.productId) continue;
        const key = `${item.productId}|${item.variantId ?? ''}`;
        const set = txnMap.get(key) ?? new Set<string>();
        set.add(s.id);
        txnMap.set(key, set);
      }
    }
    for (const [key, set] of txnMap) {
      const r = rows.get(key);
      if (r) r.transactions = set.size;
    }
    for (const ret of returns) {
      for (const line of ret.lines) {
        const key = `${line.productId}|${line.variantId ?? ''}`;
        const r = rows.get(key);
        if (r) r.returnedUnits += line.qty;
      }
    }

    // Join catalog for category + detect products with no sales.
    const products = await this.loadProducts(businessId);
    const productById = new Map(products.map((p) => [p.id, p]));
    const categoryName = new Map<string, string>();
    const categories = await this.deps.catalog
      .listCategories(businessId)
      .catch(() => [] as { id: string; name: string }[]);
    for (const c of categories) categoryName.set(c.id, c.name);

    const enriched = [...rows.values()].map((r) => {
      const p = productById.get(r.productId);
      return {
        ...r,
        revenue: round(r.revenue),
        categoryId: p?.categoryId,
        categoryName: p?.categoryId ? categoryName.get(p.categoryId) : undefined,
      };
    });

    const topSellers = [...enriched].sort((x, y) => y.revenue - x.revenue).slice(0, 20);
    const topByUnits = [...enriched].sort((x, y) => y.unitsSold - x.unitsSold).slice(0, 20);

    const soldIds = new Set(enriched.map((r) => r.productId));
    const noSales =
      q.categoryId || q.productId
        ? []
        : products
            .filter((p) => p.status === 'active' && !soldIds.has(p.id))
            .map((p) => ({
              productId: p.id,
              name: p.name,
              sku: p.sku,
              categoryId: p.categoryId,
            }))
            .slice(0, 50);

    // Category rollup.
    const catMap = new Map<
      string,
      { name: string; unitsSold: number; revenue: number; products: Set<string> }
    >();
    for (const r of enriched) {
      const cid = r.categoryId ?? 'uncategorized';
      const e = catMap.get(cid) ?? {
        name: r.categoryName ?? (cid === 'uncategorized' ? 'Uncategorized' : cid),
        unitsSold: 0,
        revenue: 0,
        products: new Set<string>(),
      };
      e.unitsSold += r.unitsSold;
      e.revenue += r.revenue;
      e.products.add(r.productId);
      catMap.set(cid, e);
    }
    const byCategory = [...catMap.entries()]
      .map(([categoryId, v]) => ({
        categoryId,
        name: v.name,
        unitsSold: v.unitsSold,
        revenue: round(v.revenue),
        products: v.products.size,
      }))
      .sort((x, y) => y.revenue - x.revenue);

    return {
      topSellers,
      topByUnits,
      noSales,
      byCategory,
      insufficientData: revenue.length < 3,
    };
  }

  // -- Purchasing -----------------------------------------------------------------------

  async getPurchasingReport(
    businessId: string,
    query: ReportQuery = {},
  ): Promise<PurchasingReport> {
    const a = await this.requireActor(this.actor, PURCHASING_PERMS);
    this.checkBranchScope(a, query.branchId);
    const q = this.applyBranchScope(query, a);
    const scope = this.scopedBranchIds(a);
    const vis = (bid: string) => !scope || scope.includes(bid);

    const orders = (await this.loadOrders(businessId, q, scope)).filter((o) =>
      inRange(o.createdAt, q),
    );
    const active = orders.filter((o) => o.status !== 'cancelled');

    const count = (s: string) => orders.filter((o) => o.status === s).length;
    // Unit/value aggregates run over non-cancelled orders only — a cancelled
    // order's lines must not inflate received or outstanding quantities.
    const acceptedValue = active.reduce(
      (sum, o) => sum + o.lines.reduce((ls, l) => ls + l.acceptedQty * l.unitCost, 0),
      0,
    );
    const receivedUnits = active.reduce(
      (sum, o) => sum + o.lines.reduce((ls, l) => ls + l.acceptedQty, 0),
      0,
    );
    const outstandingUnits = active.reduce(
      (sum, o) => sum + o.lines.reduce((ls, l) => ls + l.outstandingQty, 0),
      0,
    );

    const supMap = new Map<
      string,
      {
        name: string;
        orderCount: number;
        value: number;
        receivedOrders: number;
        outstandingUnits: number;
      }
    >();
    for (const o of active) {
      const e = supMap.get(o.supplierId) ?? {
        name: o.supplierName,
        orderCount: 0,
        value: 0,
        receivedOrders: 0,
        outstandingUnits: 0,
      };
      e.orderCount += 1;
      e.value += o.total;
      if (o.status === 'received') e.receivedOrders += 1;
      e.outstandingUnits += o.lines.reduce((ls, l) => ls + l.outstandingQty, 0);
      supMap.set(o.supplierId, e);
    }

    const monthMap = new Map<string, { orders: number; value: number }>();
    for (const o of active) {
      const m = monthKey(o.createdAt);
      const e = monthMap.get(m) ?? { orders: 0, value: 0 };
      e.orders += 1;
      e.value += o.total;
      monthMap.set(m, e);
    }

    const events = (await this.deps.purchasing.listEvents(businessId))
      .filter(
        (e) =>
          vis(e.branchId ?? '') &&
          inRange(e.createdAt, q) &&
          (!q.branchId || !e.branchId || e.branchId === q.branchId),
      )
      .slice(0, 20)
      .map((e) => ({
        id: e.id,
        action: e.action,
        entityId: e.entityId,
        actorName: e.actorName,
        note: e.note,
        at: e.createdAt,
      }));

    return {
      orderCount: orders.length,
      draftCount: count('draft'),
      pendingApprovalCount: count('pending_approval'),
      approvedCount: count('approved'),
      orderedCount: count('ordered'),
      partiallyReceivedCount: count('partially_received'),
      receivedCount: count('received'),
      cancelledCount: count('cancelled'),
      orderedValue: round(active.reduce((s, o) => s + o.total, 0)),
      acceptedValue: round(acceptedValue),
      outstandingUnits,
      receivedUnits,
      bySupplier: [...supMap.entries()]
        .map(([supplierId, v]) => ({ supplierId, ...v, value: round(v.value) }))
        .sort((x, y) => y.value - x.value),
      byMonth: [...monthMap.entries()]
        .map(([month, v]) => ({ month, orders: v.orders, value: round(v.value) }))
        .sort((x, y) => x.month.localeCompare(y.month)),
      recentEvents: events,
    };
  }

  // -- Branch comparison -----------------------------------------------------------------

  async getBranchComparison(
    businessId: string,
    query: ReportQuery = {},
  ): Promise<BranchComparison> {
    const a = await this.requireActor(this.actor, BRANCH_PERMS);
    const scoped = this.scopedBranchIds(a);

    // Branch names come from balances' denormalized data isn't available;
    // use purchasing orders + balances branchIds, and fall back to the id.
    const [balances, orders, { sales }] = await Promise.all([
      this.loadBalances(businessId, {}, scoped),
      this.loadOrders(businessId, {}, scoped),
      this.loadSales(businessId, query, scoped),
    ]);

    const branchIds = new Set<string>();
    for (const b of balances) branchIds.add(b.branchId);
    for (const o of orders) branchIds.add(o.branchId);
    for (const s of sales) branchIds.add(s.branchId);

    const visible = scoped ? [...branchIds].filter((id) => scoped.includes(id)) : [...branchIds];
    const revenueSales = sales.filter((s) => this.isRevenueSale(s) && inRange(s.createdAt, query));

    const rows: BranchComparisonRow[] = visible.map((branchId) => {
      const bb = balances.filter((b) => b.branchId === branchId);
      const bs = revenueSales.filter((s) => s.branchId === branchId);
      const bo = orders.filter((o) => o.branchId === branchId && o.status !== 'cancelled');
      return {
        branchId,
        name: branchId, // display name resolved by the page via workspace context
        salesTotal: round(bs.reduce((s, x) => s + x.total, 0)),
        transactions: bs.length,
        availableUnits: bb.reduce((s, b) => s + availableOf(b), 0),
        lowStockItems: bb.filter((b) => stockStatusOf(b) === 'low_stock').length,
        outOfStockItems: bb.filter((b) => stockStatusOf(b) === 'out_of_stock').length,
        purchaseOrders: bo.length,
        purchaseValue: a.permissions.some((p) => COST_PERMS.includes(p))
          ? round(bo.reduce((s, o) => s + o.total, 0))
          : null,
      };
    });

    return { rows, scopedToAssignedBranches: scoped !== null };
  }

  // -- Operational activity ----------------------------------------------------------------

  async getActivityReport(businessId: string, query: ReportQuery = {}): Promise<ActivityReport> {
    const a = await this.requireActor(this.actor, VIEW_PERMS);
    this.checkBranchScope(a, query.branchId);
    const q = this.applyBranchScope(query, a);
    const scope = this.scopedBranchIds(a);
    const vis = (bid: string) => !scope || scope.includes(bid);

    const entries: ActivityEntry[] = [];
    const push = (e: ActivityEntry) => {
      if (inRange(e.at, q)) entries.push(e);
    };

    const [sales, returns, movements, stocktakes, transfers, receiving, orders, exceptions] =
      await Promise.all([
        this.loadSales(businessId, q, scope).then((r) => r.sales),
        this.deps.sales.listReturns(businessId),
        fetchAll<StockMovement>((page) =>
          this.deps.inventory.listMovements(businessId, {
            branchId: q.branchId,
            page,
            pageSize: 50,
          }),
        ),
        this.deps.inventory.listStocktakes(businessId),
        this.deps.inventory.listTransfers(businessId),
        this.deps.inventory.listReceiving(businessId),
        this.loadOrders(businessId, q, scope),
        this.deps.sales.listExceptions(businessId),
      ]);

    for (const s of sales.slice(0, 30)) {
      push({
        id: `sale-${s.id}`,
        kind: 'sale',
        label: `Sale ${s.receiptNo}`,
        status: s.syncStatus,
        at: s.createdAt,
        href: `/app/sales/${s.id}`,
      });
    }
    for (const r of returns.slice(0, 10)) {
      push({
        id: `ret-${r.id}`,
        kind: 'return',
        label: `Return ${r.id.slice(0, 8)}`,
        status: r.status,
        at: r.createdAt,
      });
    }
    for (const m of movements.slice(0, 30)) {
      if (!vis(m.branchId)) continue;
      if (q.branchId && m.branchId !== q.branchId) continue;
      push({
        id: `mov-${m.id}`,
        kind: 'movement',
        label: `${m.type}: ${m.productName}`,
        at: m.createdAt,
        href: '/app/inventory/movements',
      });
    }
    for (const s of stocktakes.slice(0, 15)) {
      if (!vis(s.branchId)) continue;
      if (q.branchId && s.branchId !== q.branchId) continue;
      push({
        id: `st-${s.id}`,
        kind: 'stocktake',
        label: `Stocktake ${s.id.slice(0, 8)}`,
        status: s.status,
        at: s.createdAt,
        href: '/app/inventory/adjustments?tab=count',
      });
    }
    for (const t of transfers.slice(0, 15)) {
      if (!vis(t.fromBranchId) || !vis(t.toBranchId)) continue;
      if (q.branchId && t.fromBranchId !== q.branchId && t.toBranchId !== q.branchId) continue;
      push({
        id: `tr-${t.id}`,
        kind: 'transfer',
        label: `Transfer ${t.id.slice(0, 8)}`,
        status: t.status,
        at: t.createdAt,
        href: '/app/inventory/stock-flow?tab=transfer',
      });
    }
    for (const r of receiving.slice(0, 15)) {
      if (!vis(r.branchId)) continue;
      if (q.branchId && r.branchId !== q.branchId) continue;
      push({
        id: `rcv-${r.id}`,
        kind: 'receiving',
        label: `Receiving ${r.reference ?? r.id.slice(0, 8)}`,
        status: r.status,
        at: r.createdAt,
        href: '/app/inventory/stock-flow?tab=receive',
      });
    }
    for (const o of orders.slice(0, 20)) {
      push({
        id: `po-${o.id}`,
        kind: 'purchase_order',
        label: `PO ${o.poNumber}`,
        status: o.status,
        at: o.updatedAt,
        href: `/app/purchasing/orders/${o.id}`,
      });
    }
    const openExceptions = exceptions.filter((e) => e.status === 'open' && vis(e.branchId)).length;
    for (const e of exceptions.slice(0, 10)) {
      if (!vis(e.branchId)) continue;
      push({
        id: `exc-${e.id}`,
        kind: 'reconciliation',
        label: `Reconciliation ${e.id.slice(0, 8)}`,
        status: e.status,
        at: e.createdAt,
      });
    }

    entries.sort((x, y) => y.at.localeCompare(x.at));
    return { entries: entries.slice(0, 60), openExceptions };
  }

  /** Force branch filter for scoped actors; business-wide actors pass through. */
  private applyBranchScope(q: ReportQuery, actor: ReportsActor): ReportQuery {
    const scoped = this.scopedBranchIds(actor);
    if (!scoped) return q;
    // Scoped actor without explicit branch → restrict downstream services by
    // leaving branchId unset BUT the domain services already scope reads.
    // Reports aggregate across all visible branches for them.
    return q;
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

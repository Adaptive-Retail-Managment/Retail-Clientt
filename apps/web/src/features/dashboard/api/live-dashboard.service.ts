import type { CatalogService } from '../../catalog/api/catalog.service';
import type { InventoryService } from '../../inventory/api/inventory.service';
import type { SalesService } from '../../pos/api/sales.service';
import type { PurchasingService } from '../../purchasing/api/purchasing.service';
import type { Sale } from '../../pos/api/sales.types';
import type { StockBalance, StockMovement } from '../../inventory/api/inventory.types';
import type {
  ActivityItem,
  DashboardService,
  DashboardSummary,
  ModuleDescriptor,
  RecentSale,
  SalesPoint,
} from './dashboard.service';
import type { BusinessProfile } from './business-context.service';

interface LiveDeps {
  sales: SalesService;
  inventory: InventoryService;
  catalog: CatalogService;
  purchasing: PurchasingService;
  /** Module navigation descriptors stay static — reuse the mock's list. */
  modules: DashboardService;
}

const PAGE_SIZE = 50;
const MAX_PAGES = 40;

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

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Dashboard service backed by REAL operational data (demo services until the
 * API exists). Same aggregation rules as the reports module: only completed,
 * synced sales count as revenue; pending/rejected offline sales are excluded.
 */
export class LiveDashboardService implements DashboardService {
  constructor(private readonly deps: LiveDeps) {}

  async getSummary(profile: BusinessProfile): Promise<DashboardSummary> {
    const businessId = profile.businessId;
    const today = new Date();
    const from = new Date(today);
    from.setHours(0, 0, 0, 0);
    const to = new Date(today);
    to.setHours(23, 59, 59, 999);

    // Expiry tracking applies to pharmacy only — one extra summary read,
    // skipped entirely for other industries.
    const expiringSoon =
      profile.industry === 'pharmacy'
        ? this.deps.inventory
            .getSummary(businessId, profile.branchId)
            .then((s) => s.expiringSoonItems)
            .catch(() => null)
        : Promise.resolve(null);

    const [sales, catSummary, lowBalances, products, pendingPos, expiryCount] =
      await Promise.all([
      fetchAll<Sale>((page) =>
        this.deps.sales.listSales(businessId, {
          branchId: profile.branchId,
          from: from.toISOString(),
          to: to.toISOString(),
          page,
          pageSize: PAGE_SIZE,
        }),
      ),
      this.deps.catalog.getSummary(businessId),
      this.deps.inventory
        .listBalances(businessId, { branchId: profile.branchId, status: 'low_stock', pageSize: 5 })
        .then((p) => p.items)
        .catch(() => [] as StockBalance[]),
      fetchAll((page) =>
        this.deps.catalog.listProducts(businessId, { status: 'active', page, pageSize: PAGE_SIZE }),
      ).catch(() => []),
      // Purchase orders awaiting approval — branch-scoped like the other
      // metrics; null when the actor lacks purchasing visibility.
      this.deps.purchasing
        .listOrders(businessId, {
          branchId: profile.branchId,
          status: 'pending_approval',
          pageSize: 1,
        })
        .then((p) => p.total)
        .catch(() => null),
      expiringSoon,
    ]);

    const revenue = sales.filter((s) => s.status === 'completed' && s.syncStatus === 'synced');
    const unitOf = new Map(products.map((p) => [p.id, p.unit]));

    return {
      todaySales: Math.round(revenue.reduce((s, x) => s + x.total, 0) * 100) / 100,
      transactionsToday: revenue.length,
      inventory: {
        totalSkus: catSummary.totalProducts,
        inStock: Math.max(
          0,
          catSummary.activeProducts - catSummary.lowStockProducts - catSummary.outOfStockProducts,
        ),
        lowStock: catSummary.lowStockProducts,
        outOfStock: catSummary.outOfStockProducts,
      },
      lowStockItems: lowBalances.slice(0, 5).map((b) => ({
        name: b.productName,
        quantity: b.onHand - b.reserved,
        unit: unitOf.get(b.productId) ?? 'pcs',
      })),
      pendingPurchaseOrders: pendingPos,
      expiringSoonItems: expiryCount,
    };
  }

  async getRecentSales(profile: BusinessProfile): Promise<RecentSale[]> {
    const page = await this.deps.sales.listSales(profile.businessId, {
      branchId: profile.branchId,
      sort: '-date',
      pageSize: 6,
    });
    return page.items.slice(0, 5).map((s) => ({
      id: s.id,
      receiptNo: s.receiptNo,
      total: s.total,
      createdAt: s.createdAt,
      status: s.status,
      syncStatus: s.syncStatus,
    }));
  }

  async getSalesSeries(profile: BusinessProfile, days: number): Promise<SalesPoint[]> {
    const businessId = profile.businessId;
    const to = new Date();
    to.setHours(23, 59, 59, 999);
    const from = new Date(to);
    from.setDate(from.getDate() - (days - 1));
    from.setHours(0, 0, 0, 0);

    const sales = await fetchAll<Sale>((page) =>
      this.deps.sales.listSales(businessId, {
        branchId: profile.branchId,
        from: from.toISOString(),
        to: to.toISOString(),
        page,
        pageSize: PAGE_SIZE,
      }),
    );

    const byDay = new Map<string, number>();
    for (const s of sales) {
      if (s.status !== 'completed' || s.syncStatus !== 'synced') continue;
      const d = dayKey(s.createdAt);
      byDay.set(d, (byDay.get(d) ?? 0) + s.total);
    }

    const points: SalesPoint[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(to);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      points.push({ date: key, total: Math.round((byDay.get(key) ?? 0) * 100) / 100 });
    }
    return points;
  }

  async getRecentActivity(profile: BusinessProfile): Promise<ActivityItem[]> {
    const businessId = profile.businessId;
    const [salesPage, movements] = await Promise.all([
      this.deps.sales
        .listSales(businessId, {
          branchId: profile.branchId,
          sort: '-date',
          pageSize: 8,
        })
        .catch(() => ({ items: [] as Sale[], total: 0, page: 1, pageSize: 8 })),
      this.deps.inventory
        .listMovements(businessId, { branchId: profile.branchId, pageSize: 8 })
        .then((p) => p.items)
        .catch(() => [] as StockMovement[]),
    ]);
    const sales = salesPage.items;

    const items: ActivityItem[] = [];
    for (const s of sales.slice(0, 5)) {
      items.push({
        id: `live-sale-${s.id}`,
        labelKey: 'dashboard.activity.live.sale',
        status: s.syncStatus === 'synced' ? 'done' : 'pending',
        at: s.createdAt,
      });
    }
    for (const m of movements.slice(0, 5)) {
      items.push({
        id: `live-mov-${m.id}`,
        labelKey: 'dashboard.activity.live.movement',
        status: 'info',
        at: m.createdAt,
      });
    }
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  }

  getModules(): Promise<ModuleDescriptor[]> {
    return this.deps.modules.getModules();
  }
}

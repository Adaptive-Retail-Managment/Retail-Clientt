import { apiGetReportData } from '../../../lib/api-auth';
import { ServiceModeError } from '../../../lib/service-mode';
import { defaultDashboardService } from './mock-dashboard.service';
import type {
  ActivityItem,
  DashboardService,
  DashboardSummary,
  ModuleDescriptor,
  RecentSale,
  SalesPoint,
} from './dashboard.service';
import type { BusinessProfile } from './business-context.service';
import type { SalesService } from '../../pos/api/sales.service';
import type { Sale } from '../../pos/api/sales.types';
import type { InventoryService } from '../../inventory/api/inventory.service';

/**
 * Real Platform dashboard service. Inventory metrics come from the
 * reports endpoints (stock-balance / low-stock / stock-movements). Sales
 * metrics and the recent-sales list come from the sales API via the
 * injected SalesService — only when the actor holds sales.view. Expiry
 * counts come from the inventory summary for pharmacy businesses. Metrics
 * the actor cannot read stay null/empty rather than fabricated.
 */

interface StockBalanceRow {
  productId: string;
  productName: string;
  availableQuantity: number;
}

interface LowStockRow {
  productName: string;
  currentQuantity: number;
}

interface MovementRow {
  id: string;
  type: string;
  occurredAt: string;
}

const UNAVAILABLE = 'No backend endpoint exists for this dashboard metric yet.';
const SALES_PAGE_SIZE = 100;
const SALES_MAX_PAGES = 10;

/** Minimal actor shape — matches the session actor passed by the factory. */
export interface DashboardActor {
  permissions: readonly string[];
}

/** Real service dependencies — absent deps keep metrics honestly unavailable. */
export interface ApiDashboardDeps {
  sales?: SalesService;
  inventory?: InventoryService;
}

/** Mirrors the backend reports gate: reports.view (owner) / reports.branch (manager). */
const REPORT_PERMISSIONS = ['reports.view', 'reports.branch'] as const;
const SALES_PERMISSION = 'sales.view';

async function fetchAllSales(
  sales: SalesService,
  businessId: string,
  query: Parameters<SalesService['listSales']>[1],
): Promise<Sale[]> {
  const out: Sale[] = [];
  for (let page = 1; page <= SALES_MAX_PAGES; page++) {
    const res = await sales.listSales(businessId, { ...query, page, pageSize: SALES_PAGE_SIZE });
    out.push(...res.items);
    if (out.length >= res.total || res.items.length === 0) break;
  }
  return out;
}

function toRecentSale(s: Sale): RecentSale {
  return {
    id: s.id,
    receiptNo: s.receiptNo,
    total: s.total,
    createdAt: s.createdAt,
    status: s.status,
    syncStatus: s.syncStatus,
  };
}

export class ApiDashboardService implements DashboardService {
  private readonly canReadReports: boolean;
  private readonly canReadSales: boolean;
  private readonly sales?: SalesService;
  private readonly inventory?: InventoryService;

  constructor(actor?: DashboardActor, deps: ApiDashboardDeps = {}) {
    // Fail closed: an absent actor means no report permissions.
    this.canReadReports =
      actor !== undefined && REPORT_PERMISSIONS.some((p) => actor.permissions.includes(p));
    this.canReadSales = actor !== undefined && actor.permissions.includes(SALES_PERMISSION);
    this.sales = deps.sales;
    this.inventory = deps.inventory;
  }

  private async salesToday(profile: BusinessProfile): Promise<{
    todaySales: number | null;
    transactionsToday: number | null;
  }> {
    if (!this.canReadSales || !this.sales) return { todaySales: null, transactionsToday: null };
    try {
      const today = new Date();
      const from = new Date(today);
      from.setHours(0, 0, 0, 0);
      const to = new Date(today);
      to.setHours(23, 59, 59, 999);
      const sales = await fetchAllSales(this.sales, profile.businessId, {
        branchId: profile.branchId,
        from: from.toISOString(),
        to: to.toISOString(),
      });
      const completed = sales.filter((s) => s.status === 'completed');
      return {
        todaySales: Math.round(completed.reduce((sum, s) => sum + s.total, 0) * 100) / 100,
        transactionsToday: completed.length,
      };
    } catch {
      // Sales metrics are best-effort — a sales outage must not blank the
      // inventory cards; render them as unavailable instead.
      return { todaySales: null, transactionsToday: null };
    }
  }

  private async expiringSoon(profile: BusinessProfile): Promise<number | null> {
    if (profile.industry !== 'pharmacy' || !this.inventory) return null;
    return this.inventory
      .getSummary(profile.businessId, profile.branchId || null)
      .then((s) => s.expiringSoonItems)
      .catch(() => null);
  }

  async getSummary(profile: BusinessProfile): Promise<DashboardSummary> {
    const [today, expiryCount] = await Promise.all([
      this.salesToday(profile),
      this.expiringSoon(profile),
    ]);

    if (!this.canReadReports) {
      // Roles without report access still see their own sales metrics.
      return {
        todaySales: today.todaySales,
        transactionsToday: today.transactionsToday,
        inventory: null,
        lowStockItems: [],
        pendingPurchaseOrders: null,
        expiringSoonItems: expiryCount,
      };
    }
    const branchId = profile.branchId || null;
    const [balances, low] = await Promise.all([
      apiGetReportData<StockBalanceRow>(profile.businessId, 'inventory/stock-balance', branchId),
      apiGetReportData<LowStockRow>(profile.businessId, 'inventory/low-stock', branchId),
    ]);

    const skus = new Set(balances.map((b) => b.productId));
    // Balance rows are per-variant — aggregate to product level so a product
    // with stock in one variant isn't counted as out of stock.
    const bestAvailable = new Map<string, number>();
    for (const b of balances) {
      bestAvailable.set(
        b.productId,
        Math.max(bestAvailable.get(b.productId) ?? -Infinity, b.availableQuantity),
      );
    }
    const inStock = [...bestAvailable.values()].filter((q) => q > 0).length;
    const outOfStock = [...bestAvailable.values()].filter((q) => q <= 0).length;

    return {
      todaySales: today.todaySales,
      transactionsToday: today.transactionsToday,
      inventory: {
        totalSkus: skus.size,
        inStock,
        lowStock: low.length,
        outOfStock,
      },
      lowStockItems: low.slice(0, 5).map((l) => ({
        name: l.productName,
        quantity: l.currentQuantity,
        unit: 'pcs',
      })),
      pendingPurchaseOrders: null,
      expiringSoonItems: expiryCount,
    };
  }

  async getRecentSales(profile: BusinessProfile): Promise<RecentSale[]> {
    if (!this.canReadSales || !this.sales) return [];
    const page = await this.sales.listSales(profile.businessId, {
      branchId: profile.branchId,
      sort: '-date',
      pageSize: 6,
    });
    return page.items.slice(0, 5).map(toRecentSale);
  }

  getSalesSeries(_profile: BusinessProfile, _days: number): Promise<SalesPoint[]> {
    return Promise.reject(new ServiceModeError(UNAVAILABLE));
  }

  async getRecentActivity(profile: BusinessProfile): Promise<ActivityItem[]> {
    if (!this.canReadReports) return [];
    const movements = await apiGetReportData<MovementRow>(
      profile.businessId,
      'inventory/stock-movements',
      profile.branchId || null,
    );
    return movements.slice(0, 8).map((m) => ({
      id: `api-mov-${m.id}`,
      labelKey: 'dashboard.activity.live.movement',
      status: 'info',
      at: m.occurredAt,
    }));
  }

  /** Module navigation descriptors are static — same list demo uses. */
  getModules(): Promise<ModuleDescriptor[]> {
    return defaultDashboardService.getModules();
  }
}

export const apiDashboardService = new ApiDashboardService();

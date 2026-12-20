import { apiGetReportData } from '../../../lib/api-auth';
import { ServiceModeError } from '../../../lib/service-mode';
import { defaultDashboardService } from './mock-dashboard.service';
import type {
  ActivityItem,
  DashboardService,
  DashboardSummary,
  ModuleDescriptor,
  SalesPoint,
} from './dashboard.service';
import type { BusinessProfile } from './business-context.service';

/**
 * Real Platform dashboard service. Only endpoints that actually exist on
 * the backend are called — today that is the inventory report family
 * (stock-balance / low-stock / stock-movements). Sales, catalog and
 * purchasing have NO backend endpoints yet, so those metrics are reported
 * as unavailable (null/rejected) rather than fabricated as zero.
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

/** Minimal actor shape — matches the session actor passed by the factory. */
export interface DashboardActor {
  permissions: readonly string[];
}

/** Mirrors the backend reports gate: reports.view (owner) / reports.branch (manager). */
const REPORT_PERMISSIONS = ['reports.view', 'reports.branch'] as const;

export class ApiDashboardService implements DashboardService {
  private readonly canReadReports: boolean;

  constructor(actor?: DashboardActor) {
    // Fail closed: an absent actor means no report permissions.
    this.canReadReports =
      actor !== undefined && REPORT_PERMISSIONS.some((p) => actor.permissions.includes(p));
  }

  async getSummary(profile: BusinessProfile): Promise<DashboardSummary> {
    if (!this.canReadReports) {
      // Cashier/seller hold no report permission — report unavailable
      // metrics honestly instead of calling endpoints that will 403.
      return {
        todaySales: null,
        transactionsToday: null,
        inventory: null,
        lowStockItems: [],
        pendingPurchaseOrders: null,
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
      // No sales endpoint — honest null, never a fabricated zero.
      todaySales: null,
      transactionsToday: null,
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
    };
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

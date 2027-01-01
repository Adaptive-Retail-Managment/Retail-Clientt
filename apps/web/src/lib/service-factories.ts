import { getServiceMode } from './service-mode';
import type { CatalogService } from '../features/catalog/api/catalog.service';
import { defaultCatalogService } from '../features/catalog/api/demo-catalog.service';
import { ApiCatalogService } from '../features/catalog/api/api-catalog.service';
import type { InventoryService } from '../features/inventory/api/inventory.service';
import {
  DemoInventoryService,
  type InventoryActor,
} from '../features/inventory/api/demo-inventory.service';
import { ApiInventoryService } from '../features/inventory/api/api-inventory.service';
import { getDemoDatabase } from './demo/idb';
import { getOfflineStore, OfflineQueue } from './offline';
import type { SalesService } from '../features/pos/api/sales.service';
import { DemoSalesService, type SalesActor } from '../features/pos/api/demo-sales.service';
import { ApiSalesService } from '../features/pos/api/api-sales.service';
import type { PurchasingService } from '../features/purchasing/api/purchasing.service';
import { ApiPurchasingService } from '../features/purchasing/api/api-purchasing.service';
import {
  DemoPurchasingService,
  type PurchasingActor,
} from '../features/purchasing/api/demo-purchasing.service';
import type { ReportsService } from '../features/reports/api/reports.types';
import {
  DemoReportsService,
  type ReportsActor,
} from '../features/reports/api/demo-reports.service';
import type { DashboardService } from '../features/dashboard/api/dashboard.service';
import type { BusinessContextService } from '../features/dashboard/api/business-context.service';
import { defaultBusinessContextService } from '../features/dashboard/api/mock-business-context.service';
import { apiBusinessContextService } from '../features/dashboard/api/api-business-context.service';
import { LiveDashboardService } from '../features/dashboard/api/live-dashboard.service';
import { ApiDashboardService } from '../features/dashboard/api/api-dashboard.service';
import { defaultDashboardService } from '../features/dashboard/api/mock-dashboard.service';
import type { NotificationsService } from '../features/notifications/api/notifications.types';
import { DemoNotificationsService } from '../features/notifications/api/demo-notifications.service';
import { ApiNotificationsService } from '../features/notifications/api/api-notifications.service';
import type { EmployeesService } from '../features/employees/api/employees.types';
import { DemoEmployeesService } from '../features/employees/api/demo-employees.service';
import { ApiEmployeesService } from '../features/employees/api/api-employees.service';
import type { BranchesService } from '../features/branches/api/branches.types';
import { DemoBranchesService } from '../features/branches/api/demo-branches.service';
import { ApiBranchesService } from '../features/branches/api/api-branches.service';
import type { FinanceService } from '../features/finance/api/finance.service';
import { ApiFinanceService } from '../features/finance/api/api-finance.service';
import { DemoFinanceService } from '../features/finance/api/demo-finance.service';
import type { AiInsightsService } from '../features/ai-insights/api/ai-insights.types';
import { DemoAiInsightsService } from '../features/ai-insights/api/demo-ai-insights.service';
import { ApiAiInsightsService } from '../features/ai-insights/api/api-ai-insights.service';
import type { SubscriptionService } from '../features/subscription/api/subscription.types';
import { DemoSubscriptionService } from '../features/subscription/api/demo-subscription.service';
import { ApiSubscriptionService } from '../features/subscription/api/api-subscription.service';

/**
 * Centralized service factories — the ONLY place demo/API implementations
 * are selected. Hooks and pages call these; they never instantiate Demo*
 * services directly.
 *
 * Demo mode (default) returns the working IndexedDB implementations.
 * Demo-API mode returns API services connected to the public demo API.
 * API mode returns API services connected to the production API.
 *
 * Actor-bound services (inventory, sales) still receive the session
 * actor so permission checks behave identically.
 */

let apiCatalogService: ApiCatalogService | null = null;

export function getCatalogService(): CatalogService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') {
    // Services are stateless — return a stable instance so callers can use
    // the result in effect/memo dependency arrays without refiring on every
    // render. Mode switches perform a full page navigation, so no stale
    // cross-mode instance can leak.
    apiCatalogService ??= new ApiCatalogService();
    return apiCatalogService;
  }
  return defaultCatalogService;
}

/**
 * Business/branch context profiles — demo mode uses the static mock
 * registry; API/demo-api mode resolves real memberships via /v1/businesses/{id}/context.
 */
export function getBusinessContextService(): BusinessContextService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return apiBusinessContextService;
  return defaultBusinessContextService;
}

export function createInventoryService(actor: InventoryActor): InventoryService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiInventoryService();
  return new DemoInventoryService(getDemoDatabase(), actor);
}

export function createSalesService(actor: SalesActor): SalesService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiSalesService();
  return new DemoSalesService(getDemoDatabase(), actor, new OfflineQueue(getOfflineStore()));
}

/**
 * Purchasing shares the session actor with inventory — receiving
 * permissions are enforced by the injected InventoryService itself.
 */
export function createPurchasingService(actor: PurchasingActor): PurchasingService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiPurchasingService();
  const db = getDemoDatabase();
  return new DemoPurchasingService(db, actor, {
    catalog: defaultCatalogService,
    inventory: new DemoInventoryService(db, actor),
  });
}

/**
 * Reports aggregate the four operational services — the actor is bound once
 * so permission and branch-scope checks apply identically to every report.
 */
export function createReportsService(actor: ReportsActor): ReportsService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api')
    return new DemoReportsService(
      {
        catalog: getCatalogService(),
        inventory: new ApiInventoryService(),
        sales: new ApiSalesService(),
        purchasing: new ApiPurchasingService(),
      },
      actor,
    );
  const db = getDemoDatabase();
  const inv = new DemoInventoryService(db, actor);
  return new DemoReportsService(
    {
      catalog: defaultCatalogService,
      inventory: inv,
      sales: new DemoSalesService(db, actor, new OfflineQueue(getOfflineStore())),
      purchasing: new DemoPurchasingService(db, actor, {
        catalog: defaultCatalogService,
        inventory: inv,
      }),
    },
    actor,
  );
}

/**
 * Dashboard reads real operational data (sales/inventory/catalog) in demo
 * mode; module navigation descriptors still come from the static mock list.
 */
export function createDashboardService(actor: ReportsActor): DashboardService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api')
    return new ApiDashboardService(actor, {
      sales: new ApiSalesService(),
      inventory: new ApiInventoryService(),
    });
  const db = getDemoDatabase();
  const inv = new DemoInventoryService(db, actor);
  return new LiveDashboardService({
    sales: new DemoSalesService(db, actor, new OfflineQueue(getOfflineStore())),
    inventory: inv,
    catalog: defaultCatalogService,
    purchasing: createPurchasingService(actor),
    modules: defaultDashboardService,
  });
}

/**
 * Notifications aggregate inventory/sales/purchasing signals — the actor is
 * bound once so per-kind permission gating applies uniformly.
 */
export function createNotificationsService(actor: ReportsActor): NotificationsService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') {
    return new ApiNotificationsService({
      inventory: new ApiInventoryService(),
      sales: new ApiSalesService(),
      purchasing: new ApiPurchasingService(),
    });
  }
  const db = getDemoDatabase();
  const inv = new DemoInventoryService(db, actor);
  return new DemoNotificationsService(
    {
      inventory: inv,
      sales: new DemoSalesService(db, actor, new OfflineQueue(getOfflineStore())),
      purchasing: new DemoPurchasingService(db, actor, {
        catalog: defaultCatalogService,
        inventory: inv,
      }),
    },
    actor,
  );
}

/**
 * Employees directory — actor-bound so `employees.manage` is enforced in the
 * service, matching the route guard's permission key.
 */
export function createEmployeesService(actor: ReportsActor): EmployeesService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiEmployeesService();
  return new DemoEmployeesService(actor);
}

/**
 * Branches directory — actor-bound so `branch.manage` / branch read
 * permissions are enforced in the service, matching the route guard.
 */
export function createBranchesService(actor: ReportsActor): BranchesService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiBranchesService();
  return new DemoBranchesService(actor);
}

/**
 * Finance — expenses, salary tracking, supplier payments and financial
 * reports. Demo mode aggregates the same sales/purchasing/catalog services
 * reports use, so dashboard and Reports figures always agree.
 */
export function createFinanceService(actor: ReportsActor): FinanceService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiFinanceService();
  const db = getDemoDatabase();
  const inv = new DemoInventoryService(db, actor);
  const sales = new DemoSalesService(db, actor, new OfflineQueue(getOfflineStore()));
  const purchasing = new DemoPurchasingService(db, actor, {
    catalog: defaultCatalogService,
    inventory: inv,
  });
  const context = getBusinessContextService();
  return new DemoFinanceService(actor, {
    sales,
    purchasing,
    catalog: defaultCatalogService,
    employees: new DemoEmployeesService(actor),
    getBranchName: async (branchId) => {
      // Demo branch ids are namespaced per business profile; resolve via the
      // active business context (best-effort — falls back to the raw id).
      try {
        const profiles = await context.listProfiles();
        for (const p of profiles) {
          const hit = p.branches.find((b) => b.branchId === branchId);
          if (hit) return hit.branchName;
        }
      } catch {
        /* name resolution is cosmetic in demo */
      }
      return undefined;
    },
  });
}

/**
 * AI Insights — aggregates the same operational services as reports, gated
 * by `ai.insights` (owner only in the demo role model).
 */
export function createAiInsightsService(actor: ReportsActor): AiInsightsService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') {
    return new ApiAiInsightsService(
      {
        inventory: new ApiInventoryService(),
        sales: new ApiSalesService(),
      },
      actor,
    );
  }
  const db = getDemoDatabase();
  const inv = new DemoInventoryService(db, actor);
  return new DemoAiInsightsService(
    {
      inventory: inv,
      sales: new DemoSalesService(db, actor, new OfflineQueue(getOfflineStore())),
    },
    actor,
  );
}

/**
 * Subscription & billing — owner-only (`subscription.manage`), ETB-only,
 * explicit-renewal payment attempts until a Chapa adapter exists.
 */
export function createSubscriptionService(actor: ReportsActor): SubscriptionService {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return new ApiSubscriptionService(actor);
  return new DemoSubscriptionService(actor);
}

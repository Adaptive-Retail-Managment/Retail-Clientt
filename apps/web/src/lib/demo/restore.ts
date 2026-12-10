import { isDemoEnvironment } from './mode';
import { getOfflineStore } from '../offline';
import {
  getCatalogService,
  createInventoryService,
  createSalesService,
  createPurchasingService,
} from '../service-factories';
import type { InventoryActor } from '../../features/inventory/api/demo-inventory.service';

export class DemoRestoreError extends Error {
  constructor(
    message: string,
    readonly code: 'DEMO_ONLY' | 'FORBIDDEN',
  ) {
    super(message);
    this.name = 'DemoRestoreError';
  }
}

/**
 * Permissions required for a FULL coordinated restore. The strictest domain
 * gates are inventory (`inventory.manage|physical` for stock ops) and
 * purchasing (`purchasing.manage`); sales accepts several read/till perms.
 * Requiring all three up front means a partial reset can never happen —
 * today only the owner role satisfies this, which matches "restore demo
 * data" being an owner-level maintenance action.
 */
const REQUIRED_PERMS = ['inventory.manage', 'purchasing.manage'] as const;
const SALES_PERMS = ['pos.access', 'sales.view', 'inventory.manage', 'inventory.physical'] as const;

/**
 * The ONE coordinated demo-data restore. Resets every demo domain to its
 * seed fixtures in dependency order, then clears the offline POS queue:
 *
 *   catalog → inventory → sales → purchasing → offline queue
 *
 * Order rationale: purchasing owns the purchase-order-linked receiving
 * records, so it must reseed AFTER inventory (whose reseed replaces the
 * whole receivingRecords store). Sales owns register sessions, returns and
 * reconciliation exceptions. The offline queue is cleared last so no
 * pending transaction can resurrect against reseeded data.
 *
 * Fails closed: demo-mode only, and the actor must hold every required
 * permission BEFORE any store is touched.
 */
export async function restoreAllDemoData(actor: InventoryActor | null): Promise<void> {
  if (!isDemoEnvironment()) {
    throw new DemoRestoreError('Demo restore is only available in demo mode', 'DEMO_ONLY');
  }
  const perms = actor?.permissions ?? [];
  const missing = REQUIRED_PERMS.filter((p) => !perms.includes(p));
  const salesOk = SALES_PERMS.some((p) => perms.includes(p));
  if (!actor || missing.length > 0 || !salesOk) {
    throw new DemoRestoreError('Your role cannot restore demo data', 'FORBIDDEN');
  }

  await getCatalogService().resetDemoData();
  await createInventoryService(actor).resetDemoData();
  await createSalesService(actor).resetDemoData();
  await createPurchasingService(actor).resetDemoData();
  await getOfflineStore().clear();
}

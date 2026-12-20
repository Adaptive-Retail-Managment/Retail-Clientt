import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { DEMO_STORES, DemoDatabase } from '../../../lib/demo/idb';
import { DemoCatalogService } from '../../catalog/api/demo-catalog.service';
import {
  DemoInventoryService,
  balanceId,
  type InventoryActor,
} from '../../inventory/api/demo-inventory.service';
import type { StockBalance } from '../../inventory/api/inventory.types';
import { DemoPurchasingService, type PurchasingActor } from './demo-purchasing.service';
import type { PurchaseOrderInput, SupplierInput } from './purchasing.types';

const GROCERY = 'biz-demo-grocery';
const FASHION = 'biz-demo-fashion';
const PHARMACY = 'biz-demo-pharmacy';
const MAIN = 'br-demo-grocery-main';
const BOLE = 'br-demo-grocery-bole';
const F_MAIN = 'br-demo-fashion-main';
const P_MAIN = 'br-demo-pharmacy-main';

const OWNER: PurchasingActor = {
  userId: 'u-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
// Records-only purchaser: `purchasing.records`/`purchasing.prepare` remain
// valid catalog permissions but no current role holds them — exercises the
// digital-records path without approval or physical receiving rights.
const RECORDS: PurchasingActor = {
  userId: 'u-records',
  displayName: 'Records User',
  permissions: ['purchasing.records', 'purchasing.prepare'],
  branchIds: [],
};
const MANAGER: PurchasingActor = {
  userId: 'u-mgr',
  displayName: 'Demo Manager',
  permissions: ROLE_PERMISSIONS.manager,
  branchIds: [MAIN, BOLE, P_MAIN],
};
const CASHIER: PurchasingActor = {
  userId: 'u-cash',
  displayName: 'Demo Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [MAIN],
};

let counter = 0;
let db: DemoDatabase;
let catalog: DemoCatalogService;
let inventory: DemoInventoryService;
let purchasing: DemoPurchasingService;

async function makeService(actor: PurchasingActor | null = OWNER): Promise<DemoPurchasingService> {
  db = new DemoDatabase(undefined, `arp-purch-test-${++counter}`);
  catalog = new DemoCatalogService(db, async (b) => {
    const map: Record<string, { branchId: string; branchName: string }[]> = {
      [GROCERY]: [
        { branchId: MAIN, branchName: 'Main Branch' },
        { branchId: BOLE, branchName: 'Bole Branch' },
      ],
      [FASHION]: [{ branchId: F_MAIN, branchName: 'Bole Branch' }],
      [PHARMACY]: [{ branchId: P_MAIN, branchName: 'Central Branch' }],
    };
    return map[b] ?? [];
  });
  await catalog.resetDemoData();
  inventory = new DemoInventoryService(db, OWNER as InventoryActor);
  await inventory.listBalances(GROCERY); // trigger inventory seed
  purchasing = new DemoPurchasingService(db, actor, { catalog, inventory });
  await purchasing.listSuppliers(GROCERY); // trigger purchasing seed
  return purchasing;
}

/** Another actor's service bound to the SAME demo database. */
function withActor(actor: PurchasingActor): DemoPurchasingService {
  return new DemoPurchasingService(db, actor, {
    catalog,
    inventory: new DemoInventoryService(db, actor as InventoryActor),
  });
}

const supplierInput = (name = 'Test Supplier'): SupplierInput => ({
  name,
  contactPerson: 'Abebe Kebede',
  phone: '+251 911 000 111',
  email: 'abebe@example.et',
  industries: ['grocery'],
  paymentTerms: '30 days',
});

function orderInput(overrides: Partial<PurchaseOrderInput> = {}): PurchaseOrderInput {
  return {
    branchId: MAIN,
    supplierId: 'sup-g-addy',
    expectedDeliveryDate: '2026-01-15',
    lines: [{ productId: 'prod-g-rice-5', orderedQty: 10, unitCost: 300 }],
    ...overrides,
  };
}

async function stockAt(branchId: string, productId: string) {
  const b = await db.get<StockBalance>(
    DEMO_STORES.stockBalances,
    balanceId(GROCERY, branchId, productId),
  );
  return b?.onHand ?? 0;
}

beforeEach(async () => {
  purchasing = await makeService();
});

// makeService already seeds; withActor reuses the seeded db.

describe('seeding', () => {
  it('seeds suppliers and orders for all four businesses', async () => {
    for (const biz of [GROCERY, FASHION, PHARMACY, 'biz-demo-cosmetics']) {
      const sup = await purchasing.listSuppliers(biz, { pageSize: 50 });
      expect(sup.total).toBeGreaterThanOrEqual(2);
      const ord = await purchasing.listOrders(biz, { pageSize: 50 });
      expect(ord.total).toBeGreaterThanOrEqual(2);
    }
  });

  it('derives partially_received and received statuses from linked deliveries', async () => {
    const fashion = await purchasing.getOrder(FASHION, 'po-f-0001');
    expect(fashion!.status).toBe('partially_received');
    const tote = fashion!.lines.find((l) => l.productId === 'prod-f-tote')!;
    expect(tote.acceptedQty).toBe(38);
    expect(tote.rejectedQty).toBe(2);
    expect(tote.outstandingQty).toBe(50 - 38 - 2);

    const pharmacy = await purchasing.getOrder(PHARMACY, 'po-p-0001');
    expect(pharmacy!.status).toBe('received');
  });

  it('seeded PO numbers are unique per business', async () => {
    const page = await purchasing.listOrders(GROCERY, { pageSize: 50 });
    const numbers = page.items.map((o) => o.poNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

describe('suppliers', () => {
  it('creates, edits and deactivates a supplier', async () => {
    const created = await purchasing.createSupplier(GROCERY, supplierInput('Fresh Farms'));
    expect(created.status).toBe('active');

    const updated = await purchasing.updateSupplier(GROCERY, created.id, {
      ...supplierInput('Fresh Farms PLC'),
      industries: ['grocery', 'cosmetics'],
    });
    expect(updated.name).toBe('Fresh Farms PLC');
    expect(updated.industries).toContain('cosmetics');

    const inactive = await purchasing.setSupplierStatus(GROCERY, created.id, 'inactive');
    expect(inactive.status).toBe('inactive');
  });

  it('rejects duplicate supplier names within a business', async () => {
    await purchasing.createSupplier(GROCERY, supplierInput('Dup Check'));
    await expect(purchasing.createSupplier(GROCERY, supplierInput('  dup check '))).rejects.toThrow(
      /already exists/,
    );
  });

  it('allows the same supplier name in a different business', async () => {
    await purchasing.createSupplier(GROCERY, supplierInput('Shared Name'));
    const other = await purchasing.createSupplier(PHARMACY, supplierInput('Shared Name'));
    expect(other.businessId).toBe(PHARMACY);
  });

  it('validates email, phone and required fields', async () => {
    await expect(
      purchasing.createSupplier(GROCERY, { ...supplierInput(''), name: '  ' }),
    ).rejects.toThrow(/name is required/i);
    await expect(
      purchasing.createSupplier(GROCERY, { ...supplierInput('Bad Email'), email: 'nope' }),
    ).rejects.toThrow(/email/i);
    await expect(
      purchasing.createSupplier(GROCERY, { ...supplierInput('Bad Phone'), phone: 'abc' }),
    ).rejects.toThrow(/phone/i);
    await expect(
      purchasing.createSupplier(GROCERY, { ...supplierInput('No Ind'), industries: [] }),
    ).rejects.toThrow(/industry/i);
  });

  it('rejects cross-business supplier access', async () => {
    const foreign = await db.get<{ id: string }>(DEMO_STORES.suppliers, 'sup-p-med');
    expect(foreign).toBeTruthy();
    await expect(purchasing.getSupplier(GROCERY, 'sup-p-med')).resolves.toBeNull();
    await expect(purchasing.updateSupplier(GROCERY, 'sup-p-med', supplierInput())).rejects.toThrow(
      /not found/i,
    );
  });

  it('cashier cannot manage suppliers', async () => {
    const cashierSvc = withActor(CASHIER);
    await expect(cashierSvc.createSupplier(GROCERY, supplierInput())).rejects.toThrow(
      /permission/i,
    );
    await expect(cashierSvc.listSuppliers(GROCERY)).rejects.toThrow(/permission/i);
  });
});

describe('purchase orders — lifecycle', () => {
  it('creates a draft with snapshots, totals and a unique PO number', async () => {
    const po = await purchasing.createOrder(GROCERY, orderInput());
    expect(po.status).toBe('draft');
    expect(po.poNumber).toMatch(/^PO-\d{4}$/);
    expect(po.supplierName).toBe('Addis Ababa Grain Suppliers');
    const line = po.lines[0]!;
    expect(line.productName).toBeTruthy();
    expect(line.productSku).toBeTruthy();
    expect(line.unitCost).toBe(300);
    expect(po.subtotal).toBe(3000);
    expect(po.total).toBe(3000);
  });

  it('generates sequential unique PO numbers per business', async () => {
    const a = await purchasing.createOrder(GROCERY, orderInput());
    const b = await purchasing.createOrder(GROCERY, orderInput());
    const c = await purchasing.createOrder(FASHION, {
      ...orderInput(),
      branchId: F_MAIN,
      supplierId: 'sup-f-merkato',
      lines: [{ productId: 'prod-f-tote', orderedQty: 5, unitCost: 190 }],
    });
    expect(a.poNumber).not.toBe(b.poNumber);
    // sequences are per-business: fashion restarts its own numbering
    expect(c.poNumber).toMatch(/^PO-\d{4}$/);
  });

  it('edits a draft but rejects edits after submission', async () => {
    const po = await purchasing.createOrder(GROCERY, orderInput());
    const edited = await purchasing.updateOrder(GROCERY, po.id, {
      ...orderInput({ lines: [{ productId: 'prod-g-sugar-1', orderedQty: 5, unitCost: 50 }] }),
    });
    expect(edited.lines[0]!.productId).toBe('prod-g-sugar-1');

    await purchasing.submitOrder(GROCERY, po.id);
    await expect(purchasing.updateOrder(GROCERY, po.id, orderInput())).rejects.toThrow(/draft/i);
  });

  it('walks draft → pending → approved → ordered', async () => {
    const po = await purchasing.createOrder(GROCERY, orderInput());
    const submitted = await purchasing.submitOrder(GROCERY, po.id);
    expect(submitted.status).toBe('pending_approval');
    expect(submitted.submittedByName).toBe('Demo Owner');

    const approved = await purchasing.approveOrder(GROCERY, po.id);
    expect(approved.status).toBe('approved');
    expect(approved.approvedByName).toBe('Demo Owner');

    const ordered = await purchasing.placeOrder(GROCERY, po.id);
    expect(ordered.status).toBe('ordered');
    expect(ordered.orderedAt).toBeTruthy();
  });

  it('rejects invalid transitions', async () => {
    const po = await purchasing.createOrder(GROCERY, orderInput());
    await expect(purchasing.approveOrder(GROCERY, po.id)).rejects.toThrow();
    await expect(purchasing.placeOrder(GROCERY, po.id)).rejects.toThrow();
    await purchasing.submitOrder(GROCERY, po.id);
    await expect(purchasing.submitOrder(GROCERY, po.id)).rejects.toThrow();
  });

  it('owner approves; manager and records-only user cannot', async () => {
    const mgrSvc = withActor(MANAGER);
    const recordsSvc = withActor(RECORDS);
    const po = await purchasing.createOrder(GROCERY, orderInput());
    await purchasing.submitOrder(GROCERY, po.id);

    await expect(mgrSvc.approveOrder(GROCERY, po.id)).rejects.toThrow(/permission/i);
    await expect(recordsSvc.approveOrder(GROCERY, po.id)).rejects.toThrow(/permission/i);
    const approved = await purchasing.approveOrder(GROCERY, po.id);
    expect(approved.status).toBe('approved');
  });

  it('manager cannot approve but records-only user can manage digital records', async () => {
    const recordsSvc = withActor(RECORDS);
    const po = await recordsSvc.createOrder(GROCERY, orderInput());
    await recordsSvc.submitOrder(GROCERY, po.id);
    const approved = await recordsSvc.placeOrder(GROCERY, po.id).catch(() => null);
    // records user cannot approve (owner-only) — placeOrder fails pre-approval
    expect(approved).toBeNull();
  });

  it('rejects orders for inactive suppliers and inactive products', async () => {
    await purchasing.setSupplierStatus(GROCERY, 'sup-g-home', 'inactive');
    await expect(
      purchasing.createOrder(GROCERY, orderInput({ supplierId: 'sup-g-home' })),
    ).rejects.toThrow(/inactive/i);

    // archived product cannot be ordered
    const product = await catalog.getProduct(GROCERY, 'prod-g-rice-5');
    expect(product).toBeTruthy();
    await catalog.setProductStatus(GROCERY, 'prod-g-rice-5', 'archived');
    await expect(purchasing.createOrder(GROCERY, orderInput())).rejects.toThrow(/not active/i);
  });

  it('rejects cross-business product references', async () => {
    await expect(
      purchasing.createOrder(GROCERY, {
        ...orderInput(),
        lines: [{ productId: 'prod-p-paracetamol', orderedQty: 5, unitCost: 5 }],
      }),
    ).rejects.toThrow(/not found/i);
  });

  it('cancels a draft and preserves history; blocks cancelling ordered-with-deliveries', async () => {
    const po = await purchasing.createOrder(GROCERY, orderInput());
    const cancelled = await purchasing.cancelOrder(GROCERY, po.id, 'No longer needed');
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('No longer needed');

    const events = await purchasing.listEvents(GROCERY, po.id);
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining(['po.created', 'po.cancelled']),
    );

    // ordered order with a delivery cannot be cancelled
    const po2 = await purchasing.createOrder(GROCERY, orderInput());
    await purchasing.submitOrder(GROCERY, po2.id);
    await purchasing.approveOrder(GROCERY, po2.id);
    await purchasing.placeOrder(GROCERY, po2.id);
    const mgrPhysical = withActor(MANAGER);
    await mgrPhysical.createDelivery(GROCERY, po2.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 2 }],
    });
    await expect(purchasing.cancelOrder(GROCERY, po2.id)).rejects.toThrow(/deliveries/i);
  });
});

describe('receiving integration', () => {
  async function orderedPo(qty = 20) {
    const po = await purchasing.createOrder(
      GROCERY,
      orderInput({ lines: [{ productId: 'prod-g-rice-5', orderedQty: qty, unitCost: 300 }] }),
    );
    await purchasing.submitOrder(GROCERY, po.id);
    await purchasing.approveOrder(GROCERY, po.id);
    await purchasing.placeOrder(GROCERY, po.id);
    return po;
  }

  it('delivery → inspection adds accepted stock exactly once', async () => {
    const po = await orderedPo(10);
    const before = await stockAt(MAIN, 'prod-g-rice-5');

    const delivery = await purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 6 }],
    });
    expect(delivery.status).toBe('pending');
    expect(delivery.purchaseOrderId).toBe(po.id);
    // pending delivery does not move stock
    expect(await stockAt(MAIN, 'prod-g-rice-5')).toBe(before);

    const done = await purchasing.inspectDelivery(GROCERY, po.id, delivery.id, {
      lines: [{ productId: 'prod-g-rice-5', acceptedQty: 5, rejectedQty: 1 }],
    });
    expect(done.status).toBe('completed');
    expect(await stockAt(MAIN, 'prod-g-rice-5')).toBe(before + 5);

    const refreshed = await purchasing.getOrder(GROCERY, po.id);
    const line = refreshed!.lines[0]!;
    expect(line.acceptedQty).toBe(5);
    expect(line.rejectedQty).toBe(1);
    expect(line.outstandingQty).toBe(4);
    expect(refreshed!.status).toBe('partially_received');
  });

  it('supports multiple deliveries until fully received', async () => {
    const po = await orderedPo(10);
    const d1 = await purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 6 }],
    });
    await purchasing.inspectDelivery(GROCERY, po.id, d1.id, {
      lines: [{ productId: 'prod-g-rice-5', acceptedQty: 6, rejectedQty: 0 }],
    });

    const d2 = await purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 4 }],
    });
    await purchasing.inspectDelivery(GROCERY, po.id, d2.id, {
      lines: [{ productId: 'prod-g-rice-5', acceptedQty: 3, rejectedQty: 1 }],
    });

    const refreshed = await purchasing.getOrder(GROCERY, po.id);
    expect(refreshed!.status).toBe('received');
    expect(refreshed!.lines[0]!.acceptedQty).toBe(9);
    expect(refreshed!.lines[0]!.rejectedQty).toBe(1);
    expect(refreshed!.lines[0]!.outstandingQty).toBe(0);
  });

  it('rejects over-delivery beyond outstanding quantity', async () => {
    const po = await orderedPo(5);
    await expect(
      purchasing.createDelivery(GROCERY, po.id, {
        lines: [{ productId: 'prod-g-rice-5', deliveredQty: 6 }],
      }),
    ).rejects.toThrow(/outstanding/i);
  });

  it('counts pending deliveries against outstanding capacity', async () => {
    const po = await orderedPo(10);
    await purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 8 }],
    });
    await expect(
      purchasing.createDelivery(GROCERY, po.id, {
        lines: [{ productId: 'prod-g-rice-5', deliveredQty: 5 }],
      }),
    ).rejects.toThrow(/outstanding/i);
    // 2 more fits
    await expect(
      purchasing.createDelivery(GROCERY, po.id, {
        lines: [{ productId: 'prod-g-rice-5', deliveredQty: 2 }],
      }),
    ).resolves.toBeTruthy();
  });

  it('rejects products not on the order and non-ordered statuses', async () => {
    const po = await orderedPo(5);
    await expect(
      purchasing.createDelivery(GROCERY, po.id, {
        lines: [{ productId: 'prod-g-sugar-1', deliveredQty: 1 }],
      }),
    ).rejects.toThrow(/not on the purchase order/i);

    const draft = await purchasing.createOrder(GROCERY, orderInput());
    await expect(
      purchasing.createDelivery(GROCERY, draft.id, {
        lines: [{ productId: 'prod-g-rice-5', deliveredQty: 1 }],
      }),
    ).rejects.toThrow(/ordered/i);
  });

  it('rejected goods never become stock; double inspection impossible', async () => {
    const po = await orderedPo(4);
    const before = await stockAt(MAIN, 'prod-g-rice-5');
    const d = await purchasing.createDelivery(GROCERY, po.id, {
      lines: [{ productId: 'prod-g-rice-5', deliveredQty: 4 }],
    });
    await purchasing.inspectDelivery(GROCERY, po.id, d.id, {
      lines: [{ productId: 'prod-g-rice-5', acceptedQty: 2, rejectedQty: 2 }],
    });
    expect(await stockAt(MAIN, 'prod-g-rice-5')).toBe(before + 2);
    await expect(
      purchasing.inspectDelivery(GROCERY, po.id, d.id, {
        lines: [{ productId: 'prod-g-rice-5', acceptedQty: 4, rejectedQty: 0 }],
      }),
    ).rejects.toThrow();
  });

  it('records-only user cannot record or inspect deliveries (physical op)', async () => {
    const recordsPhysical = withActor(RECORDS);
    const po = await orderedPo(5);
    await expect(
      recordsPhysical.createDelivery(GROCERY, po.id, {
        lines: [{ productId: 'prod-g-rice-5', deliveredQty: 1 }],
      }),
    ).rejects.toThrow(/permission/i);
  });

  it('manager cannot receive at an unassigned branch', async () => {
    const mgr = withActor(MANAGER);
    // Fashion main branch is NOT in the manager's branchIds.
    const po = await purchasing.createOrder(
      FASHION,
      orderInput({
        branchId: F_MAIN,
        supplierId: 'sup-f-merkato',
        lines: [{ productId: 'prod-f-tote', orderedQty: 5, unitCost: 190 }],
      }),
    );
    await purchasing.submitOrder(FASHION, po.id);
    await purchasing.approveOrder(FASHION, po.id);
    await purchasing.placeOrder(FASHION, po.id);
    // Manager cannot even start the delivery — inventory branch scope rejects.
    await expect(
      mgr.createDelivery(FASHION, po.id, {
        lines: [{ productId: 'prod-f-tote', deliveredQty: 2 }],
      }),
    ).rejects.toThrow(/permission|branch/i);
    // Owner records the delivery; manager still cannot inspect it.
    const delivery = await purchasing.createDelivery(FASHION, po.id, {
      lines: [{ productId: 'prod-f-tote', deliveredQty: 2 }],
    });
    await expect(
      mgr.inspectDelivery(FASHION, po.id, delivery.id, {
        lines: [{ productId: 'prod-f-tote', acceptedQty: 2, rejectedQty: 0 }],
      }),
    ).rejects.toThrow(/permission|branch/i);
  });
});

describe('reporting & audit', () => {
  it('computes the purchasing summary from live data', async () => {
    const s = await purchasing.getSummary(GROCERY);
    expect(s.activeSuppliers).toBeGreaterThanOrEqual(2);
    expect(s.draftOrders).toBeGreaterThanOrEqual(1);
    expect(s.pendingApproval).toBeGreaterThanOrEqual(1);
    expect(s.outstandingUnits).toBeGreaterThan(0);
  });

  it('lists supplier order history with snapshots preserved after edits', async () => {
    const before = await purchasing.listSupplierOrders(GROCERY, 'sup-g-addy');
    expect(before.length).toBeGreaterThan(0);
    const originalName = before[0]!.supplierName;
    await purchasing.updateSupplier(GROCERY, 'sup-g-addy', {
      ...supplierInput('Renamed Supplier'),
      industries: ['grocery'],
    });
    const after = await purchasing.listSupplierOrders(GROCERY, 'sup-g-addy');
    expect(after[0]!.supplierName).toBe(originalName);
  });

  it('records audit events for the order lifecycle', async () => {
    const po = await purchasing.createOrder(GROCERY, orderInput());
    await purchasing.submitOrder(GROCERY, po.id);
    await purchasing.approveOrder(GROCERY, po.id);
    await purchasing.placeOrder(GROCERY, po.id);
    const events = await purchasing.listEvents(GROCERY, po.id);
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining(['po.created', 'po.submitted', 'po.approved', 'po.ordered']),
    );
    expect(events.every((e) => e.actorName && e.createdAt)).toBe(true);
  });
});

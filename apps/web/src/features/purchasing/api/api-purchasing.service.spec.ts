import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiPurchasingService } from './api-purchasing.service';
import { ApiHttpError } from '../../../lib/api-client';
import { getServiceMode, resetServiceModeForTests } from '../../../lib/service-mode';
import { createPurchasingService } from '../../../lib/service-factories';
import type { PurchasingActor } from './demo-purchasing.service';

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...mod, apiRequestOrThrow: vi.fn() };
});

import { apiRequestOrThrow } from '../../../lib/api-client';

const mockApi = vi.mocked(apiRequestOrThrow);
const BID = 'biz-1';
const BR = 'branch-1';
const VID = 'var-1';
const SID = 'sup-1';

const apiPo = {
  id: 'po-1',
  businessId: BID,
  branchId: BR,
  supplierId: SID,
  supplierName: 'Acme',
  number: 'PO-00001',
  status: 'draft',
  lines: [
    {
      id: 'pol-1',
      variantId: VID,
      productId: 'prod-1',
      productName: 'Flour',
      productSku: 'FLR',
      orderedQty: 20,
      unitCost: 30,
      outstandingQty: 20,
    },
  ],
  subtotal: 600,
  total: 600,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function ok<T>(data: T) {
  mockApi.mockResolvedValueOnce({ data } as never);
}

describe('ApiPurchasingService', () => {
  const svc = new ApiPurchasingService();
  beforeEach(() => mockApi.mockReset());

  it('listOrders maps API rows and status filter', async () => {
    ok({ items: [apiPo], total: 1, page: 1, pageSize: 20 });
    const page = await svc.listOrders(BID, { status: 'draft', branchId: BR });
    expect(page.items[0]!.poNumber).toBe('PO-00001');
    expect(page.items[0]!.lines[0]!.outstandingQty).toBe(20);
    expect(mockApi.mock.calls[0]![0]).toContain('status=DRAFT');
    expect(mockApi.mock.calls[0]![0]).toContain(`branchId=${BR}`);
  });

  it('createOrder posts server-priced lines with idempotency key', async () => {
    ok(apiPo);
    await svc.createOrder(BID, {
      branchId: BR,
      supplierId: SID,
      lines: [{ productId: 'prod-1', variantId: VID, orderedQty: 20, unitCost: 30 }],
    });
    const body = (mockApi.mock.calls[0]![1] as { body: Record<string, unknown> }).body;
    expect(body.lines).toEqual([
      { variantId: VID, orderedQuantity: 20, unitCost: 30, notes: undefined },
    ]);
    expect(body.idempotencyKey).toBeTruthy();
  });

  it('lifecycle actions hit the right endpoints', async () => {
    for (const action of ['submit', 'approve', 'place', 'cancel'] as const) {
      ok({ ...apiPo, status: action === 'submit' ? 'pending_approval' : 'approved' });
      const fn =
        action === 'submit'
          ? svc.submitOrder
          : action === 'approve'
            ? svc.approveOrder
            : action === 'place'
              ? svc.placeOrder
              : svc.cancelOrder;
      await fn.call(svc, BID, 'po-1');
      expect(mockApi.mock.calls.at(-1)![0]).toContain(`/purchase-orders/po-1/${action}`);
    }
  });

  it('createDelivery maps variant lines to PO line ids and posts receive', async () => {
    ok(apiPo); // getOrder
    ok({
      receipt: {
        id: 'gr-1',
        number: 'GR-00001',
        status: 'POSTED',
        receivedAt: '2026-01-02T00:00:00Z',
      },
      order: { ...apiPo, status: 'partially_received' },
    });
    const rec = await svc.createDelivery(BID, 'po-1', {
      lines: [{ productId: 'prod-1', variantId: VID, deliveredQty: 20 }],
    });
    expect(rec.id).toBe('gr-1');
    expect(rec.status).toBe('completed');
    const body = (
      mockApi.mock.calls[1]![1] as {
        body: { lines: { purchaseOrderLineId: string; receivedQuantity: number }[] };
      }
    ).body;
    expect(body.lines[0]).toMatchObject({ purchaseOrderLineId: 'pol-1', receivedQuantity: 20 });
  });

  it('403 propagates — no demo fallback', async () => {
    mockApi.mockRejectedValueOnce(new ApiHttpError(403, 'forbidden', 'denied'));
    await expect(svc.listOrders(BID)).rejects.toMatchObject({ status: 403 });
  });

  it('resetDemoData throws in API mode', async () => {
    await expect(svc.resetDemoData()).rejects.toThrow(/Demo Mode/);
  });
});

describe('purchasing factory mode separation', () => {
  const actor = { businessId: BID, branchId: BR } as unknown as PurchasingActor;
  beforeEach(() => {
    resetServiceModeForTests();
    window.localStorage.clear();
    vi.unstubAllEnvs();
  });
  it('api mode → ApiPurchasingService', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    expect(getServiceMode()).toBe('api');
    expect(createPurchasingService(actor)).toBeInstanceOf(ApiPurchasingService);
    vi.unstubAllEnvs();
  });
  it('demo mode → DemoPurchasingService', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    expect(createPurchasingService(actor).constructor.name).toBe('DemoPurchasingService');
    vi.unstubAllEnvs();
  });
});

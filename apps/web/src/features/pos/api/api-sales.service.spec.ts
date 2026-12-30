import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiSalesService } from './api-sales.service';
import { ApiHttpError, ApiRequestError } from '../../../lib/api-client';
import { getOfflineStore } from '../../../lib/offline';
import { getServiceMode, resetServiceModeForTests } from '../../../lib/service-mode';
import { createSalesService } from '../../../lib/service-factories';
import type { SalesActor } from './demo-sales.service';

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...mod, apiRequestOrThrow: vi.fn() };
});

import { apiRequestOrThrow } from '../../../lib/api-client';

const mockApi = vi.mocked(apiRequestOrThrow);
const BID = 'biz-1';
const BR = 'branch-1';
const VID = 'var-1';
const PID = 'prod-1';

const apiSale = {
  id: 'sale-1',
  businessId: BID,
  branchId: BR,
  receiptNumber: 'RCP-00001',
  status: 'COMPLETED',
  cashierName: 'Amina',
  items: [
    {
      lineId: 'line-1',
      variantId: VID,
      productId: PID,
      productName: 'Rice 5kg',
      productSku: 'RICE5',
      qty: 2,
      unitPrice: 50,
      lineTotal: 100,
    },
  ],
  subtotal: 100,
  discount: 0,
  total: 100,
  payments: [{ method: 'CASH', amount: 100, status: 'CAPTURED' }],
  createdAt: '2026-01-01T10:00:00Z',
};

function ok<T>(data: T) {
  mockApi.mockResolvedValueOnce({ data } as never);
}

describe('ApiSalesService', () => {
  const svc = new ApiSalesService();

  beforeEach(async () => {
    mockApi.mockReset();
    await getOfflineStore().clear();
  });

  it('listSellable maps API rows', async () => {
    ok([
      {
        productId: PID,
        variantId: VID,
        name: 'Rice 5kg',
        sku: 'RICE5',
        price: 50,
        available: 12,
        lowStock: true,
        outOfStock: false,
      },
    ]);
    const items = await svc.listSellable(BID, BR);
    expect(items[0]).toMatchObject({
      productId: PID,
      variantId: VID,
      price: 50,
      available: 12,
      lowStock: true,
    });
    expect(mockApi.mock.calls[0]![0]).toContain('/pos/sellable');
    expect(mockApi.mock.calls[0]![0]).toContain(`branchId=${BR}`);
  });

  it('checkout posts lines, payment, discount and idempotency key', async () => {
    ok(apiSale);
    const res = await svc.checkout(BID, {
      branchId: BR,
      lines: [{ productId: PID, variantId: VID, qty: 2 }],
      payment: { method: 'cash', amountTendered: 120, discount: 10 },
    });
    expect(res.queuedOffline).toBe(false);
    expect(res.sale.receiptNo).toBe('RCP-00001');
    expect(res.sale.total).toBe(100);
    const call = mockApi.mock.calls[0]!;
    expect(call[0]).toContain(`/branches/${BR}/sales`);
    const body = (call[1] as { body: Record<string, unknown> }).body;
    expect(body.lines).toEqual([{ variantId: VID, quantity: 2 }]);
    expect(body.payment).toMatchObject({ method: 'CASH', amountTendered: 120 });
    expect(body.discount).toBe(10);
    expect(body.idempotencyKey).toBeTruthy();
    expect(body.clientTransactionId).toBe(body.idempotencyKey);
  });

  it('checkout with explicit clientTransactionId reuses it (retry stability)', async () => {
    ok(apiSale);
    await svc.checkout(BID, {
      branchId: BR,
      lines: [{ productId: PID, variantId: VID, qty: 1 }],
      payment: { method: 'cash' },
      clientTransactionId: 'fixed-tx-1',
    });
    const body = (mockApi.mock.calls[0]![1] as { body: Record<string, unknown> }).body;
    expect(body.clientTransactionId).toBe('fixed-tx-1');
    expect(body.idempotencyKey).toBe('fixed-tx-1');
  });

  it('network failure queues offline — never presented as confirmed', async () => {
    mockApi.mockRejectedValueOnce(new ApiRequestError('network', 'offline'));
    const res = await svc.checkout(BID, {
      branchId: BR,
      lines: [{ productId: PID, variantId: VID, qty: 1 }],
      payment: { method: 'cash' },
    });
    expect(res.queuedOffline).toBe(true);
    expect(res.sale.syncStatus).toBe('pending_sync');
    expect(res.sale.receiptNo).toBe('PENDING');
    expect(res.sale.id).toBe(res.sale.clientTransactionId);

    const pending = await svc.listPendingTransactions();
    expect(pending).toHaveLength(1);
    expect((pending[0] as { clientTransactionId: string }).clientTransactionId).toBe(
      res.sale.clientTransactionId,
    );
  });

  it('server rejection (403) is NOT queued — error propagates', async () => {
    mockApi.mockRejectedValueOnce(new ApiHttpError(403, 'forbidden', 'denied'));
    await expect(
      svc.checkout(BID, {
        branchId: BR,
        lines: [{ productId: PID, variantId: VID, qty: 1 }],
        payment: { method: 'cash' },
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(await svc.listPendingTransactions()).toHaveLength(0);
  });

  it('syncPending replays queued sale and dedupes via idempotency key', async () => {
    mockApi.mockRejectedValueOnce(new ApiRequestError('timeout', 'slow'));
    const first = await svc.checkout(BID, {
      branchId: BR,
      lines: [{ productId: PID, variantId: VID, qty: 3 }],
      payment: { method: 'cash' },
      clientTransactionId: 'sync-tx-1',
    });
    expect(first.queuedOffline).toBe(true);

    // Connectivity returns — sync replays with the SAME clientTransactionId.
    ok(apiSale);
    const result = await svc.syncPending();
    expect(result.synced).toBe(1);
    expect(result.remaining).toBe(0);
    const replayBody = (mockApi.mock.calls[1]![1] as { body: Record<string, unknown> }).body;
    expect(replayBody.clientTransactionId).toBe('sync-tx-1');
    expect(replayBody.idempotencyKey).toBe('sync-tx-1');
  });

  it('listSales sends cashierMembershipId and method filters to the API', async () => {
    ok({ items: [], total: 0, page: 1, pageSize: 20 });
    await svc.listSales(BID, { cashierId: 'mem-9', method: 'card', branchId: BR });
    const url = mockApi.mock.calls[0]![0] as string;
    expect(url).toContain('cashierMembershipId=mem-9');
    expect(url).toContain('method=CARD');
  });

  it('syncStatus pending_sync/rejected are answered from the offline queue', async () => {
    mockApi.mockRejectedValueOnce(new ApiRequestError('network', 'offline'));
    await svc.checkout(BID, {
      branchId: BR,
      lines: [{ productId: PID, variantId: VID, qty: 2 }],
      payment: { method: 'cash' },
      clientTransactionId: 'queued-sale-1',
    });
    mockApi.mockClear();

    const pending = await svc.listSales(BID, { syncStatus: 'pending_sync' });
    expect(mockApi).not.toHaveBeenCalled();
    expect(pending.total).toBe(1);
    expect(pending.items[0]).toMatchObject({
      id: 'queued-sale-1',
      syncStatus: 'pending_sync',
      itemCount: 2,
      branchId: BR,
      payment: { method: 'cash' },
    });

    const rejected = await svc.listSales(BID, { syncStatus: 'rejected' });
    expect(rejected.total).toBe(0);

    // Full queue records (branchId/attempts/lastError) for the sync panel.
    const txs = await svc.listPendingTransactions();
    expect(txs[0]).toMatchObject({
      clientTransactionId: 'queued-sale-1',
      branchId: BR,
      state: 'pending',
      attempts: 0,
    });

    // 'synced' is a server-side state — falls through to the API.
    ok({ items: [], total: 0, page: 1, pageSize: 20 });
    await svc.listSales(BID, { syncStatus: 'synced' });
    expect(mockApi).toHaveBeenCalledTimes(1);
  });

  it('listSales maps page; getSale returns null on 404', async () => {
    ok({ items: [apiSale], total: 1, page: 1, pageSize: 20 });
    const page = await svc.listSales(BID, { branchId: BR });
    expect(page.items[0]!.receiptNo).toBe('RCP-00001');
    expect(page.total).toBe(1);

    mockApi.mockRejectedValueOnce(new ApiHttpError(404, 'not_found', 'missing'));
    expect(await svc.getSale(BID, 'nope')).toBeNull();
  });

  it('createReturn resolves sale line ids and posts refund request', async () => {
    ok(apiSale); // getSale
    ok({ id: 'ret-1', refundTotal: 100 }); // createReturn
    const ret = await svc.createReturn(BID, {
      saleId: 'sale-1',
      lines: [{ productId: PID, variantId: VID, qty: 2, reason: 'damaged', resellable: true }],
      refundMethod: 'cash',
    });
    expect(ret.id).toBe('ret-1');
    expect(ret.refundAmount).toBe(100);
    const body = (
      mockApi.mock.calls[1]![1] as { body: { lines: { saleLineId: string; quantity: number }[] } }
    ).body;
    expect(body.lines[0]).toMatchObject({ saleLineId: 'line-1', quantity: 2 });
  });

  it('resetDemoData throws in API mode', async () => {
    await expect(svc.resetDemoData()).rejects.toThrow(/Demo Mode/);
  });

  // -- Register sessions -------------------------------------------------------

  const apiSession = {
    id: 'shift-1',
    businessId: BID,
    branchId: BR,
    terminalId: 'term-1',
    registerName: 'Register 1',
    registerCode: 'TILL-01',
    cashierMembershipId: 'mem-1',
    openedBy: 'mem-1',
    openedByName: 'Amina',
    openingFloat: 500,
    status: 'open',
    currency: 'ETB',
    openedAt: '2026-01-01T08:00:00Z',
    createdAt: '2026-01-01T08:00:00Z',
  };

  it('openSession posts openingFloat to the branch register-sessions endpoint', async () => {
    ok(apiSession);
    const session = await svc.openSession(BID, { branchId: BR, openingFloat: 500 });
    expect(session.id).toBe('shift-1');
    expect(session.registerName).toBe('Register 1');
    expect(session.openingFloat).toBe(500);
    expect(session.status).toBe('open');
    const call = mockApi.mock.calls[0]!;
    expect(call[0]).toContain(`/branches/${BR}/register-sessions`);
    expect((call[1] as { body: unknown }).body).toEqual({ openingFloat: 500 });
  });

  it('getOpenSession maps the current session and returns null when none', async () => {
    ok(apiSession);
    const session = await svc.getOpenSession(BID, BR);
    expect(session?.id).toBe('shift-1');
    expect(session?.openedByName).toBe('Amina');
    expect(mockApi.mock.calls[0]![0]).toContain('/register-sessions/current');

    ok(null);
    expect(await svc.getOpenSession(BID, BR)).toBeNull();
  });

  it('closeSession posts actualCash and maps variance fields', async () => {
    ok({
      ...apiSession,
      status: 'closed',
      actualCash: 620,
      expectedCash: 600,
      difference: 20,
      closedAt: '2026-01-01T18:00:00Z',
      closedBy: 'mem-1',
      closedByName: 'Amina',
    });
    const session = await svc.closeSession(BID, 'shift-1', { actualCash: 620 });
    expect(session.status).toBe('closed');
    expect(session.actualCash).toBe(620);
    expect(session.expectedCash).toBe(600);
    expect(session.difference).toBe(20);
    const call = mockApi.mock.calls[0]!;
    expect(call[0]).toContain('/register-sessions/shift-1/close');
    expect((call[1] as { body: unknown }).body).toEqual({ actualCash: 620 });
  });

  it('listSessions unwraps the paginated items array', async () => {
    ok({ items: [apiSession], total: 1, page: 1, pageSize: 100 });
    const sessions = await svc.listSessions(BID);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.id).toBe('shift-1');
  });

  it('checkout sends registerSessionId as shiftId', async () => {
    ok(apiSale);
    await svc.checkout(BID, {
      branchId: BR,
      registerSessionId: 'shift-1',
      lines: [{ productId: PID, variantId: VID, qty: 1 }],
      payment: { method: 'cash' },
    });
    const body = (mockApi.mock.calls[0]![1] as { body: Record<string, unknown> }).body;
    expect(body.shiftId).toBe('shift-1');
  });

  it('openSession propagates API errors (e.g. duplicate session 409)', async () => {
    mockApi.mockRejectedValueOnce(new ApiHttpError(409, 'conflict', 'already open'));
    await expect(svc.openSession(BID, { branchId: BR, openingFloat: 0 })).rejects.toMatchObject({
      status: 409,
    });
  });
});

describe('sales factory mode separation', () => {
  const actor = { businessId: BID, branchId: BR } as unknown as SalesActor;

  beforeEach(() => {
    resetServiceModeForTests();
    window.localStorage.clear();
    vi.unstubAllEnvs();
  });

  it('returns ApiSalesService in api mode', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    expect(getServiceMode()).toBe('api');
    expect(createSalesService(actor)).toBeInstanceOf(ApiSalesService);
    vi.unstubAllEnvs();
  });

  it('returns DemoSalesService in demo mode', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    expect(createSalesService(actor).constructor.name).toBe('DemoSalesService');
    vi.unstubAllEnvs();
  });
});

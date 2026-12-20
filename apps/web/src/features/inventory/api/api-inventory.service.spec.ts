import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiInventoryService } from './api-inventory.service';
import { getServiceMode, resetServiceModeForTests } from '../../../lib/service-mode';
import { createInventoryService } from '../../../lib/service-factories';

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...mod, apiRequestOrThrow: vi.fn() };
});

// Factory imports pull in demo services that open IndexedDB at module load.
vi.mock('../../../lib/demo/idb', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../lib/demo/idb')>();
  return { ...mod, getDemoDatabase: () => ({}) };
});

import { apiRequestOrThrow } from '../../../lib/api-client';

const mockApi = vi.mocked(apiRequestOrThrow);
const BID = 'biz-1';
const BR = 'branch-1';
const VAR = 'var-1';
const PID = 'prod-1';

function ok<T>(data: T) {
  mockApi.mockResolvedValueOnce({ data } as never);
}

describe('ApiInventoryService (API mode)', () => {
  const svc = new ApiInventoryService();

  beforeEach(() => {
    mockApi.mockReset();
  });

  it('listBalances maps API rows to StockBalance and preserves paging', async () => {
    ok({
      items: [
        {
          id: 'x',
          balanceId: 'b1',
          businessId: BID,
          branchId: BR,
          branchName: 'Main',
          productId: PID,
          variantId: VAR,
          productName: 'Rice',
          productSku: 'R-1',
          onHand: 10,
          reserved: 2,
          quarantined: 1,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    const page = await svc.listBalances(BID, { branchId: BR });
    expect(page.items[0]).toMatchObject({
      productId: PID,
      variantId: VAR,
      onHand: 10,
      reserved: 2,
      quarantined: 1,
    });
    expect(mockApi).toHaveBeenCalledWith(
      expect.stringContaining(`/businesses/${BID}/inventory/balances`),
    );
  });

  it('adjustStock posts a signed adjustment with mandatory reason', async () => {
    ok({ lines: [{ movementId: 'mv-1' }] });
    ok({ items: [], total: 0, page: 1, pageSize: 5 });
    await expect(
      svc.adjustStock(BID, {
        businessId: BID,
        branchId: BR,
        productId: PID,
        variantId: VAR,
        qtyDelta: -3,
        reason: 'damaged',
      } as never),
    ).rejects.toThrow('Adjustment posted but movement not found');
    const call = mockApi.mock.calls[0]!;
    expect(call[0]).toContain(`/branches/${BR}/adjustments`);
    const body = (call[1] as { body: { lines: { quantityDelta: number; reasonText: string }[] } })
      .body;
    expect(body.lines[0]!.quantityDelta).toBe(-3);
    expect(body.lines[0]!.reasonText).toBeTruthy();
  });

  it('createTransfer maps product lines to variant payload and posts idempotency key', async () => {
    ok({
      id: 'tr-1',
      businessId: BID,
      fromBranchId: BR,
      toBranchId: 'branch-2',
      status: 'draft',
      lines: [],
      createdAt: '2026-01-01T00:00:00Z',
    });
    await svc.createTransfer(BID, {
      businessId: BID,
      fromBranchId: BR,
      toBranchId: 'branch-2',
      lines: [{ productId: PID, variantId: VAR, qty: 5 }],
    } as never);
    const call = mockApi.mock.calls[0]!;
    expect(call[0]).toContain('/inventory/transfers');
    const body = (
      call[1] as {
        body: { lines: { variantId: string; quantity: number }[]; idempotencyKey: string };
      }
    ).body;
    expect(body.lines[0]).toMatchObject({ variantId: VAR, quantity: 5 });
    expect(body.idempotencyKey).toBeTruthy();
  });

  it('propagates server errors — no demo fallback', async () => {
    const { ApiHttpError } = await import('../../../lib/api-client');
    mockApi.mockRejectedValueOnce(new ApiHttpError(403, 'forbidden', 'denied'));
    await expect(svc.listBalances(BID)).rejects.toMatchObject({ status: 403 });
  });

  it('resetDemoData is unavailable in API mode', async () => {
    await expect(svc.resetDemoData()).rejects.toThrow(/Demo Mode/);
  });
});

describe('service factory mode selection', () => {
  beforeEach(() => {
    resetServiceModeForTests();
    window.localStorage.clear();
  });

  it('returns ApiInventoryService in api mode', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    expect(getServiceMode()).toBe('api');
    const svc = createInventoryService({} as never);
    expect(svc).toBeInstanceOf(ApiInventoryService);
    vi.unstubAllEnvs();
  });

  it('returns DemoInventoryService in demo mode', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    expect(getServiceMode()).toBe('demo');
    const svc = createInventoryService({} as never);
    expect(svc.constructor.name).toBe('DemoInventoryService');
    vi.unstubAllEnvs();
  });
});

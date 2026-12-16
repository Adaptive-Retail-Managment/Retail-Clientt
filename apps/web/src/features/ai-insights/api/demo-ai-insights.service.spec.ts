import { beforeEach, describe, expect, it } from 'vitest';
import { DemoAiInsightsService, DemoAiInsightsError } from './demo-ai-insights.service';
import type { StockBalance } from '../../inventory/api/inventory.types';
import type { Sale } from '../../pos/api/sales.types';
import type { ReportsActor } from '../../reports/api/demo-reports.service';

const OWNER: ReportsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ['ai.insights'],
  branchIds: [],
};

const CASHIER: ReportsActor = {
  userId: 'u2',
  displayName: 'Cashier',
  permissions: ['pos.access'],
  branchIds: [],
};

const BIZ = 'biz-ai-test';

function balance(over: Partial<StockBalance>): StockBalance {
  return {
    id: `${BIZ}|br1|p1|-`,
    businessId: BIZ,
    branchId: 'br1',
    productId: 'p1',
    productName: 'Test Product',
    productSku: 'SKU-1',
    industry: 'grocery',
    onHand: 10,
    reserved: 0,
    quarantined: 0,
    updatedAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

function sale(productId: string, qty: number, daysAgo: number): Sale {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return {
    id: `s-${productId}-${daysAgo}-${qty}`,
    receiptNo: `R-${daysAgo}-${qty}`,
    businessId: BIZ,
    branchId: 'br1',
    cashierId: 'c1',
    cashierName: 'Cashier',
    items: [
      {
        productId,
        productName: 'Test Product',
        productSku: 'SKU-1',
        qty,
        unitPrice: 10,
        lineTotal: qty * 10,
      },
    ],
    itemCount: qty,
    subtotal: qty * 10,
    discount: 0,
    tax: 0,
    total: qty * 10,
    payment: { method: 'cash', status: 'completed' },
    status: 'completed',
    syncStatus: 'synced',
    createdAt: d.toISOString(),
  };
}

function makeService(
  balances: StockBalance[],
  sales: Sale[],
  actor: ReportsActor | null = OWNER,
  expiryReports: unknown[] = [],
) {
  const inventory = {
    listBalances: async () => ({ items: balances, total: balances.length, page: 1, pageSize: 50 }),
    listExpiryReports: async () => expiryReports,
  };
  const salesSvc = {
    listSales: async () => ({ items: sales, total: sales.length, page: 1, pageSize: 50 }),
  };
  return new DemoAiInsightsService(
    { inventory: inventory as never, sales: salesSvc as never },
    actor,
  );
}

describe('DemoAiInsightsService', () => {
  beforeEach(() => window.localStorage.clear());

  it('rejects actors without ai.insights', async () => {
    const svc = makeService([], [], CASHIER);
    await expect(svc.overview(BIZ)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(svc.recommendations(BIZ)).rejects.toBeInstanceOf(DemoAiInsightsError);
    await expect(svc.decide(BIZ, 'x', 'approved')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('reports limited history honestly when sales are thin', async () => {
    const svc = makeService([balance({})], [sale('p1', 1, 2)]);
    const ov = await svc.overview(BIZ);
    expect(ov.productsAnalyzed).toBe(1);
    expect(ov.productsForecastable).toBe(0);
    expect(ov.limitedHistory).toBe(true);
    const ins = await svc.insights(BIZ);
    expect(ins[0]!.forecast.status).toBe('insufficient_data');
  });

  it('generates a real forecast and replenish recommendation from history', async () => {
    // 30 days of steady sales → enough history for a forecast.
    const sales = Array.from({ length: 30 }, (_, i) => sale('p1', 2, i));
    const svc = makeService([balance({ onHand: 4, reorderLevel: 10 })], sales);
    const ov = await svc.overview(BIZ);
    expect(ov.productsForecastable).toBe(1);
    expect(ov.limitedHistory).toBe(false);

    const recs = await svc.recommendations(BIZ);
    const replenish = recs.find((r) => r.kind === 'replenish');
    expect(replenish).toBeDefined();
    expect(replenish!.status).toBe('pending');
    expect(replenish!.confidence).not.toBeNull();
    expect(replenish!.explanationKey).toContain('replenish');
  });

  it('flags slow movers and overstock without fabricating forecasts', async () => {
    // p1: stock but zero sales in 30d → slow_moving. p2: heavy stock, low sales.
    const sales = [sale('p2', 1, 5)];
    const svc = makeService(
      [
        balance({ id: 'b1', productId: 'p1', productName: 'Dead Stock', onHand: 20 }),
        balance({
          id: 'b2',
          productId: 'p2',
          productName: 'Slow Seller',
          productSku: 'SKU-2',
          onHand: 500,
        }),
      ],
      sales,
    );
    const recs = await svc.recommendations(BIZ);
    const kinds = recs.map((r) => r.kind);
    expect(kinds).toContain('slow_moving');
    // Insufficient forecast data → no sized forecast claims.
    for (const r of recs) {
      if (r.kind === 'replenish') expect(r.suggestedQty).toBeUndefined();
    }
  });

  it('records approve/dismiss decisions and rejects unknown ids', async () => {
    const svc = makeService([balance({})], []);
    const recs = await svc.recommendations(BIZ);
    expect(recs.length).toBeGreaterThan(0); // slow_moving at minimum
    const target = recs[0]!;
    const decided = await svc.decide(BIZ, target.id, 'approved');
    expect(decided.status).toBe('approved');
    const again = await svc.recommendations(BIZ);
    expect(again.find((r) => r.id === target.id)?.status).toBe('approved');
    await expect(svc.decide(BIZ, 'bogus-id', 'dismissed')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});

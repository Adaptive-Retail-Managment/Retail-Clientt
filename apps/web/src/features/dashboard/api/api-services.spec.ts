import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiDashboardService } from './api-dashboard.service';
import { ApiBusinessContextService } from './api-business-context.service';
import type { BusinessProfile } from './business-context.service';

const api = vi.hoisted(() => ({
  apiGetReportData: vi.fn(),
  apiGetBusinessContext: vi.fn(),
  apiListMyBusinesses: vi.fn(async () => [] as unknown[]),
}));

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, ...api };
});

const PROFILE: BusinessProfile = {
  businessId: 'biz-1',
  businessName: 'Real Biz',
  industry: 'grocery',
  branchId: 'br-1',
  branchName: 'Main',
  branches: [{ branchId: 'br-1', branchName: 'Main' }],
  isDemo: false,
};

afterEach(() => vi.clearAllMocks());

describe('ApiDashboardService', () => {
  it('builds summary from real inventory reports with sales metrics null', async () => {
    api.apiGetReportData.mockImplementation(async (_b: string, report: string) => {
      if (report === 'inventory/stock-balance') {
        return [
          { productId: 'p1', productName: 'Rice', availableQuantity: 10 },
          { productId: 'p2', productName: 'Oil', availableQuantity: 0 },
          { productId: 'p1', productName: 'Rice', availableQuantity: 4 },
        ];
      }
      if (report === 'inventory/low-stock') {
        return [{ productName: 'Oil', currentQuantity: 0 }];
      }
      return [];
    });

    const summary = await new ApiDashboardService({ permissions: ['reports.view'] }).getSummary(
      PROFILE,
    );

    expect(api.apiGetReportData).toHaveBeenCalledWith('biz-1', 'inventory/stock-balance', 'br-1');
    expect(api.apiGetReportData).toHaveBeenCalledWith('biz-1', 'inventory/low-stock', 'br-1');
    expect(summary.todaySales).toBeNull();
    expect(summary.transactionsToday).toBeNull();
    expect(summary.pendingPurchaseOrders).toBeNull();
    expect(summary.inventory).toEqual({
      totalSkus: 2,
      inStock: 1,
      lowStock: 1,
      outOfStock: 1,
    });
    expect(summary.lowStockItems).toEqual([{ name: 'Oil', quantity: 0, unit: 'pcs' }]);
  });

  it('rejects sales series honestly — no endpoint exists', async () => {
    await expect(
      new ApiDashboardService({ permissions: ['reports.view'] }).getSalesSeries(PROFILE, 14),
    ).rejects.toThrow(/no backend endpoint/i);
  });

  it('maps stock movements to activity items', async () => {
    api.apiGetReportData.mockResolvedValue([
      { id: 'm1', type: 'RECEIPT', occurredAt: '2026-01-01T10:00:00Z' },
    ]);
    const items = await new ApiDashboardService({
      permissions: ['reports.view'],
    }).getRecentActivity(PROFILE);
    expect(items).toEqual([
      {
        id: 'api-mov-m1',
        labelKey: 'dashboard.activity.live.movement',
        status: 'info',
        at: '2026-01-01T10:00:00Z',
      },
    ]);
  });
});

describe('ApiBusinessContextService', () => {
  it('maps api business context to a non-demo profile', async () => {
    api.apiGetBusinessContext.mockResolvedValue({
      business: {
        id: 'biz-1',
        name: 'Selam Mart',
        slug: 'selam',
        type: 'GROCERY',
        status: 'ACTIVE',
        defaultCurrency: 'ETB',
        timezone: 'Africa/Addis_Ababa',
      },
      membership: {
        id: 'm',
        roleCode: 'OWNER',
        roleName: 'Owner',
        isOwner: true,
        status: 'ACTIVE',
      },
      branches: [
        { id: 'br-1', businessId: 'biz-1', name: 'Main', code: 'M', isActive: true },
        { id: 'br-2', businessId: 'biz-1', name: 'Old', code: 'O', isActive: false },
      ],
      permissions: [],
    });

    const profile = await new ApiBusinessContextService().getContext('biz-1');

    expect(profile.businessName).toBe('Selam Mart');
    expect(profile.industry).toBe('grocery');
    expect(profile.isDemo).toBe(false);
    expect(profile.branches).toEqual([{ branchId: 'br-1', branchName: 'Main' }]);
    expect(profile.branchId).toBe('br-1');
  });
});

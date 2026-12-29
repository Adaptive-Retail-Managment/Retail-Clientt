import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequestOrThrow } from '../../../lib/api-client';
import { createReportsService } from '../../../lib/service-factories';
import { resetServiceModeForTests } from '../../../lib/service-mode';

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...actual, apiRequestOrThrow: vi.fn() };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  resetServiceModeForTests();
});

describe('live inventory reports', () => {
  it('calculates inventory totals from API data', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    vi.mocked(apiRequestOrThrow).mockImplementation(async (path) => {
      if (path.includes('/inventory/balances')) {
        return {
          data: {
            items: [
              {
                id: 'b1',
                businessId: 'biz',
                branchId: 'br',
                productId: 'p',
                variantId: 'v',
                onHand: 10,
                reserved: 2,
                quarantined: 1,
              },
            ],
            total: 1,
          },
        } as never;
      }
      return { data: [] } as never;
    });
    const reports = createReportsService({
      userId: 'u',
      displayName: 'User',
      permissions: ['reports.branch'],
      branchIds: ['br'],
    });
    const result = await reports.getInventoryReport('biz', { branchId: 'br' });
    expect(result).toMatchObject({
      trackedItems: 1,
      onHandUnits: 10,
      reservedUnits: 2,
      quarantinedUnits: 1,
      availableUnits: 8,
    });
    expect(apiRequestOrThrow).toHaveBeenCalledWith(expect.stringContaining('/inventory/balances'));
  });
});

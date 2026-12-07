import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getServiceMode,
  resetServiceModeForTests,
  ServiceModeError,
  unavailableService,
} from './service-mode';
import { createInventoryService, createSalesService, getCatalogService } from './service-factories';

const actor = { userId: 'u', displayName: 'U', permissions: [], branchIds: [] };

afterEach(() => {
  resetServiceModeForTests();
  vi.unstubAllEnvs();
});

describe('getServiceMode', () => {
  it('defaults to demo when unset', () => {
    expect(getServiceMode()).toBe('demo');
  });
  it('reads VITE_ARP_SERVICE_MODE=api', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    expect(getServiceMode()).toBe('api');
  });
  it('rejects invalid values instead of silently demoing', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'production');
    resetServiceModeForTests();
    expect(() => getServiceMode()).toThrow(ServiceModeError);
  });
});

describe('service factories', () => {
  it('demo mode returns working implementations', () => {
    expect(getCatalogService()).toBeTruthy();
    expect(createInventoryService(actor)).toBeTruthy();
    expect(createSalesService(actor)).toBeTruthy();
  });

  it('api mode returns unavailable services that fail clearly — never demo data', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    const catalog = getCatalogService();
    await expect(catalog.listProducts('biz')).rejects.toThrow(/ApiCatalogService/);
    const inv = createInventoryService(actor);
    await expect(inv.listBalances('biz')).rejects.toThrow(/ApiInventoryService/);
    const sales = createSalesService(actor);
    await expect(sales.listSales('biz')).rejects.toThrow(/ApiSalesService/);
  });
});

describe('unavailableService', () => {
  it('is cached per name and never thenable', async () => {
    interface P {
      a(): Promise<number>;
      b: number;
    }
    const p1 = unavailableService<P>('X');
    const p2 = unavailableService<P>('X');
    expect(p1).toBe(p2);
    expect((p1 as unknown as { then?: unknown }).then).toBeUndefined();
    // Any member access yields a callable that rejects with ServiceModeError.
    const anyMember = p1 as unknown as Record<string, (() => Promise<unknown>) | undefined>;
    await expect(anyMember.a!()).rejects.toThrow(ServiceModeError);
  });
});

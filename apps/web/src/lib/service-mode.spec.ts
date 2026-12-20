import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  enterDemoMode,
  exitDemoMode,
  getServiceMode,
  isServiceModePinned,
  resetServiceModeForTests,
  resolveServiceMode,
  SERVICE_MODE_STORAGE_KEY,
  ServiceModeError,
  switchServiceMode,
  unavailableService,
} from './service-mode';
import { createInventoryService, createSalesService, getCatalogService } from './service-factories';
import { ApiCatalogService } from '../features/catalog/api/api-catalog.service';
import { ApiInventoryService } from '../features/inventory/api/api-inventory.service';
import { ApiSalesService } from '../features/pos/api/api-sales.service';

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

  it('respects a valid stored user choice when no pin exists', () => {
    resetServiceModeForTests();
    window.localStorage.setItem(SERVICE_MODE_STORAGE_KEY, 'api');
    expect(getServiceMode()).toBe('api');
  });

  it('ignores invalid stored values and falls back to the default', () => {
    resetServiceModeForTests();
    window.localStorage.setItem(SERVICE_MODE_STORAGE_KEY, 'garbage');
    expect(getServiceMode()).toBe('demo');
  });

  it('env pin wins over a stored user choice', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    window.localStorage.setItem(SERVICE_MODE_STORAGE_KEY, 'demo');
    expect(getServiceMode()).toBe('api');
  });
});

describe('resolveServiceMode (pure)', () => {
  it('production defaults to api, development/tests to demo', () => {
    expect(resolveServiceMode({ isProd: true })).toBe('api');
    expect(resolveServiceMode({ isProd: false })).toBe('demo');
    expect(resolveServiceMode({})).toBe('demo');
  });

  it('pin takes precedence over stored choice and production default', () => {
    expect(resolveServiceMode({ pin: 'demo', isProd: true, stored: 'api' })).toBe('demo');
    expect(resolveServiceMode({ pin: 'api', isProd: false, stored: 'demo' })).toBe('api');
  });

  it('stored choice beats the production default in both directions', () => {
    expect(resolveServiceMode({ isProd: true, stored: 'demo' })).toBe('demo');
    expect(resolveServiceMode({ isProd: false, stored: 'api' })).toBe('api');
  });

  it('invalid pin throws; invalid stored value is ignored', () => {
    expect(() => resolveServiceMode({ pin: 'staging' })).toThrow(ServiceModeError);
    expect(resolveServiceMode({ isProd: true, stored: 'bogus' })).toBe('api');
    expect(resolveServiceMode({ stored: '' })).toBe('demo');
  });
});

describe('mode switching', () => {
  it('enterDemoMode persists demo and navigates to /demo', () => {
    const navigate = vi.fn();
    enterDemoMode(navigate);
    expect(window.localStorage.getItem(SERVICE_MODE_STORAGE_KEY)).toBe('demo');
    expect(navigate).toHaveBeenCalledWith('/demo');
  });

  it('exitDemoMode persists api and navigates to /login', () => {
    const navigate = vi.fn();
    exitDemoMode(navigate);
    expect(window.localStorage.getItem(SERVICE_MODE_STORAGE_KEY)).toBe('api');
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('switchServiceMode updates the cached mode for the current page', () => {
    const navigate = vi.fn();
    switchServiceMode('api', navigate);
    expect(getServiceMode()).toBe('api');
  });

  it('is unavailable when the mode is pinned by the environment', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    expect(isServiceModePinned()).toBe(true);
    const navigate = vi.fn();
    expect(() => enterDemoMode(navigate)).toThrow(ServiceModeError);
    expect(navigate).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(SERVICE_MODE_STORAGE_KEY)).toBeNull();
  });

  it('isServiceModePinned is false without an env pin', () => {
    expect(isServiceModePinned()).toBe(false);
  });
});

describe('service factories', () => {
  it('demo mode returns working implementations', () => {
    expect(getCatalogService()).toBeTruthy();
    expect(createInventoryService(actor)).toBeTruthy();
    expect(createSalesService(actor)).toBeTruthy();
  });

  it('api mode returns real or unavailable services — never demo data', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    // All three domains have real Api*Service implementations — they attempt
    // real HTTP (which rejects here with no API configured), never demo data.
    expect(getCatalogService()).toBeInstanceOf(ApiCatalogService);
    const inv = createInventoryService(actor);
    expect(inv).toBeInstanceOf(ApiInventoryService);
    await expect(inv.listBalances('biz')).rejects.toThrow();
    const sales = createSalesService(actor);
    expect(sales).toBeInstanceOf(ApiSalesService);
    await expect(sales.listSales('biz')).rejects.toThrow();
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

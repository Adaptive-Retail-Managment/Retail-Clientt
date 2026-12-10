import { afterEach, describe, expect, it } from 'vitest';
import { MockBusinessContextService } from './mock-business-context.service';
import {
  demoBusinessToProfile,
  listDemoBusinesses,
  registerDemoBusiness,
} from './demo-business-registry';

afterEach(() => window.localStorage.clear());

describe('demo business registry', () => {
  it('starts empty and round-trips a registered business', () => {
    expect(listDemoBusinesses()).toEqual([]);
    registerDemoBusiness({
      businessId: 'biz-mock-1',
      businessName: 'Addis Fresh Market',
      industry: 'grocery',
      branchId: 'br-mock-1',
      branchName: 'Main Store',
      createdAt: new Date().toISOString(),
    });
    expect(listDemoBusinesses()).toHaveLength(1);
    expect(listDemoBusinesses()[0]?.businessName).toBe('Addis Fresh Market');
  });

  it('deduplicates by businessId on re-registration', () => {
    const rec = {
      businessId: 'biz-mock-1',
      businessName: 'First',
      industry: 'grocery' as const,
      branchId: 'br-1',
      branchName: 'B1',
      createdAt: '2026-01-01T00:00:00Z',
    };
    registerDemoBusiness(rec);
    registerDemoBusiness({ ...rec, businessName: 'Renamed' });
    const all = listDemoBusinesses();
    expect(all).toHaveLength(1);
    expect(all[0]?.businessName).toBe('Renamed');
  });

  it('surfaces registered businesses through the context service', async () => {
    registerDemoBusiness({
      businessId: 'biz-custom-1',
      businessName: 'Lily Cosmetics',
      industry: 'cosmetics',
      branchId: 'br-custom-1',
      branchName: 'Mexico',
      createdAt: new Date().toISOString(),
    });
    const service = new MockBusinessContextService({ delayMs: 0 });
    const profiles = await service.listProfiles();
    expect(profiles.some((p) => p.businessId === 'biz-custom-1')).toBe(true);
    const ctx = await service.getContext('biz-custom-1');
    expect(ctx.businessName).toBe('Lily Cosmetics');
    expect(ctx.isDemo).toBe(true);
  });

  it('maps records to profiles with a single default branch', () => {
    const profile = demoBusinessToProfile({
      businessId: 'b1',
      businessName: 'B',
      industry: 'fashion',
      branchId: 'br1',
      branchName: 'Main',
      createdAt: 'x',
    });
    expect(profile.branches).toEqual([{ branchId: 'br1', branchName: 'Main' }]);
    expect(profile.branchId).toBe('br1');
  });
});

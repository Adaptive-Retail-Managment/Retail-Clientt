import { beforeEach, describe, expect, it } from 'vitest';
import { DemoBranchesService, DemoBranchesError } from './demo-branches.service';
import { setDemoPlanId } from '../../subscription/api/demo-plan-store';
import type { ReportsActor } from '../../reports/api/demo-reports.service';

const OWNER: ReportsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ['branch.manage', 'employees.manage'],
  branchIds: [],
};

const CASHIER: ReportsActor = {
  userId: 'u2',
  displayName: 'Cashier',
  permissions: ['pos.access'],
  branchIds: ['br1'],
};

const VIEWER: ReportsActor = {
  userId: 'u3',
  displayName: 'Manager',
  permissions: ['branch.operations'],
  branchIds: [],
};

const DEMO_BIZ = 'biz-demo-grocery';
const OTHER_BIZ = 'biz-demo-pharmacy';

describe('DemoBranchesService', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('rejects callers without any branch permission', async () => {
    const svc = new DemoBranchesService(CASHIER);
    await expect(svc.list(DEMO_BIZ)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(new DemoBranchesService(null).list(DEMO_BIZ)).rejects.toBeInstanceOf(
      DemoBranchesError,
    );
  });

  it('lets read-only actors list but not mutate', async () => {
    const svc = new DemoBranchesService(VIEWER);
    const list = await svc.list(DEMO_BIZ);
    expect(list.length).toBeGreaterThan(0);
    await expect(
      svc.create(DEMO_BIZ, { name: 'X', code: 'X-1' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('seeds demo branches scoped to the business (tenant isolation)', async () => {
    const svc = new DemoBranchesService(OWNER);
    const mine = await svc.list(DEMO_BIZ);
    const other = await svc.list(OTHER_BIZ);
    expect(mine.length).toBeGreaterThan(0);
    expect(other.length).toBeGreaterThan(0);
    expect(mine.every((b) => b.businessId === DEMO_BIZ)).toBe(true);
    expect(other.every((b) => b.businessId === OTHER_BIZ)).toBe(true);
    expect(new Set(mine.map((b) => b.id))).not.toEqual(new Set(other.map((b) => b.id)));
  });

  it('creates, updates and validates branches', async () => {
    const svc = new DemoBranchesService(OWNER);
    const created = await svc.create(DEMO_BIZ, {
      name: '  Summit Branch  ',
      code: 'sb-01',
      city: 'Addis Ababa',
      phone: '+251900000000',
    });
    expect(created.name).toBe('Summit Branch');
    expect(created.code).toBe('SB-01');
    expect(created.isActive).toBe(true);

    await expect(
      svc.create(DEMO_BIZ, { name: 'Dup', code: 'sb-01' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(svc.create(DEMO_BIZ, { name: '   ', code: 'X' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });

    const updated = await svc.update(DEMO_BIZ, created.id, { name: 'Summit HQ', phone: '' });
    expect(updated.name).toBe('Summit HQ');
    expect(updated.phone).toBeUndefined();
  });

  it('deactivates without deleting and only removes inactive branches', async () => {
    const svc = new DemoBranchesService(OWNER);
    const created = await svc.create(DEMO_BIZ, { name: 'Temp', code: 'TMP-1' });

    await expect(svc.remove(DEMO_BIZ, created.id)).rejects.toMatchObject({ code: 'VALIDATION' });

    const off = await svc.setActive(DEMO_BIZ, created.id, false);
    expect(off.isActive).toBe(false);
    // Historical record preserved after deactivation.
    const stillThere = await svc.get(DEMO_BIZ, created.id);
    expect(stillThere.id).toBe(created.id);

    await svc.remove(DEMO_BIZ, created.id);
    await expect(svc.get(DEMO_BIZ, created.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('enforces the subscription branch limit on create and reactivate', async () => {
    // Starter plan allows a single branch; the grocery demo seeds two.
    setDemoPlanId(DEMO_BIZ, 'starter');
    const svc = new DemoBranchesService(OWNER);
    await expect(
      svc.create(DEMO_BIZ, { name: 'Extra', code: 'EXT-1' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // Deactivate one seeded branch, then reactivation is still over limit.
    const list = await svc.list(DEMO_BIZ);
    const victim = list.find((b) => b.isActive)!;
    await svc.setActive(DEMO_BIZ, victim.id, false);
    await expect(svc.setActive(DEMO_BIZ, victim.id, true)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });
});

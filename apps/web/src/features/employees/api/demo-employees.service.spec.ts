import { beforeEach, describe, expect, it } from 'vitest';
import { DemoEmployeesService, DemoEmployeesError } from './demo-employees.service';
import type { ReportsActor } from '../../reports/api/demo-reports.service';

const OWNER: ReportsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ['employees.manage', 'subscription.manage'],
  branchIds: [],
};

const CASHIER: ReportsActor = {
  userId: 'u2',
  displayName: 'Cashier',
  permissions: ['pos.access'],
  branchIds: ['br1'],
};

const BIZ = 'biz-test';
const OTHER_BIZ = 'biz-other';

describe('DemoEmployeesService', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('rejects callers without employees.manage', async () => {
    const svc = new DemoEmployeesService(CASHIER);
    await expect(svc.list(BIZ)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(svc.create(BIZ, { fullName: 'X', branchIds: [] })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(new DemoEmployeesService(null).list(BIZ)).rejects.toBeInstanceOf(
      DemoEmployeesError,
    );
  });

  it('seeds a demo directory and lists it scoped to the business', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const mine = await svc.list(BIZ);
    const other = await svc.list(OTHER_BIZ);
    expect(mine.length).toBeGreaterThan(0);
    expect(other.length).toBeGreaterThan(0);
    expect(new Set(mine.map((e) => e.id))).not.toEqual(new Set(other.map((e) => e.id)));
    // Tenant isolation: no record leaks across businesses.
    expect(mine.every((e) => e.businessId === BIZ)).toBe(true);
    expect(other.every((e) => e.businessId === OTHER_BIZ)).toBe(true);
  });

  it('creates an employee with a generated code and validates input', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const created = await svc.create(BIZ, {
      fullName: '  Sara Ali  ',
      phone: '+251900000000',
      role: 'cashier',
      branchIds: ['br1'],
    });
    expect(created.fullName).toBe('Sara Ali');
    expect(created.employeeCode).toMatch(/^EMP-\d{3}$/);
    expect(created.status).toBe('active');
    expect(created.role).toBe('cashier');

    await expect(svc.create(BIZ, { fullName: '   ', branchIds: [] })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      svc.create(BIZ, { fullName: 'Bad Role', role: 'owner' as never, branchIds: [] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('updates fields and converts account removal to a seller record', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const created = await svc.create(BIZ, {
      fullName: 'Temesgen',
      role: 'manager',
      branchIds: [],
    });
    const updated = await svc.update(BIZ, created.id, { role: null, phone: '111' });
    expect(updated.role).toBeUndefined();
    expect(updated.phone).toBe('111');
    await expect(svc.update(OTHER_BIZ, created.id, { fullName: 'X' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('activates and deactivates employees with status guards', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const created = await svc.create(BIZ, { fullName: 'Dee', branchIds: [] });
    const off = await svc.setStatus(BIZ, created.id, 'deactivated');
    expect(off.status).toBe('deactivated');
    const on = await svc.setStatus(BIZ, created.id, 'active');
    expect(on.status).toBe('active');
  });

  it('invites with a required valid email and unique active email', async () => {
    const svc = new DemoEmployeesService(OWNER);
    await expect(
      svc.invite(BIZ, { fullName: 'NoMail', email: 'bad', role: 'cashier', branchIds: [] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      svc.invite(BIZ, { fullName: 'NoRole', email: 'a@b.co', branchIds: [] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });

    const inv = await svc.invite(BIZ, {
      fullName: 'Invited User',
      email: 'invited@demo.example',
      role: 'manager',
      branchIds: ['br1'],
    });
    expect(inv.status).toBe('invited');
    expect(inv.role).toBe('manager');

    // Duplicate active email rejected.
    await expect(
      svc.invite(BIZ, {
        fullName: 'Dup',
        email: 'invited@demo.example',
        role: 'cashier',
        branchIds: [],
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // Invited records cannot be force-activated; deactivation is allowed.
    await expect(svc.setStatus(BIZ, inv.id, 'active')).rejects.toMatchObject({ code: 'CONFLICT' });
    const off = await svc.setStatus(BIZ, inv.id, 'deactivated');
    expect(off.status).toBe('deactivated');
    // Deactivated email may be reused for a new invite.
    const again = await svc.invite(BIZ, {
      fullName: 'Reinvite',
      email: 'invited@demo.example',
      role: 'cashier',
      branchIds: [],
    });
    expect(again.status).toBe('invited');
  });

  it('filters by search, status and role', async () => {
    const svc = new DemoEmployeesService(OWNER);
    await svc.create(BIZ, { fullName: 'Filter Target', role: 'manager', branchIds: [] });
    const all = await svc.list(BIZ);
    const byName = await svc.list(BIZ, { search: 'filter target' });
    expect(byName.some((e) => e.fullName === 'Filter Target')).toBe(true);
    const sellers = await svc.list(BIZ, { role: 'seller' });
    expect(sellers.every((e) => e.role === undefined)).toBe(true);
    const managers = await svc.list(BIZ, { role: 'manager' });
    expect(managers.every((e) => e.role === 'manager')).toBe(true);
    const deactivated = await svc.list(BIZ, { status: 'deactivated' });
    expect(deactivated.every((e) => e.status === 'deactivated')).toBe(true);
    expect(all.length).toBeGreaterThan(0);
  });

  it('creates physical worker without email or digital role', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const physical = await svc.create(BIZ, {
      fullName: 'Physical Worker',
      phone: '+251911000001',
      branchIds: ['br1'],
    });
    expect(physical.fullName).toBe('Physical Worker');
    expect(physical.phone).toBe('+251911000001');
    expect(physical.role).toBeUndefined();
    expect(physical.email).toBeUndefined();
    expect(physical.status).toBe('active');
  });

  it('resends invitation updates timestamp for pending invitations', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const inv = await svc.invite(BIZ, {
      fullName: 'Resend Test',
      email: 'resend@test.com',
      role: 'manager',
      branchIds: ['br1'],
    });
    const originalUpdatedAt = inv.updatedAt;
    
    // Wait a bit to ensure timestamp changes
    await new Promise((resolve) => setTimeout(resolve, 10));
    
    await svc.resendInvitation(BIZ, inv.id);
    const all = await svc.list(BIZ);
    const updated = all.find((e) => e.id === inv.id);
    expect(updated).toBeDefined();
    expect(updated!.updatedAt).not.toBe(originalUpdatedAt);
  });

  it('rejects resend for non-invited employees', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const emp = await svc.create(BIZ, {
      fullName: 'Active Employee',
      role: 'cashier',
      branchIds: [],
    });
    await expect(svc.resendInvitation(BIZ, emp.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('revokes invitation removes the invited employee', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const inv = await svc.invite(BIZ, {
      fullName: 'Revoke Test',
      email: 'revoke@test.com',
      role: 'manager',
      branchIds: ['br1'],
    });
    
    await svc.revokeInvitation(BIZ, inv.id);
    const all = await svc.list(BIZ);
    const revoked = all.find((e) => e.id === inv.id);
    expect(revoked).toBeUndefined();
  });

  it('rejects revoke for non-invited employees', async () => {
    const svc = new DemoEmployeesService(OWNER);
    const emp = await svc.create(BIZ, {
      fullName: 'Active Employee',
      role: 'cashier',
      branchIds: [],
    });
    await expect(svc.revokeInvitation(BIZ, emp.id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

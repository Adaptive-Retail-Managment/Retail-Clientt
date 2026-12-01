import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS, roleHasPermission, type AppRole } from './session';

const ALL_ROLES: AppRole[] = ['owner', 'business_admin', 'manager', 'cashier'];

function perms(role: AppRole): readonly string[] {
  return ROLE_PERMISSIONS[role];
}

describe('ROLE_PERMISSIONS', () => {
  it('owner has the required business-wide management permissions', () => {
    for (const p of [
      'subscription.manage',
      'business.settings',
      'branch.manage',
      'catalog.manage',
      'inventory.manage',
      'purchasing.manage',
      'employees.manage',
      'reports.view',
      'ai.insights',
    ]) {
      expect(perms('owner')).toContain(p);
    }
  });

  it('owner covers at least the business admin operational permissions', () => {
    const adminOps = [
      'catalog.manage',
      'inventory.records',
      'employees.manage',
      'purchasing.records',
      'suppliers.manage',
      'reports.view',
    ] as const;
    for (const p of adminOps) {
      // inventory.records vs inventory.manage are distinct keys; owner uses
      // the broader manage key, so assert manage OR records coverage.
      if (p === 'inventory.records') {
        expect(perms('owner')).toContain('inventory.manage');
      } else if (p === 'purchasing.records') {
        expect(perms('owner')).toContain('purchasing.manage');
      } else {
        expect(perms('owner')).toContain(p);
      }
    }
  });

  it('owner does not receive pos.access automatically', () => {
    expect(perms('owner')).not.toContain('pos.access');
  });

  it('business admin manages digital records but cannot do physical inventory ops', () => {
    for (const p of [
      'business.settings.digital',
      'catalog.manage',
      'inventory.records',
      'employees.manage',
      'purchasing.records',
      'suppliers.manage',
      'reports.view',
    ]) {
      expect(perms('business_admin')).toContain(p);
    }
    expect(perms('business_admin')).not.toContain('inventory.physical');
    expect(perms('business_admin')).not.toContain('pos.access');
    expect(perms('business_admin')).not.toContain('subscription.manage');
    expect(perms('business_admin')).not.toContain('business.settings');
  });

  it('manager has physical branch operations but not ownership permissions', () => {
    for (const p of [
      'branch.operations',
      'inventory.physical',
      'catalog.view',
      'purchasing.prepare',
      'reports.branch',
    ]) {
      expect(perms('manager')).toContain(p);
    }
    for (const p of [
      'subscription.manage',
      'business.settings',
      'branch.manage',
      'catalog.manage',
      'employees.manage',
      'pos.access',
    ]) {
      expect(perms('manager')).not.toContain(p);
    }
  });

  it('cashier has only pos.access', () => {
    expect(perms('cashier')).toEqual(['pos.access']);
  });

  it('physical seller has no application role', () => {
    // AppRole intentionally excludes a seller role — physical sellers have no
    // digital account per the requirements baseline.
    expect(ALL_ROLES).not.toContain('seller' as AppRole);
    expect(ALL_ROLES).not.toContain('physical_seller' as AppRole);
  });

  it('roleHasPermission returns true for granted and false for missing keys', () => {
    expect(roleHasPermission('owner', 'catalog.manage')).toBe(true);
    expect(roleHasPermission('owner', 'pos.access')).toBe(false);
    expect(roleHasPermission('cashier', 'reports.view')).toBe(false);
    expect(roleHasPermission('cashier', 'pos.access')).toBe(true);
    expect(roleHasPermission('manager', 'nonexistent.permission')).toBe(false);
    expect(roleHasPermission('business_admin', 'inventory.physical')).toBe(false);
  });
});

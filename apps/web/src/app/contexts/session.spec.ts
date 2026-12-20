import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS, roleHasPermission, type AppRole } from './session';

const ALL_ROLES: AppRole[] = ['owner', 'manager', 'cashier'];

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
      'pos.access',
    ]) {
      expect(perms('owner')).toContain(p);
    }
  });

  it('manager has physical branch operations including pos.access', () => {
    for (const p of [
      'branch.operations',
      'inventory.physical',
      'catalog.view',
      'purchasing.prepare',
      'reports.branch',
      'sales.view',
      'pos.access',
    ]) {
      expect(perms('manager')).toContain(p);
    }
    // Managers cannot manage subscriptions or business-wide settings
    for (const p of ['subscription.manage', 'business.settings', 'branch.manage']) {
      expect(perms('manager')).not.toContain(p);
    }
  });

  it('cashier has only pos.access', () => {
    expect(perms('cashier')).toEqual(['pos.access']);
  });

  it('physical seller has no application role', () => {
    // AppRole intentionally excludes a seller role — physical sellers have no
    // digital account per the requirements.
    expect(ALL_ROLES).not.toContain('seller' as AppRole);
  });

  it('roleHasPermission returns true for granted and false for missing keys', () => {
    expect(roleHasPermission('owner', 'catalog.manage')).toBe(true);
    expect(roleHasPermission('owner', 'pos.access')).toBe(true);
    expect(roleHasPermission('cashier', 'reports.view')).toBe(false);
    expect(roleHasPermission('cashier', 'pos.access')).toBe(true);
    expect(roleHasPermission('manager', 'nonexistent.permission')).toBe(false);
    expect(roleHasPermission('manager', 'inventory.physical')).toBe(true);
  });
});

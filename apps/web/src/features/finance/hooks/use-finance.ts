import { useMemo } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createFinanceService } from '../../../lib/service-factories';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { FinanceService } from '../api/finance.service';

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface FinanceAccess {
  service: FinanceService;
  businessId: string | null;
  /** reports.view OR reports.branch — financial reads. */
  canView: boolean;
  /** Business-wide financial visibility (owner). */
  businessWide: boolean;
  /** expenses.manage — record/edit/void expenses. */
  canManageExpenses: boolean;
  /** employees.manage — salary terms, records and payments. */
  canManageSalary: boolean;
  /** purchasing.manage — supplier payments. */
  canPaySuppliers: boolean;
  branchIds: string[];
}

/**
 * Binds the finance service to the active business + session actor.
 * Permission flags mirror the backend guards: financial reads need
 * reports.view/reports.branch; administration needs the domain permission.
 */
export function useFinanceAccess(): FinanceAccess {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;

  const actor = useMemo<ReportsActor>(() => {
    const membership = businessId
      ? session.memberships.find((m) => m.businessId === businessId)
      : session.memberships[0];
    if (!membership) return DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);

  const service = useMemo(() => createFinanceService(actor), [actor]);
  const has = (p: string) => actor.permissions.includes(p);

  return {
    service,
    businessId,
    canView: has('reports.view') || has('reports.branch'),
    businessWide: has('reports.view'),
    canManageExpenses: has('expenses.manage'),
    canManageSalary: has('employees.manage'),
    canPaySuppliers: has('purchasing.manage'),
    branchIds: actor.branchIds ?? [],
  };
}

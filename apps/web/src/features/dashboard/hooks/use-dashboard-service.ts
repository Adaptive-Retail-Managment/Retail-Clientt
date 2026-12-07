import { useMemo } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { isDemoEnvironment } from '../../../lib/demo/mode';
import { createDashboardService } from '../../../lib/service-factories';
import { defaultDashboardService } from '../api/mock-dashboard.service';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { DashboardService } from '../api/dashboard.service';

const DEMO_OWNER_ACTOR: ReportsActor = {
  userId: 'demo-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

/**
 * Resolves the session actor for the active business and returns the live
 * dashboard service (real demo data). Same fallback rules as the other
 * feature hooks: demo owner only inside the explicit demo environment.
 */
export function useDashboardService(): DashboardService {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;

  const actor = useMemo<ReportsActor>(() => {
    const membership = businessId
      ? session.memberships.find((m) => m.businessId === businessId)
      : session.memberships[0];
    if (!membership) return isDemoEnvironment() ? DEMO_OWNER_ACTOR : DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);

  // Cashiers have no sales.view — the live service would fail closed and the
  // dashboard would error before the POS card renders. They only ever see the
  // POS shortcut, so keep the inert mock for them.
  const canReadOps = actor.permissions.includes('sales.view');
  return useMemo(
    () => (canReadOps ? createDashboardService(actor) : defaultDashboardService),
    [actor, canReadOps],
  );
}

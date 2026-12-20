import { useMemo } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createDashboardService } from '../../../lib/service-factories';
import { getServiceMode } from '../../../lib/service-mode';
import { defaultDashboardService } from '../api/mock-dashboard.service';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { DashboardService } from '../api/dashboard.service';

/**
 * Fail-closed actor: no valid session membership means no permissions, so
 * the live dashboard stays empty. There is deliberately no implicit
 * owner/cashier fallback.
 */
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
    if (!membership) return DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);

  // Cashiers have no sales.view — the live service would fail closed and the
  // dashboard would error before the POS card renders. They only ever see the
  // POS shortcut, so keep the inert mock for them. API mode is exempt: the
  // real service enforces permissions server-side and must never fall back
  // to demo data for real users.
  const canReadOps = actor.permissions.includes('sales.view');
  const apiMode = getServiceMode() === 'api';
  return useMemo(
    () => (canReadOps || apiMode ? createDashboardService(actor) : defaultDashboardService),
    [actor, canReadOps, apiMode],
  );
}

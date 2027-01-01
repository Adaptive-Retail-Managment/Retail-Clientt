import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getServiceMode } from '../../../lib/service-mode';
import { apiPlanAllows } from '../../subscription/api/plan-entitlements';
import {
  planFeaturesInclude,
  useDemoPlanId,
} from '../../subscription/api/demo-plan-store';

/**
 * Plan-entitlement check for in-module gating (e.g. the AI card lock state).
 * Demo mode reads the demo plan store; API mode reads the subscription
 * summary attached to the membership — the backend re-checks regardless.
 */
export function usePlanAllows(requiredFeatures: readonly string[]): boolean {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const demoPlanId = useDemoPlanId(businessId);

  if (getServiceMode() === 'demo') {
    return planFeaturesInclude(demoPlanId, requiredFeatures);
  }
  const plan = session.memberships.find((m) => m.businessId === businessId)?.plan;
  return apiPlanAllows(plan, requiredFeatures);
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createBranchesService } from '../../../lib/service-factories';
import { getServiceMode } from '../../../lib/service-mode';
import { findPlan } from '../../subscription/api/subscription-plans';
import { getDemoPlanId } from '../../subscription/api/demo-plan-store';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { BranchesService } from '../api/branches.types';
import type { Branch, BranchInput, UpdateBranchRequest } from '../api/branches.types';
import { DemoBranchesError } from '../api/demo-branches.service';

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface BranchesState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'forbidden';
  items: Branch[];
  canManage: boolean;
  /** Subscription branch limit — null means unlimited/unknown. */
  branchLimit: number | null;
  refresh: () => void;
  create: (input: BranchInput) => Promise<Branch>;
  update: (id: string, patch: UpdateBranchRequest) => Promise<Branch>;
  setActive: (id: string, active: boolean) => Promise<Branch>;
  remove: (id: string) => Promise<void>;
}

/** Loads the permission-scoped branch directory for the active business. */
export function useBranches(): BranchesState {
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

  const service: BranchesService = useMemo(() => createBranchesService(actor), [actor]);
  const canManage = actor.permissions.includes('branch.manage');

  // Subscription branch limit: API mode reads the server-provided plan
  // summary on the membership; demo mode resolves the demo plan store —
  // the same source the subscription page uses.
  const branchLimit = useMemo<number | null>(() => {
    if (!businessId) return null;
    if (getServiceMode() === 'demo') {
      return findPlan(getDemoPlanId(businessId))?.maxBranches ?? null;
    }
    const membership = session.memberships.find((m) => m.businessId === businessId);
    return membership?.plan?.branchLimit ?? null;
  }, [session, businessId]);

  const [status, setStatus] = useState<BranchesState['status']>('idle');
  const [items, setItems] = useState<Branch[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  const canRead =
    actor.permissions.includes('branch.manage') ||
    actor.permissions.includes('branch.operations') ||
    actor.permissions.includes('employees.manage');

  useEffect(() => {
    if (!businessId || !canRead) {
      setStatus(canRead ? 'idle' : 'forbidden');
      setItems([]);
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    service
      .list(businessId)
      .then((list) => {
        if (seq.current !== current) return;
        setItems(list);
        setStatus('ready');
      })
      .catch((err) => {
        if (seq.current !== current) return;
        setStatus(
          err instanceof DemoBranchesError && err.code === 'FORBIDDEN' ? 'forbidden' : 'error',
        );
      });
  }, [service, businessId, canRead, reloadToken]);

  const mutate = useCallback(
    async (fn: (s: BranchesService) => Promise<Branch>) => {
      if (!businessId) throw new DemoBranchesError('No active business', 'FORBIDDEN');
      const record = await fn(service);
      refresh();
      return record;
    },
    [service, businessId, refresh],
  );

  const mutateVoid = useCallback(
    async (fn: (s: BranchesService) => Promise<void>) => {
      if (!businessId) throw new DemoBranchesError('No active business', 'FORBIDDEN');
      await fn(service);
      refresh();
    },
    [service, businessId, refresh],
  );

  const create = useCallback(
    (input: BranchInput) => mutate((s) => s.create(businessId!, input)),
    [mutate, businessId],
  );
  const update = useCallback(
    (id: string, patch: UpdateBranchRequest) => mutate((s) => s.update(businessId!, id, patch)),
    [mutate, businessId],
  );
  const setActive = useCallback(
    (id: string, active: boolean) => mutate((s) => s.setActive(businessId!, id, active)),
    [mutate, businessId],
  );
  const remove = useCallback(
    (id: string) => mutateVoid((s) => s.remove(businessId!, id)),
    [mutateVoid, businessId],
  );

  return {
    status,
    items,
    canManage,
    branchLimit,
    refresh,
    create,
    update,
    setActive,
    remove,
  };
}

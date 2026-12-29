import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createEmployeesService } from '../../../lib/service-factories';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { EmployeesService } from '../api/employees.types';
import type {
  EmployeeInput,
  EmployeeListFilter,
  EmployeeRecord,
  EmployeeUpdate,
} from '../api/employees.types';
import { DemoEmployeesError } from '../api/demo-employees.service';

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface EmployeesState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'forbidden';
  items: EmployeeRecord[];
  canManage: boolean;
  refresh: () => void;
  create: (input: EmployeeInput) => Promise<EmployeeRecord>;
  invite: (input: EmployeeInput & { email: string }) => Promise<EmployeeRecord>;
  update: (id: string, patch: EmployeeUpdate) => Promise<EmployeeRecord>;
  setStatus: (id: string, status: 'active' | 'deactivated') => Promise<EmployeeRecord>;
  resendInvitation: (id: string) => Promise<void>;
  revokeInvitation: (id: string) => Promise<void>;
}

/** Loads the permission-scoped employee directory for the active business. */
export function useEmployees(filter: EmployeeListFilter): EmployeesState {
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

  const service: EmployeesService = useMemo(() => createEmployeesService(actor), [actor]);
  const canManage = actor.permissions.includes('employees.manage');

  const [status, setStatus] = useState<EmployeesState['status']>('idle');
  const [items, setItems] = useState<EmployeeRecord[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  // Re-load whenever the filter identity changes (caller memoizes).
  const filterKey = JSON.stringify(filter);

  useEffect(() => {
    if (!businessId || !canManage) {
      setStatus(canManage ? 'idle' : 'forbidden');
      setItems([]);
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    service
      .list(businessId, JSON.parse(filterKey) as EmployeeListFilter)
      .then((list) => {
        if (seq.current !== current) return;
        setItems(list);
        setStatus('ready');
      })
      .catch((err) => {
        if (seq.current !== current) return;
        setStatus(
          err instanceof DemoEmployeesError && err.code === 'FORBIDDEN' ? 'forbidden' : 'error',
        );
      });
  }, [service, businessId, canManage, filterKey, reloadToken]);

  const mutate = useCallback(
    async (fn: (s: EmployeesService) => Promise<EmployeeRecord>) => {
      if (!businessId) throw new DemoEmployeesError('No active business', 'FORBIDDEN');
      const record = await fn(service);
      refresh();
      return record;
    },
    [service, businessId, refresh],
  );

  const mutateVoid = useCallback(
    async (fn: (s: EmployeesService) => Promise<void>) => {
      if (!businessId) throw new DemoEmployeesError('No active business', 'FORBIDDEN');
      await fn(service);
      refresh();
    },
    [service, businessId, refresh],
  );

  const create = useCallback(
    (input: EmployeeInput) => mutate((s) => s.create(businessId!, input)),
    [mutate, businessId],
  );
  const invite = useCallback(
    (input: EmployeeInput & { email: string }) => mutate((s) => s.invite(businessId!, input)),
    [mutate, businessId],
  );
  const update = useCallback(
    (id: string, patch: EmployeeUpdate) => mutate((s) => s.update(businessId!, id, patch)),
    [mutate, businessId],
  );
  const setStatusFn = useCallback(
    (id: string, status: 'active' | 'deactivated') =>
      mutate((s) => s.setStatus(businessId!, id, status)),
    [mutate, businessId],
  );
  const resendInvitation = useCallback(
    (id: string) => mutateVoid((s) => s.resendInvitation(businessId!, id)),
    [mutateVoid, businessId],
  );
  const revokeInvitation = useCallback(
    (id: string) => mutateVoid((s) => s.revokeInvitation(businessId!, id)),
    [mutateVoid, businessId],
  );

  return {
    status,
    items,
    canManage,
    refresh,
    create,
    invite,
    update,
    setStatus: setStatusFn,
    resendInvitation,
    revokeInvitation,
  };
}

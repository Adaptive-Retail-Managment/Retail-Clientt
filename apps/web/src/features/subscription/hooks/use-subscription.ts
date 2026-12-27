import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createSubscriptionService } from '../../../lib/service-factories';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type {
  BusinessSubscription,
  PaymentAttempt,
  PendingPlanChange,
  SubscriptionService,
  SubscriptionSnapshot,
} from '../api/subscription.types';
import type { BillingCycle } from '../api/subscription-plans';
import { DemoSubscriptionError } from '../api/demo-subscription.service';

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface SubscriptionState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'forbidden';
  snapshot: SubscriptionSnapshot | null;
  canManage: boolean;
  refresh: () => void;
  initiatePayment: (planId: string, cycle: BillingCycle) => Promise<PaymentAttempt>;
  confirmPayment: (attemptId: string) => Promise<PaymentAttempt>;
  cancelAttempt: (attemptId: string) => Promise<PaymentAttempt>;
  setCancelAtPeriodEnd: (cancel: boolean) => Promise<BusinessSubscription>;
  schedulePlanChange: (planCode: string) => Promise<PendingPlanChange>;
  cancelPlanChange: () => Promise<void>;
  /** DEMO ONLY: resolve the simulated Chapa checkout (undefined in API mode). */
  simulateCheckoutOutcome?: (
    attemptId: string,
    outcome: 'success' | 'failed' | 'cancelled',
  ) => Promise<PaymentAttempt>;
}

/** Owner-only subscription snapshot + billing actions. */
export function useSubscription(): SubscriptionState {
  const { session, refreshSession } = useSession();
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

  const service: SubscriptionService = useMemo(() => createSubscriptionService(actor), [actor]);
  const canManage = actor.permissions.includes('subscription.manage');

  const [status, setStatus] = useState<SubscriptionState['status']>('idle');
  const [snapshot, setSnapshot] = useState<SubscriptionSnapshot | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId || !canManage) {
      setStatus(canManage ? 'idle' : 'forbidden');
      setSnapshot(null);
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    service
      .getSnapshot(businessId)
      .then((snap) => {
        if (seq.current !== current) return;
        setSnapshot(snap);
        setStatus('ready');
      })
      .catch((err) => {
        if (seq.current !== current) return;
        setStatus(
          err instanceof DemoSubscriptionError && err.code === 'FORBIDDEN' ? 'forbidden' : 'error',
        );
      });
  }, [service, businessId, canManage, reloadToken]);

  const act = useCallback(
    async <T>(fn: (s: SubscriptionService) => Promise<T>): Promise<T> => {
      if (!businessId) throw new DemoSubscriptionError('No active business', 'FORBIDDEN');
      const result = await fn(service);
      refresh();
      // Plan/entitlement changes (activation, downgrade, cancel) live in the
      // session memberships too — refresh so nav/topbar gates update without
      // a full reload.
      void refreshSession();
      return result;
    },
    [service, businessId, refresh, refreshSession],
  );

  const initiatePayment = useCallback(
    (planId: string, cycle: BillingCycle) =>
      act((s) =>
        s.initiatePayment(businessId!, planId, cycle, {
          // Demo-mode mirror input only — API mode ignores it (the server
          // resolves the discount from real qualifying businesses).
          eligibleBusinesses: session.memberships.length,
        }),
      ),
    [act, businessId, session.memberships.length],
  );
  const confirmPayment = useCallback(
    (attemptId: string) => act((s) => s.confirmPayment(businessId!, attemptId)),
    [act, businessId],
  );
  const cancelAttempt = useCallback(
    (attemptId: string) => act((s) => s.cancelAttempt(businessId!, attemptId)),
    [act, businessId],
  );
  const setCancelAtPeriodEnd = useCallback(
    (cancel: boolean) => act((s) => s.setCancelAtPeriodEnd(businessId!, cancel)),
    [act, businessId],
  );
  const schedulePlanChange = useCallback(
    (planCode: string) => act((s) => s.schedulePlanChange(businessId!, planCode)),
    [act, businessId],
  );
  const cancelPlanChange = useCallback(
    () => act((s) => s.cancelPlanChange(businessId!)),
    [act, businessId],
  );
  const simulateCheckoutOutcome = service.simulateCheckoutOutcome
    ? (attemptId: string, outcome: 'success' | 'failed' | 'cancelled') =>
        act((s) => s.simulateCheckoutOutcome!(businessId!, attemptId, outcome))
    : undefined;

  return {
    status,
    snapshot,
    canManage,
    refresh,
    initiatePayment,
    confirmPayment,
    cancelAttempt,
    setCancelAtPeriodEnd,
    schedulePlanChange,
    cancelPlanChange,
    simulateCheckoutOutcome,
  };
}

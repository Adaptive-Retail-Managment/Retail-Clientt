import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createAiInsightsService } from '../../../lib/service-factories';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { AiInsightsService } from '../api/ai-insights.types';
import type { InsightsOverview, ProductInsight, Recommendation } from '../api/ai-insights.types';
import { DemoAiInsightsError } from '../api/demo-ai-insights.service';

const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface AiInsightsState {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'forbidden';
  overview: InsightsOverview | null;
  insights: ProductInsight[];
  recommendations: Recommendation[];
  canView: boolean;
  refresh: () => void;
  decide: (id: string, decision: 'approved' | 'dismissed') => Promise<Recommendation>;
}

/** Loads forecasts + advisory recommendations for the active business. */
export function useAiInsights(): AiInsightsState {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const branchId = workspace.activeBranchId;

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

  const service: AiInsightsService = useMemo(() => createAiInsightsService(actor), [actor]);
  const canView = actor.permissions.includes('ai.insights');

  const [status, setStatus] = useState<AiInsightsState['status']>('idle');
  const [overview, setOverview] = useState<InsightsOverview | null>(null);
  const [insights, setInsights] = useState<ProductInsight[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId || !canView) {
      setStatus(canView ? 'idle' : 'forbidden');
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    Promise.all([
      service.overview(businessId, branchId),
      service.insights(businessId, branchId),
      service.recommendations(businessId, branchId),
    ])
      .then(([ov, ins, recs]) => {
        if (seq.current !== current) return;
        setOverview(ov);
        setInsights(ins);
        setRecommendations(recs);
        setStatus('ready');
      })
      .catch((err) => {
        if (seq.current !== current) return;
        setStatus(
          err instanceof DemoAiInsightsError && err.code === 'FORBIDDEN' ? 'forbidden' : 'error',
        );
      });
  }, [service, businessId, branchId, canView, reloadToken]);

  const decide = useCallback(
    async (id: string, decision: 'approved' | 'dismissed') => {
      if (!businessId) throw new DemoAiInsightsError('No active business', 'FORBIDDEN');
      const rec = await service.decide(businessId, id, decision);
      setRecommendations((prev) => prev.map((r) => (r.id === id ? rec : r)));
      refresh();
      return rec;
    },
    [service, businessId, refresh],
  );

  return { status, overview, insights, recommendations, canView, refresh, decide };
}

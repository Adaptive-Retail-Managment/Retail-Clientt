import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { apiRequestOrThrow } from '../../../lib/api-client';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Button, EmptyState } from '../../../components/ui';

interface Overview {
  salesSummary: {
    totalSales: number;
    totalRevenue: number;
    uniqueProducts: number;
    currency: string;
  };
  topProducts: { productName: string; quantity: number }[];
}

export function LiveAiSummary() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const { activeBusinessId: businessId, activeBranchId: branchId } = workspace;
  const canView = can('ai.insights');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [generation, setGeneration] = useState<'idle' | 'loading' | 'error'>('idle');
  const [reload, setReload] = useState(0);
  const requestSequence = useRef(0);
  const path = businessId ? `/api/v1/businesses/${encodeURIComponent(businessId)}/ai` : '';

  useEffect(() => {
    let cancelled = false;
    requestSequence.current++;
    setOverview(null);
    setSummary(null);
    setGeneration('idle');
    setStatus('loading');
    if (path && branchId && canView) {
      void apiRequestOrThrow<Overview>(`${path}/overview?branchId=${encodeURIComponent(branchId)}`)
        .then((data) => {
          if (cancelled) return;
          if (!data) throw new Error('Empty overview');
          setOverview(data);
          setStatus('ready');
        })
        .catch(() => {
          if (!cancelled) setStatus('error');
        });
    }
    return () => {
      cancelled = true;
    };
  }, [path, branchId, canView, reload]);

  const generate = async () => {
    if (!path || !branchId) return;
    const sequence = ++requestSequence.current;
    setGeneration('loading');
    setSummary(null);
    try {
      const result = await apiRequestOrThrow<{ text: string }>(`${path}/insights/ai-summary`, {
        method: 'POST',
        body: { branchId },
      });
      if (!result?.text) throw new Error('Empty summary');
      if (sequence !== requestSequence.current) return;
      setSummary(result.text);
      setGeneration('idle');
    } catch {
      if (sequence === requestSequence.current) setGeneration('error');
    }
  };

  return (
    <main className="ai-insights-page">
      <header className="page-header">
        <h1>{t('ai.title')}</h1>
      </header>
      {!canView ? (
        <EmptyState title={t('ai.forbidden.title')} description={t('ai.forbidden.sub')} />
      ) : !businessId || !branchId ? (
        <p>{t('ai.live.selectBranch')}</p>
      ) : status === 'loading' ? (
        <p role="status">{t('ai.loading')}</p>
      ) : status === 'error' ? (
        <div role="alert">
          <p>{t('ai.error.generic')}</p>
          <Button variant="secondary" onClick={() => setReload((n) => n + 1)}>
            {t('reports.filters.refresh')}
          </Button>
        </div>
      ) : overview ? (
        <>
          <section className="ai-section">
            <h2>{t('ai.live.title')}</h2>
            <p>{t('ai.live.description')}</p>
            <dl className="detail-list">
              <div>
                <dt>{t('ai.live.sales')}</dt>
                <dd>{overview.salesSummary.totalSales}</dd>
              </div>
              <div>
                <dt>{t('ai.live.revenue')}</dt>
                <dd>
                  {overview.salesSummary.totalRevenue.toLocaleString()}{' '}
                  {overview.salesSummary.currency}
                </dd>
              </div>
              <div>
                <dt>{t('ai.live.products')}</dt>
                <dd>{overview.salesSummary.uniqueProducts}</dd>
              </div>
            </dl>
          </section>
          <section className="ai-section">
            <h2>{t('ai.live.summary')}</h2>
            <p>{t('ai.live.disclosure')}</p>
            <Button
              variant="primary"
              loading={generation === 'loading'}
              onClick={() => void generate()}
            >
              {t('ai.live.generate')}
            </Button>
            {generation === 'error' ? <p role="alert">{t('ai.live.error')}</p> : null}
            {summary ? (
              <p role="status" style={{ whiteSpace: 'pre-wrap' }}>
                {summary}
              </p>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}

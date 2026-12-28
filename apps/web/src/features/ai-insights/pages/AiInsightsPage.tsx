import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  Badge,
  Button,
  EmptyState,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useAiInsights } from '../hooks/use-ai-insights';
import type { RecommendationKind } from '../api/ai-insights.types';
import { DemoAiInsightsError } from '../api/demo-ai-insights.service';
import { ContextualHelp } from '../../help/components/ContextualHelp';
import '../ai-insights.css';
import { getServiceMode } from '../../../lib/service-mode';
import { LiveAiSummary } from '../components/LiveAiSummary';

const KIND_TONE: Record<RecommendationKind, 'warning' | 'info' | 'danger' | 'neutral'> = {
  replenish: 'warning',
  overstock: 'info',
  slow_moving: 'neutral',
  expiry_risk: 'danger',
};

const CONFIDENCE_TONE = {
  low: 'neutral',
  medium: 'info',
  high: 'success',
} as const;

const FORECASTABLE_MIN = 14;

/**
 * AI Insights — advisory decision support over real sales/stock history.
 * Forecasts use a deterministic least-squares engine; every recommendation
 * explains itself and requires an explicit human decision. Nothing here
 * creates purchases, moves stock or changes prices.
 */
export function AiInsightsPage() {
  const mode = getServiceMode();
  if (mode === 'api' || mode === 'demo-api') return <LiveAiSummary />;
  return <DemoAiInsightsPage />;
}

function DemoAiInsightsPage() {
  const { t } = useTranslation();
  const { push } = useToast();
  const { status, overview, insights, recommendations, canView, refresh, decide } = useAiInsights();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<'all' | RecommendationKind>('all');

  const visible = useMemo(
    () =>
      kindFilter === 'all' ? recommendations : recommendations.filter((r) => r.kind === kindFilter),
    [recommendations, kindFilter],
  );

  const forecastable = useMemo(
    () =>
      insights
        .filter((i) => i.forecast.status === 'ok')
        .sort((a, b) => b.forecast.totalForecast - a.forecast.totalForecast)
        .slice(0, 8),
    [insights],
  );

  const decideRec = async (id: string, decision: 'approved' | 'dismissed') => {
    setBusyId(id);
    try {
      await decide(id, decision);
      push(
        t(decision === 'approved' ? 'ai.toast.approved' : 'ai.toast.dismissed'),
        decision === 'approved' ? 'success' : 'info',
      );
    } catch (err) {
      push(
        err instanceof DemoAiInsightsError && err.code === 'FORBIDDEN'
          ? t('ai.error.forbidden')
          : t('ai.error.generic'),
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = recommendations.filter((r) => r.status === 'pending').length;

  return (
    <main className="ai-insights-page">
      <header className="page-header" data-tour="ai-header">
        <div>
          <h1>
            {t('ai.title')}
            <ContextualHelp termId="aiInsights" />
          </h1>
          <p className="page-header__sub">{t('ai.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Button variant="ghost" onClick={refresh}>
            {t('reports.filters.refresh')}
          </Button>
        </div>
      </header>

      {!canView ? (
        <EmptyState title={t('ai.forbidden.title')} description={t('ai.forbidden.sub')} />
      ) : status === 'idle' || status === 'loading' ? (
        <div className="ai-state" aria-busy="true">
          <Spinner label={t('ai.loading')} />
        </div>
      ) : status === 'error' ? (
        <EmptyState title={t('ai.error.generic')} />
      ) : (
        <>
          {overview?.limitedHistory ? (
            <div className="ai-notice" role="note">
              <strong>{t('ai.limitedHistory.title')}</strong>
              <p>{t('ai.limitedHistory.body')}</p>
            </div>
          ) : null}

          <section className="ai-stats" aria-label={t('ai.overview.title')}>
            <div className="ui-card ai-stat">
              <span className="ai-stat__label">{t('ai.stat.products')}</span>
              <strong className="ai-stat__value">{overview?.productsAnalyzed ?? 0}</strong>
            </div>
            <div className="ui-card ai-stat">
              <span className="ai-stat__label">{t('ai.stat.forecastable')}</span>
              <strong className="ai-stat__value">{overview?.productsForecastable ?? 0}</strong>
            </div>
            <div className="ui-card ai-stat">
              <span className="ai-stat__label">{t('ai.stat.pending')}</span>
              <strong className="ai-stat__value">{pendingCount}</strong>
            </div>
            <div className="ui-card ai-stat">
              <span className="ai-stat__label">{t('ai.stat.history')}</span>
              <strong className="ai-stat__value">
                {overview && overview.productsAnalyzed > 0
                  ? t('ai.stat.historyDays', { days: FORECASTABLE_MIN })
                  : '—'}
              </strong>
            </div>
          </section>

          <section className="ai-section">
            <h2>{t('ai.recs.title')}</h2>
            <p className="ai-section__sub">{t('ai.recs.sub')}</p>
            <div className="ai-filters" role="group" aria-label={t('ai.recs.filter')}>
              {(['all', 'replenish', 'overstock', 'slow_moving', 'expiry_risk'] as const).map(
                (k) => (
                  <button
                    key={k}
                    type="button"
                    className={kindFilter === k ? 'is-active' : ''}
                    onClick={() => setKindFilter(k)}
                  >
                    {t(`ai.kind.${k}` as TranslationKey)}
                  </button>
                ),
              )}
            </div>
            {visible.length === 0 ? (
              <EmptyState title={t('ai.recs.empty')} />
            ) : (
              <ul className="ai-rec-list">
                {visible.map((r) => (
                  <li key={r.id} className={`ai-rec ai-rec--${r.status}`}>
                    <div className="ai-rec__head">
                      <Badge tone={KIND_TONE[r.kind]}>
                        {t(`ai.kind.${r.kind}` as TranslationKey)}
                      </Badge>
                      {r.confidence ? (
                        <Badge tone={CONFIDENCE_TONE[r.confidence]}>
                          {t(`ai.confidence.${r.confidence}` as TranslationKey)}
                        </Badge>
                      ) : null}
                      {r.status !== 'pending' ? (
                        <Badge tone={r.status === 'approved' ? 'success' : 'neutral'}>
                          {t(`ai.status.${r.status}` as TranslationKey)}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="ai-rec__main">
                      <strong>{r.productName}</strong>
                      <span className="ai-rec__meta">
                        {r.productSku} · {t('ai.rec.branch', { branch: r.branchId })}
                        {r.suggestedQty !== undefined
                          ? ` · ${t('ai.rec.suggested', { qty: r.suggestedQty })}`
                          : ''}
                      </span>
                      <p className="ai-rec__why">
                        {t(r.explanationKey as TranslationKey, r.explanationParams)}
                      </p>
                    </div>
                    {r.status === 'pending' ? (
                      <div className="ai-rec__actions">
                        <Button
                          variant="secondary"
                          disabled={busyId === r.id}
                          onClick={() => void decideRec(r.id, 'dismissed')}
                        >
                          {t('ai.actions.dismiss')}
                        </Button>
                        <Button
                          disabled={busyId === r.id}
                          onClick={() => void decideRec(r.id, 'approved')}
                        >
                          {t('ai.actions.approve')}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="ai-disclaimer">{t('ai.disclaimer')}</p>
          </section>

          <section className="ai-section">
            <h2>{t('ai.forecast.title')}</h2>
            <p className="ai-section__sub">{t('ai.forecast.sub')}</p>
            {forecastable.length === 0 ? (
              <EmptyState title={t('ai.forecast.empty')} />
            ) : (
              <div className="ui-card ai-table-wrap">
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('ai.col.product')}</TH>
                      <TH>{t('ai.col.available')}</TH>
                      <TH>{t('ai.col.sold30')}</TH>
                      <TH>{t('ai.col.forecast14')}</TH>
                      <TH>{t('ai.col.interval')}</TH>
                      <TH>{t('ai.col.confidence')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {forecastable.map((i) => {
                      const total = i.forecast.totalForecast;
                      const lo = i.forecast.points.reduce((a, p) => a + p.lower, 0);
                      const hi = i.forecast.points.reduce((a, p) => a + p.upper, 0);
                      return (
                        <TR key={`${i.productId}|${i.variantId ?? '-'}|${i.branchId}`}>
                          <TD>
                            <strong>{i.productName}</strong>
                            <span className="ai-rec__meta">{i.productSku}</span>
                          </TD>
                          <TD>{i.available}</TD>
                          <TD>{i.soldLast30d}</TD>
                          <TD>
                            {Math.round(total)}{' '}
                            <span className="ai-rec__meta">{t('ai.forecast.horizon')}</span>
                          </TD>
                          <TD>
                            {Math.round(lo)}–{Math.round(hi)}
                          </TD>
                          <TD>
                            <Badge tone={CONFIDENCE_TONE[i.forecast.confidence ?? 'low']}>
                              {t(
                                `ai.confidence.${i.forecast.confidence ?? 'low'}` as TranslationKey,
                              )}
                            </Badge>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

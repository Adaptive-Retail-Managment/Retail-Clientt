import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import {
  Badge,
  EmptyState,
  Spinner,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
} from '../../../components/ui';
import { useAiInsights } from '../../ai-insights/hooks/use-ai-insights';
import { LiveAiSummary } from '../../ai-insights/components/LiveAiSummary';
import type { ProductInsight, RecommendationKind } from '../../ai-insights/api/ai-insights.types';
import { getServiceMode } from '../../../lib/service-mode';
import { KpiCard, ReportSection, num } from '../components/report-ui';
import { usePlanAllows } from '../hooks/use-plan-allows';
import { ReportViewerDialog } from './viewer-shell';
import '../../ai-insights/ai-insights.css';

const AI_FEATURE = 'subscription.feature.aiInsights';

const KIND_TONE: Record<RecommendationKind, 'warning' | 'info' | 'danger' | 'neutral'> = {
  replenish: 'warning',
  overstock: 'info',
  slow_moving: 'neutral',
  expiry_risk: 'danger',
};

const CONFIDENCE_TONE = { low: 'neutral', medium: 'info', high: 'success' } as const;

/** Where a human goes to act on a recommendation — the viewer never acts. */
const KIND_MODULE: Record<RecommendationKind, string> = {
  replenish: '/app/purchasing/orders',
  overstock: '/app/products-inventory/stock',
  slow_moving: '/app/products-inventory/catalogue',
  expiry_risk: '/app/products-inventory/expiry',
};

function recKindLabel(t: (k: TranslationKey) => string, kind: string): string {
  const key = `ai.kind.${kind}` as TranslationKey;
  const label = t(key);
  return label === key ? kind.replace(/_/g, ' ') : label;
}

function LockedPanel() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  return (
    <div className="ai-notice" role="note">
      <strong>{t('reports.ai.planLocked.title')}</strong>
      <p>{t('reports.ai.planLocked.body')}</p>
      {can('subscription.manage') ? (
        <p>
          <Link to="/app/settings/subscription" className="btn btn--primary">
            {t('reports.ai.planLocked.upgrade')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

interface IntelItem {
  key: string;
  productName: string;
  productSku: string;
  detail: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}

/**
 * AI Insights & Forecasting Action Viewer — Growth/Business only.
 * Demand forecasts come from the deterministic least-squares engine over
 * real sales history; recommendations are advisory and link out to the
 * owning module. In API mode the OpenAI summary (LiveAiSummary) is shown
 * on top — OpenAI explains verified figures, it never invents them.
 */
export function AiInsightsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const allowed = usePlanAllows([AI_FEATURE]);
  return (
    <ReportViewerDialog
      open={open}
      onClose={onClose}
      titleKey="reports.viewer.ai.title"
      descriptionKey="reports.viewer.ai.desc"
    >
      {allowed ? <AiInsightsBody /> : <LockedPanel />}
    </ReportViewerDialog>
  );
}

function AiInsightsBody() {
  const { t, locale } = useTranslation();
  const state = useAiInsights();
  const isApi = getServiceMode() !== 'demo';

  const forecastable = useMemo(
    () =>
      state.insights
        .filter((i) => i.forecast.status === 'ok')
        .sort((a, b) => b.forecast.totalForecast - a.forecast.totalForecast),
    [state.insights],
  );
  const insufficient = useMemo(
    () => state.insights.filter((i) => i.forecast.status === 'insufficient_data'),
    [state.insights],
  );

  // Calculated business-intelligence signals — derived only from verified
  // forecast + stock figures, labelled 'calculated' (never 'predicted').
  const intel = useMemo<IntelItem[]>(() => {
    const items: IntelItem[] = [];
    for (const i of state.insights) {
      const f = i.forecast;
      if (f.status !== 'ok') continue;
      const dailyForecast = f.totalForecast / f.horizonDays;
      const dailySold = i.soldLast30d / 30;
      if (dailySold > 0 && dailyForecast > dailySold * 1.25) {
        items.push({
          key: `up|${i.productId}|${i.variantId ?? ''}|${i.branchId}`,
          productName: i.productName,
          productSku: i.productSku,
          detail: t('reports.ai.intel.rising', {
            sold: Math.round(dailySold * 10) / 10,
            forecast: Math.round(dailyForecast * 10) / 10,
          }),
          tone: 'info',
        });
      }
      if (i.available > 0 && f.totalForecast > i.available) {
        items.push({
          key: `short|${i.productId}|${i.variantId ?? ''}|${i.branchId}`,
          productName: i.productName,
          productSku: i.productSku,
          detail: t('reports.ai.intel.shortage', {
            available: i.available,
            forecast: Math.round(f.totalForecast),
          }),
          tone: 'warning',
        });
      }
    }
    return items.slice(0, 20);
  }, [state.insights, t]);

  const horizonDays = forecastable[0]?.forecast.horizonDays ?? 14;
  const maxObs = Math.max(0, ...state.insights.map((i) => i.forecast.observations));

  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <div className="report-state" aria-busy="true">
        <Spinner label={t('ai.loading')} />
      </div>
    );
  }
  if (state.status === 'forbidden' || !state.canView) {
    return <EmptyState title={t('ai.forbidden.title')} description={t('ai.forbidden.sub')} />;
  }
  if (state.status === 'error') {
    return <EmptyState title={t('ai.error.generic')} />;
  }

  return (
    <div className="reports-page">
      {isApi ? <LiveAiSummary /> : null}

      <div className="report-kpi-grid">
        <KpiCard
          labelKey="ai.stat.products"
          value={num(state.overview?.productsAnalyzed ?? 0, locale)}
        />
        <KpiCard
          labelKey="ai.stat.forecastable"
          value={num(state.overview?.productsForecastable ?? 0, locale)}
        />
        <KpiCard
          labelKey="ai.stat.pending"
          value={num(state.overview?.pendingRecommendations ?? 0, locale)}
        />
      </div>

      {state.overview?.limitedHistory ? (
        <div className="ai-notice" role="note">
          <strong>{t('ai.limitedHistory.title')}</strong>
          <p>{t('ai.limitedHistory.body')}</p>
        </div>
      ) : null}

      <ReportSection titleKey="reports.ai.meta.title">
        <dl className="detail-list ri-meta">
          <div>
            <dt>{t('reports.ai.meta.period')}</dt>
            <dd>{t('reports.ai.horizonDays', { days: horizonDays })}</dd>
          </div>
          <div>
            <dt>{t('reports.ai.meta.history')}</dt>
            <dd>
              {maxObs > 0
                ? t('reports.ai.historyDays', { days: Math.min(maxObs, 84) })
                : t('reports.ai.unavailable')}
            </dd>
          </div>
          <div>
            <dt>{t('reports.ai.meta.method')}</dt>
            <dd>
              <Badge tone="info">{t('reports.ai.kind.calculated')}</Badge> least-squares daily
              regression
            </dd>
          </div>
          <div>
            <dt>{t('reports.ai.kind.actual')}</dt>
            <dd>{t('reports.ai.meta.actualNote')}</dd>
          </div>
        </dl>
        <p className="report-note">
          <strong>{t('reports.ai.meta.assumptions')}:</strong> {t('reports.ai.assumptionsBody')}
        </p>
        <p className="report-note">
          <strong>{t('reports.ai.meta.limitations')}:</strong> {t('reports.ai.limitationsBody')}
        </p>
        <p className="report-note">{t('reports.ai.insufficientNote')}</p>
      </ReportSection>

      <ReportSection titleKey="reports.ai.demandIntel" subtitleKey="reports.ai.demandIntelSub">
        {forecastable.length === 0 ? (
          <EmptyState
            title={t('reports.ai.unavailable')}
            description={t('reports.ai.unavailableBody')}
          />
        ) : (
          <div className="mm-scroll-table" data-tour="ai-forecast">
            <Table>
              <THead>
                <TR>
                  <TH>{t('ai.col.product')}</TH>
                  <TH>
                    <Badge tone="success">{t('reports.ai.kind.actual')}</Badge>
                  </TH>
                  <TH>
                    <Badge tone="success">{t('reports.ai.kind.actual')}</Badge>
                  </TH>
                  <TH>
                    <Badge tone="info">{t('reports.ai.kind.predicted')}</Badge>
                  </TH>
                  <TH>{t('ai.col.interval')}</TH>
                  <TH>{t('ai.col.confidence')}</TH>
                </TR>
              </THead>
              <TBody>
                {forecastable.map((i: ProductInsight) => {
                  const f = i.forecast;
                  const lo = f.points.reduce((a, p) => a + p.lower, 0);
                  const hi = f.points.reduce((a, p) => a + p.upper, 0);
                  return (
                    <TR key={`${i.productId}|${i.variantId ?? ''}|${i.branchId}`}>
                      <TD>
                        <strong>{i.productName}</strong>
                        <span className="ai-rec__meta">
                          {' '}
                          {i.productSku} · {i.branchId}
                        </span>
                      </TD>
                      <TD>{num(i.available, locale)}</TD>
                      <TD>{num(i.soldLast30d, locale)}</TD>
                      <TD>
                        <strong>{num(Math.round(f.totalForecast), locale)}</strong>{' '}
                        <span className="ai-rec__meta">{t('ai.forecast.horizon')}</span>
                      </TD>
                      <TD>
                        {num(Math.round(lo), locale)}–{num(Math.round(hi), locale)}
                      </TD>
                      <TD>
                        <Badge tone={CONFIDENCE_TONE[f.confidence ?? 'low']}>
                          {t(`ai.confidence.${f.confidence ?? 'low'}` as TranslationKey)}
                        </Badge>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
        )}
        {insufficient.length > 0 ? (
          <p className="report-note">
            {t('reports.ai.insufficientCount', { count: insufficient.length })}
          </p>
        ) : null}
      </ReportSection>

      <ReportSection
        titleKey="reports.ai.inventoryIntel"
        subtitleKey="reports.ai.inventoryIntelSub"
      >
        {state.recommendations.length === 0 ? (
          <p className="report-note">{t('ai.recs.empty')}</p>
        ) : (
          <ul className="ai-rec-list">
            {state.recommendations.map((r) => (
              <li key={r.id} className={`ai-rec ai-rec--${r.status}`}>
                <div className="ai-rec__head">
                  <Badge tone={KIND_TONE[r.kind]}>{recKindLabel(t, r.kind)}</Badge>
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
                <div className="ai-rec__actions">
                  <Link to={KIND_MODULE[r.kind]} className="btn btn--secondary">
                    {t('reports.module.open')}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="ai-disclaimer">{t('ai.disclaimer')}</p>
      </ReportSection>

      <ReportSection titleKey="reports.ai.businessIntel" subtitleKey="reports.ai.businessIntelSub">
        {intel.length === 0 ? (
          <p className="report-note">{t('reports.ai.noSignals')}</p>
        ) : (
          <ul className="ai-rec-list">
            {intel.map((i) => (
              <li key={i.key} className="ai-rec">
                <div className="ai-rec__head">
                  <Badge tone="info">{t('reports.ai.kind.calculated')}</Badge>
                </div>
                <div className="ai-rec__main">
                  <strong>{i.productName}</strong>
                  <span className="ai-rec__meta">{i.productSku}</span>
                  <p className="ai-rec__why">{i.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </ReportSection>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, Brain, Lock, Package, Wallet } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { EmptyState } from '../../../components/ui';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { usePlanAllows } from '../hooks/use-plan-allows';
import { SalesReportsViewer } from '../viewers/SalesReportsViewer';
import { InventoryReportsViewer } from '../viewers/InventoryReportsViewer';
import { FinancialReportsViewer } from '../viewers/FinancialReportsViewer';
import { AiInsightsViewer } from '../viewers/AiInsightsViewer';
import '../reports.css';
import '../../money-management/money-management.css';

type ViewerId = 'sales' | 'inventory' | 'financial' | 'ai';

/** Legacy sub-route names → the viewer that now hosts that report. */
const VIEWER_PARAM: Record<string, ViewerId> = {
  sales: 'sales',
  overview: 'sales',
  products: 'sales',
  branches: 'sales',
  inventory: 'inventory',
  activity: 'inventory',
  financial: 'financial',
  'profit-loss': 'financial',
  ai: 'ai',
  forecasts: 'ai',
  recommendations: 'ai',
};

const AI_FEATURE = 'subscription.feature.aiInsights';

const CARDS: {
  id: ViewerId;
  icon: typeof BarChart3;
  titleKey: TranslationKey;
  descKey: TranslationKey;
}[] = [
  {
    id: 'sales',
    icon: BarChart3,
    titleKey: 'reports.cards.sales.title',
    descKey: 'reports.cards.sales.desc',
  },
  {
    id: 'inventory',
    icon: Package,
    titleKey: 'reports.cards.inventory.title',
    descKey: 'reports.cards.inventory.desc',
  },
  {
    id: 'financial',
    icon: Wallet,
    titleKey: 'reports.cards.financial.title',
    descKey: 'reports.cards.financial.desc',
  },
  {
    id: 'ai',
    icon: Brain,
    titleKey: 'reports.cards.ai.title',
    descKey: 'reports.cards.ai.desc',
  },
];

/**
 * Reports & Intelligence module — exactly four cards in a 2×2 grid, each
 * opening a contextual Action Viewer in the shared workspace dialog.
 * Analysis only: every viewer reads existing services and never mutates
 * operational data.
 */
export function ReportsUnifiedPage() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const aiAllowed = usePlanAllows([AI_FEATURE]);
  const [params, setParams] = useSearchParams();

  const requested = VIEWER_PARAM[params.get('viewer') ?? ''] ?? null;
  const [active, setActive] = useState<ViewerId | null>(requested);

  // Deep links (/app/reports?viewer=sales, legacy sub-route redirects) open
  // the matching viewer; closing clears the param so refresh stays closed.
  useEffect(() => {
    if (requested) setActive(requested);
  }, [requested]);

  const close = () => {
    setActive(null);
    if (params.get('viewer')) setParams({}, { replace: true });
  };

  const canView = can('reports.view') || can('reports.branch') || can('ai.insights');

  if (!canView) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <h1>{t('reports.title')}</h1>
          </div>
        </header>
        <EmptyState title={t('reports.noPermission')} />
      </div>
    );
  }

  return (
    <div className="page-stack mm-home ri-home">
      <header className="page-header">
        <div>
          <h1>{t('reports.title')}</h1>
          <p className="page-header__sub">{t('reports.subtitle')}</p>
        </div>
      </header>

      <section className="mm-cards ri-cards" aria-label={t('reports.title')}>
        {CARDS.map((card) => {
          const Icon = card.icon;
          const locked = card.id === 'ai' && !aiAllowed;
          return (
            <button
              key={card.id}
              type="button"
              className={`mm-card ri-card${locked ? ' ri-card--locked' : ''}`}
              data-tour={`ri-card-${card.id}`}
              onClick={() => setActive(card.id)}
              aria-label={`${t(card.titleKey)} — ${t('reports.module.open')}`}
            >
              <div className="mm-card__head">
                <span className="mm-card__icon" aria-hidden="true">
                  <Icon size={24} strokeWidth={1.8} />
                </span>
                <div>
                  <div className="mm-card__title">{t(card.titleKey)}</div>
                  <div className="mm-card__desc">{t(card.descKey)}</div>
                </div>
                {locked ? (
                  <span className="ri-card__lock" title={t('reports.cards.lockedBody')}>
                    <Lock size={14} aria-hidden="true" />
                    <span>{t('reports.cards.locked')}</span>
                  </span>
                ) : null}
              </div>
              <div className="mm-card__actions">
                <span className="btn btn--secondary btn--sm">{t('reports.module.open')}</span>
              </div>
            </button>
          );
        })}
      </section>

      {active === 'sales' ? <SalesReportsViewer open onClose={close} /> : null}
      {active === 'inventory' ? <InventoryReportsViewer open onClose={close} /> : null}
      {active === 'financial' ? <FinancialReportsViewer open onClose={close} /> : null}
      {active === 'ai' ? <AiInsightsViewer open onClose={close} /> : null}
    </div>
  );
}

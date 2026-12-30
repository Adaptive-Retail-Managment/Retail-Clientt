import { useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Tabs } from '../../../components/ui';
import { StockPage } from './StockPage';
import { StocktakesPage } from './StocktakesPage';
import '../inventory.css';

type AdjustmentsTab = 'adjust' | 'count';

/**
 * Combined "Stock adjustments & counts" section — adjustment records and
 * stocktake sessions stay separate workflows behind tabs. `?tab=` selects
 * the workflow; adjustment entries post through the inventory ledger and
 * counts reconcile through the existing stocktake workflow.
 */
export function AdjustmentsCountsPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: AdjustmentsTab = searchParams.get('tab') === 'count' ? 'count' : 'adjust';

  const selectTab = (id: string) => {
    const next = new URLSearchParams();
    next.set('tab', id);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.adjustments.title')}</h1>
          <p className="page-header__sub">{t('inventory.adjustments.subtitle')}</p>
        </div>
      </header>

      <Tabs
        ariaLabel={t('inventory.adjustments.title')}
        active={tab}
        onChange={selectTab}
        tabs={[
          { id: 'adjust', label: t('inventory.adjustments.tab.adjust') },
          { id: 'count', label: t('inventory.adjustments.tab.count') },
        ]}
      />

      {tab === 'adjust' ? <StockPage /> : <StocktakesPage embedded />}
    </div>
  );
}

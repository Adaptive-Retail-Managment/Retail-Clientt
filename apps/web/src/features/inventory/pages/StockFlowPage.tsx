import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Tabs } from '../../../components/ui';
import { ReceivingPage } from './ReceivingPage';
import { TransfersPage } from './TransfersPage';
import '../inventory.css';

type StockFlowTab = 'receive' | 'transfer';

/**
 * Combined "Receiving & transfers" section — one workspace with two
 * distinct workflows behind tabs. Receiving keeps its supplier/inspection
 * records; transfers keep their own branch-to-branch records. The `?tab=`
 * search param selects the workflow and is preserved alongside deep-link
 * params (e.g. ?productId=… opens the receive dialog preselected).
 */
export function StockFlowPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: StockFlowTab = searchParams.get('tab') === 'transfer' ? 'transfer' : 'receive';

  const selectTab = (id: string) => {
    const next = new URLSearchParams();
    next.set('tab', id);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('inventory.stockFlow.title')}</h1>
          <p className="page-header__sub">{t('inventory.stockFlow.subtitle')}</p>
        </div>
      </header>

      <Tabs
        ariaLabel={t('inventory.stockFlow.title')}
        active={tab}
        onChange={selectTab}
        tabs={[
          { id: 'receive', label: t('inventory.stockFlow.tab.receive') },
          { id: 'transfer', label: t('inventory.stockFlow.tab.transfer') },
        ]}
      />

      {tab === 'receive' ? <ReceivingPage embedded /> : <TransfersPage embedded />}
    </div>
  );
}

/**
 * Legacy /app/inventory/receiving?… redirect — preserves query params
 * (productId/variantId deep links) while pointing at the receive tab.
 */
export function ReceivingRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('tab', 'receive');
  return <Navigate to={`/app/inventory/stock-flow?${params.toString()}`} replace />;
}

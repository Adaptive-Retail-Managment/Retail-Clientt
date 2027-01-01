/**
 * Stock Operations module — exactly five functional cards:
 * Stock Receiving, Stock Transfers, Stock Adjustments, Stock Counting and
 * Stock Movements. Every card opens a contextual Action Viewer (history /
 * details) or Action Form inside a dialog — the module never navigates away.
 *
 * All stock changes flow through the existing InventoryService / stock
 * ledger; this page only composes the surfaces.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRightLeft,
  ClipboardList,
  History,
  PackagePlus,
  SlidersHorizontal,
} from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { EmptyState } from '../../../components/ui';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { ReceivingPanel, type ReceivingPreset } from '../components/ReceivingPanel';
import { TransfersPanel } from '../components/TransfersPanel';
import { AdjustmentsPanel } from '../components/AdjustmentPanel';
import { StockCountsPanel } from '../components/StockCountPanel';
import { MovementsPanel } from '../components/MovementsPanel';
import '../stock-operations.css';

type PanelId = 'receiving' | 'transfers' | 'adjustments' | 'counts' | 'movements';
type PanelAction = 'history' | 'form';

interface ActivePanel {
  panel: PanelId;
  action: PanelAction;
}

const CARDS: {
  id: PanelId;
  icon: typeof PackagePlus;
  titleKey:
    | 'stockOperations.cards.receiving.title'
    | 'stockOperations.cards.transfers.title'
    | 'stockOperations.cards.adjustments.title'
    | 'stockOperations.cards.counts.title'
    | 'stockOperations.cards.movements.title';
  descKey:
    | 'stockOperations.cards.receiving.desc'
    | 'stockOperations.cards.transfers.desc'
    | 'stockOperations.cards.adjustments.desc'
    | 'stockOperations.cards.counts.desc'
    | 'stockOperations.cards.movements.desc';
  /** Cards without a write action are viewer-only. */
  readOnly?: boolean;
}[] = [
  {
    id: 'receiving',
    icon: PackagePlus,
    titleKey: 'stockOperations.cards.receiving.title',
    descKey: 'stockOperations.cards.receiving.desc',
  },
  {
    id: 'transfers',
    icon: ArrowRightLeft,
    titleKey: 'stockOperations.cards.transfers.title',
    descKey: 'stockOperations.cards.transfers.desc',
  },
  {
    id: 'adjustments',
    icon: SlidersHorizontal,
    titleKey: 'stockOperations.cards.adjustments.title',
    descKey: 'stockOperations.cards.adjustments.desc',
  },
  {
    id: 'counts',
    icon: ClipboardList,
    titleKey: 'stockOperations.cards.counts.title',
    descKey: 'stockOperations.cards.counts.desc',
  },
  {
    id: 'movements',
    icon: History,
    titleKey: 'stockOperations.cards.movements.title',
    descKey: 'stockOperations.cards.movements.desc',
    readOnly: true,
  },
];

export function StockOperationsPage({
  initialPanel,
}: {
  /** Deep-link target — opens the matching panel (used by legacy routes). */
  initialPanel?: PanelId;
}) {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const canView = can('inventory.manage') || can('inventory.records') || can('inventory.physical');
  const canOperate = can('inventory.physical') || can('inventory.manage');

  const [active, setActive] = useState<ActivePanel | null>(() =>
    initialPanel ? { panel: initialPanel, action: 'history' } : null,
  );
  const [searchParams, setSearchParams] = useSearchParams();

  // Receiving deep link: ?productId=&variantId= opens the receipt form with
  // the product/variant preselected (e.g. "Receive stock" after product save).
  const [receivingPreset, setReceivingPreset] = useState<ReceivingPreset | null>(null);
  useEffect(() => {
    if (initialPanel !== 'receiving') return;
    const productId = searchParams.get('productId');
    if (!productId) return;
    setReceivingPreset({ productId, variantId: searchParams.get('variantId') ?? undefined });
    setActive({ panel: 'receiving', action: 'form' });
    const next = new URLSearchParams(searchParams);
    next.delete('productId');
    next.delete('variantId');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPanel]);

  const close = () => setActive(null);

  if (!canView) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <h1>{t('stockOperations.home.title')}</h1>
          </div>
        </header>
        <EmptyState
          title={t('stockOperations.noPermission')}
          description={t('stockOperations.noPermissionBody')}
        />
      </div>
    );
  }

  return (
    <div className="page-stack so-home">
      <header className="page-header">
        <div>
          <h1>{t('stockOperations.home.title')}</h1>
          <p className="page-header__sub">{t('stockOperations.home.subtitle')}</p>
        </div>
      </header>

      <section className="so-cards" aria-label={t('stockOperations.home.title')}>
        {CARDS.map((card) => {
          const Icon = card.icon;
          const showForm = !card.readOnly && canOperate;
          return (
            <div key={card.id} className="so-card" data-tour={`so-card-${card.id}`}>
              <div className="so-card__head">
                <span className="so-card__icon" aria-hidden="true">
                  <Icon size={24} strokeWidth={1.8} />
                </span>
                <div>
                  <div className="so-card__title">{t(card.titleKey)}</div>
                  <div className="so-card__desc">{t(card.descKey)}</div>
                </div>
              </div>
              <div className="so-card__actions">
                {showForm ? (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    aria-label={`${t(card.titleKey)} — ${t('stockOperations.new')}`}
                    onClick={() => setActive({ panel: card.id, action: 'form' })}
                  >
                    {t('stockOperations.new')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={showForm ? 'btn btn--sm' : 'btn btn--secondary btn--sm'}
                  aria-label={`${t(card.titleKey)} — ${t('stockOperations.viewHistory')}`}
                  onClick={() => setActive({ panel: card.id, action: 'history' })}
                >
                  {t('stockOperations.viewHistory')}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <p className="so-home__note">{t('stockOperations.home.note')}</p>

      {active?.panel === 'receiving' ? (
        <ReceivingPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
          preset={receivingPreset}
        />
      ) : null}
      {active?.panel === 'transfers' ? (
        <TransfersPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
        />
      ) : null}
      {active?.panel === 'adjustments' ? (
        <AdjustmentsPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
        />
      ) : null}
      {active?.panel === 'counts' ? (
        <StockCountsPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
        />
      ) : null}
      {active?.panel === 'movements' ? <MovementsPanel open onClose={close} /> : null}
    </div>
  );
}

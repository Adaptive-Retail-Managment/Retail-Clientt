/**
 * Money Management module — exactly four functional cards:
 * Expenses, Supplier Payments, Cash Management and Financial Records.
 * Every card opens a contextual Action Form or Action Viewer inside a
 * workspace dialog — the module never navigates away.
 *
 * All records flow through the existing FinanceService port (expenses,
 * cash book, supplier ledger, unified activity feed); supplier records
 * reuse the existing PurchasingService. This page only composes surfaces.
 */
import { useState } from 'react';
import { Banknote, BookOpenText, Receipt, Truck } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { EmptyState } from '../../../components/ui';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { ExpensesPanel } from '../components/ExpensesPanel';
import { SupplierPaymentsPanel } from '../components/SupplierPaymentsPanel';
import { CashPanel } from '../components/CashPanel';
import { RecordsPanel } from '../components/RecordsPanel';
import '../money-management.css';

type PanelId = 'expenses' | 'suppliers' | 'cash' | 'records';
type PanelAction = 'history' | 'form';

interface ActivePanel {
  panel: PanelId;
  action: PanelAction;
}

const CARDS: {
  id: PanelId;
  icon: typeof Receipt;
  titleKey:
    | 'money.cards.expenses.title'
    | 'money.cards.suppliers.title'
    | 'money.cards.cash.title'
    | 'money.cards.records.title';
  descKey:
    | 'money.cards.expenses.desc'
    | 'money.cards.suppliers.desc'
    | 'money.cards.cash.desc'
    | 'money.cards.records.desc';
  /** Permission required for the write action (undefined = viewer only). */
  writePermission?: string;
}[] = [
  {
    id: 'expenses',
    icon: Receipt,
    titleKey: 'money.cards.expenses.title',
    descKey: 'money.cards.expenses.desc',
    writePermission: 'expenses.manage',
  },
  {
    id: 'suppliers',
    icon: Truck,
    titleKey: 'money.cards.suppliers.title',
    descKey: 'money.cards.suppliers.desc',
    writePermission: 'suppliers.manage',
  },
  {
    id: 'cash',
    icon: Banknote,
    titleKey: 'money.cards.cash.title',
    descKey: 'money.cards.cash.desc',
    writePermission: 'expenses.manage',
  },
  {
    id: 'records',
    icon: BookOpenText,
    titleKey: 'money.cards.records.title',
    descKey: 'money.cards.records.desc',
  },
];

export function MoneyManagementPage() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const canView =
    can('expenses.manage') ||
    can('suppliers.manage') ||
    can('purchasing.manage') ||
    can('reports.view') ||
    can('reports.branch');

  const [active, setActive] = useState<ActivePanel | null>(null);
  const close = () => setActive(null);

  if (!canView) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <h1>{t('money.home.title')}</h1>
          </div>
        </header>
        <EmptyState
          title={t('money.noPermission')}
          description={t('money.noPermissionBody')}
        />
      </div>
    );
  }

  return (
    <div className="page-stack mm-home">
      <header className="page-header">
        <div>
          <h1>{t('money.home.title')}</h1>
          <p className="page-header__sub">{t('money.home.subtitle')}</p>
        </div>
      </header>

      <section className="mm-cards" aria-label={t('money.home.title')}>
        {CARDS.map((card) => {
          const Icon = card.icon;
          const showForm = !!card.writePermission && can(card.writePermission);
          return (
            <div key={card.id} className="mm-card">
              <div className="mm-card__head">
                <span className="mm-card__icon" aria-hidden="true">
                  <Icon size={24} strokeWidth={1.8} />
                </span>
                <div>
                  <div className="mm-card__title">{t(card.titleKey)}</div>
                  <div className="mm-card__desc">{t(card.descKey)}</div>
                </div>
              </div>
              <div className="mm-card__actions">
                {showForm ? (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    aria-label={`${t(card.titleKey)} — ${t('money.new')}`}
                    onClick={() => setActive({ panel: card.id, action: 'form' })}
                  >
                    {t('money.new')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={showForm ? 'btn btn--sm' : 'btn btn--secondary btn--sm'}
                  aria-label={`${t(card.titleKey)} — ${t('money.viewHistory')}`}
                  onClick={() => setActive({ panel: card.id, action: 'history' })}
                >
                  {t('money.viewHistory')}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <p className="mm-home__note">{t('money.home.note')}</p>

      {active?.panel === 'expenses' ? (
        <ExpensesPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
        />
      ) : null}
      {active?.panel === 'suppliers' ? (
        <SupplierPaymentsPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
        />
      ) : null}
      {active?.panel === 'cash' ? (
        <CashPanel
          open
          onClose={close}
          initialView={active.action === 'form' ? 'form' : 'list'}
        />
      ) : null}
      {active?.panel === 'records' ? <RecordsPanel open onClose={close} /> : null}
    </div>
  );
}

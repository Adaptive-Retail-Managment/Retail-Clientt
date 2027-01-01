import { useState } from 'react';
import { FileUp, FolderTree, Package, PackagePlus } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Dialog, EmptyState } from '../../../components/ui';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { ProductCatalogueViewer } from '../../catalog/components/ProductCatalogueViewer';
import { CategoryCatalogueViewer } from '../../catalog/components/CategoryCatalogueViewer';
import { ProductFormPage } from '../../catalog/pages/ProductFormPage';
import { ProductImportPage } from '../../catalog/pages/ProductImportPage';
import '../products-inventory.css';

type ActiveCard = 'add' | 'categories' | 'import' | 'view' | null;

/**
 * Products & Inventory module landing — exactly four functional cards.
 * Every card opens a contextual workspace dialog (Action Viewer / Action
 * Form) so the user never leaves the module; stock operations stay in
 * their own module.
 */
export function ProductsInventoryPage() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const canView = can('catalog.view') || can('catalog.manage');
  const canManage = can('catalog.manage');
  const [active, setActive] = useState<ActiveCard>(null);
  const close = () => setActive(null);

  if (!canView) {
    return (
      <EmptyState
        title={t('catalog.form.noPermission')}
        description={t('catalog.form.noPermissionBody')}
      />
    );
  }

  return (
    <div className="page-stack pi-home">
      <header className="page-header">
        <div>
          <h1>{t('productsInventory.home.title')}</h1>
          <p className="page-header__sub">{t('productsInventory.home.subtitle')}</p>
        </div>
      </header>

      <section className="pi-cards" aria-label={t('productsInventory.home.title')}>
        {canManage ? (
          <button
            type="button"
            className="pi-card"
            data-tour="pi-card-add"
            onClick={() => setActive('add')}
          >
            <span className="pi-card__icon" aria-hidden="true">
              <PackagePlus size={26} strokeWidth={1.8} />
            </span>
            <span className="pi-card__body">
              <span className="pi-card__title">
                {t('productsInventory.cards.addProduct.title')}
              </span>
              <span className="pi-card__desc">{t('productsInventory.cards.addProduct.desc')}</span>
            </span>
            <span className="pi-card__action">{t('productsInventory.cards.open')}</span>
          </button>
        ) : null}

        <button
          type="button"
          className="pi-card"
          data-tour="pi-card-categories"
          onClick={() => setActive('categories')}
        >
          <span className="pi-card__icon" aria-hidden="true">
            <FolderTree size={26} strokeWidth={1.8} />
          </span>
          <span className="pi-card__body">
            <span className="pi-card__title">{t('productsInventory.cards.categories.title')}</span>
            <span className="pi-card__desc">{t('productsInventory.cards.categories.desc')}</span>
          </span>
          <span className="pi-card__action">{t('productsInventory.cards.open')}</span>
        </button>

        {canManage ? (
          <button
            type="button"
            className="pi-card"
            data-tour="pi-card-import"
            onClick={() => setActive('import')}
          >
            <span className="pi-card__icon" aria-hidden="true">
              <FileUp size={26} strokeWidth={1.8} />
            </span>
            <span className="pi-card__body">
              <span className="pi-card__title">{t('productsInventory.cards.import.title')}</span>
              <span className="pi-card__desc">{t('productsInventory.cards.import.desc')}</span>
            </span>
            <span className="pi-card__action">{t('productsInventory.cards.open')}</span>
          </button>
        ) : null}

        <button
          type="button"
          className="pi-card pi-card--featured"
          data-tour="pi-card-view"
          onClick={() => setActive('view')}
        >
          <span className="pi-card__icon" aria-hidden="true">
            <Package size={26} strokeWidth={1.8} />
          </span>
          <span className="pi-card__body">
            <span className="pi-card__title">{t('productsInventory.cards.view.title')}</span>
            <span className="pi-card__desc">{t('productsInventory.cards.view.desc')}</span>
          </span>
          <span className="pi-card__action">{t('productsInventory.cards.open')}</span>
        </button>
      </section>

      <p className="pi-home__note">{t('productsInventory.home.stockNote')}</p>

      <ProductCatalogueViewer
        open={active === 'view'}
        onClose={close}
        onRequestAdd={canManage ? () => setActive('add') : undefined}
      />

      <CategoryCatalogueViewer open={active === 'categories'} onClose={close} />

      {active === 'add' ? (
        <Dialog
          open
          onClose={close}
          title={t('catalog.form.createTitle')}
          description={t('catalog.form.createSubtitle')}
          size="workspace"
        >
          <ProductFormPage embedded onCancel={close} onSaved={() => close()} />
        </Dialog>
      ) : null}

      {active === 'import' ? (
        <Dialog open onClose={close} title={t('import.title')} size="workspace">
          <ProductImportPage embedded onClose={close} />
        </Dialog>
      ) : null}
    </div>
  );
}

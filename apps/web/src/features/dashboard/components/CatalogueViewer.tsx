import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useActiveProducts } from '../../products-inventory/hooks/use-products-inventory';
import { useWorkspace } from '../../../app/contexts/workspace';
import { ActionViewer, ViewerBody } from './ActionViewer';
import { formatETB } from '../lib/format';

interface CatalogueViewerProps {
  onClose: () => void;
}

/**
 * Total products — active catalogue items for the business. Products are
 * business-level (stock is branch-scoped), matching the summary card.
 */
export function CatalogueViewer({ onClose }: CatalogueViewerProps) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const products = useActiveProducts(workspace.activeBusinessId);
  const items = products.data ?? [];

  return (
    <ActionViewer
      open
      onClose={onClose}
      titleKey="dashboard.viewer.products.title"
      descriptionKey="dashboard.viewer.products.desc"
    >
      <ViewerBody
        status={products.status}
        isEmpty={items.length === 0}
        emptyKey="dashboard.viewer.empty.products"
        onRetry={products.refresh}
      >
        <ul className="viewer-product-list">
          {items.map((p) => (
            <li key={p.id} className="viewer-product">
              <div className="viewer-product__main">
                <Link
                  to={`/app/products-inventory/catalogue/${p.id}`}
                  className="viewer-product__name"
                  onClick={onClose}
                >
                  {p.name}
                </Link>
                <span className="viewer-product__sku">
                  {p.sku}
                  {p.unit ? ` · ${p.unit}` : ''}
                </span>
              </div>
              <span className="viewer-product__price">{formatETB(p.sellingPrice)}</span>
            </li>
          ))}
        </ul>
        {items.length >= 50 ? (
          <p className="viewer-message">{t('dashboard.viewer.truncated')}</p>
        ) : null}
      </ViewerBody>

      <div className="viewer-actions">
        <Link
          to="/app/products-inventory/catalogue"
          className="btn btn--secondary"
          onClick={onClose}
        >
          {t('dashboard.viewer.openCatalogue')}
        </Link>
      </div>
    </ActionViewer>
  );
}

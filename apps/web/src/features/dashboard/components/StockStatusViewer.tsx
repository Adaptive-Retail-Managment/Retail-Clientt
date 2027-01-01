import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  useBalances,
  useInventoryService,
} from '../../products-inventory/hooks/use-products-inventory';
import { availableOf, type StockStatus } from '../../inventory/api/inventory.types';
import { ActionViewer, ViewerBody } from './ActionViewer';

interface StockStatusViewerProps {
  onClose: () => void;
  status: Extract<StockStatus, 'low_stock' | 'out_of_stock'>;
  /** Authoritative count from the dashboard summary card. */
  count: number;
}

const TITLE_KEYS: Record<StockStatusViewerProps['status'], TranslationKey> = {
  low_stock: 'dashboard.viewer.lowStock.title',
  out_of_stock: 'dashboard.viewer.outOfStock.title',
};

const DESC_KEYS: Record<StockStatusViewerProps['status'], TranslationKey> = {
  low_stock: 'dashboard.viewer.lowStock.desc',
  out_of_stock: 'dashboard.viewer.outOfStock.desc',
};

/**
 * Low / out-of-stock viewer — branch-scoped balance rows for one stock
 * status, with a path to the stock receiving workflow (no duplicated ops).
 */
export function StockStatusViewer({ onClose, status, count }: StockStatusViewerProps) {
  const { t } = useTranslation();
  const { service, businessId, branchId } = useInventoryService();

  const query = useMemo(
    () => ({
      branchId: branchId ?? undefined,
      status,
      pageSize: 25,
      sort: '-updated' as const,
    }),
    [branchId, status],
  );
  const balances = useBalances(service, businessId, query);
  const items = balances.data?.items ?? [];

  return (
    <ActionViewer
      open
      onClose={onClose}
      titleKey={TITLE_KEYS[status]}
      descriptionKey={DESC_KEYS[status]}
      descriptionParams={{ count }}
    >
      <ViewerBody
        status={balances.status}
        isEmpty={items.length === 0}
        emptyKey="dashboard.viewer.empty.stock"
        onRetry={balances.refresh}
      >
        <ul className="viewer-product-list">
          {items.map((b) => (
            <li key={b.id} className="viewer-product">
              <div className="viewer-product__main">
                <Link
                  to={`/app/products-inventory/catalogue/${b.productId}`}
                  className="viewer-product__name"
                  onClick={onClose}
                >
                  {b.productName}
                </Link>
                <span className="viewer-product__sku">
                  {b.productSku}
                  {b.variantName ? ` · ${b.variantName}` : ''}
                </span>
              </div>
              <span className="viewer-product__price">
                {t('dashboard.viewer.available', { count: availableOf(b) })}
              </span>
            </li>
          ))}
        </ul>
      </ViewerBody>

      <div className="viewer-actions">
        <Link
          to="/app/products-inventory/receiving"
          className="btn btn--secondary"
          onClick={onClose}
        >
          {t('inventory.receiveStock')}
        </Link>
      </div>
    </ActionViewer>
  );
}

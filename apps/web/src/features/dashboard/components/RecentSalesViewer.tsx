import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { SaleRecordRow } from './SaleRecordRow';
import { ActionViewer, ViewerBody } from './ActionViewer';
import type { RecentSale } from '../api/dashboard.service';

interface RecentSalesViewerProps {
  onClose: () => void;
  /** Null means the dashboard's recent-sales fetch failed. */
  sales: RecentSale[] | null;
  onRetry: () => void;
}

/** Latest sales transactions — reuses the already-fetched dashboard data. */
export function RecentSalesViewer({ onClose, sales, onRetry }: RecentSalesViewerProps) {
  const { t } = useTranslation();
  const failed = sales === null;
  const items = sales ?? [];

  return (
    <ActionViewer
      open
      onClose={onClose}
      titleKey="dashboard.viewer.recentSales.title"
      descriptionKey="dashboard.viewer.recentSales.desc"
    >
      <ViewerBody
        status={failed ? 'error' : 'ready'}
        isEmpty={items.length === 0}
        emptyKey="dashboard.viewer.empty.recent"
        onRetry={failed ? onRetry : undefined}
      >
        <ul className="recent-sales-list">
          {items.map((s) => (
            <SaleRecordRow key={s.id} sale={s} />
          ))}
        </ul>
      </ViewerBody>

      <div className="viewer-actions">
        <Link to="/app/sales" className="btn btn--secondary" onClick={onClose}>
          {t('dashboard.viewer.openSalesHistory')}
        </Link>
      </div>
    </ActionViewer>
  );
}

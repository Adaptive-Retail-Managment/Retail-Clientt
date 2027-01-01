import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSales, useSalesService } from '../../pos/hooks/use-sales';
import { SaleRecordRow } from './SaleRecordRow';
import { ActionViewer, ViewerBody } from './ActionViewer';
import { formatETB } from '../lib/format';
import type { DashboardSummary } from '../api/dashboard.service';

interface TodaySalesViewerProps {
  onClose: () => void;
  summary: DashboardSummary | null;
}

/**
 * Today's sales — mounted only while open, so the sales query runs lazily.
 * Shows the authoritative totals from the dashboard summary plus the live
 * records for the active branch, with a path to the full sales history.
 */
export function TodaySalesViewer({ onClose, summary }: TodaySalesViewerProps) {
  const { t } = useTranslation();
  const { service, businessId, branchId, canViewSales } = useSalesService();

  const range = useMemo(() => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date();
    to.setHours(23, 59, 59, 999);
    return { from: from.toISOString(), to: to.toISOString() };
  }, []);

  const query = useMemo(
    () => ({
      branchId: branchId ?? undefined,
      from: range.from,
      to: range.to,
      sort: '-date' as const,
      pageSize: 25,
    }),
    [branchId, range],
  );
  const sales = useSales(canViewSales ? service : null, businessId, query);

  const items = sales.data?.items ?? [];
  const recorded = items.filter((s) => s.status === 'completed').length;

  return (
    <ActionViewer
      open
      onClose={onClose}
      titleKey="dashboard.viewer.todaySales.title"
      descriptionKey="dashboard.viewer.todaySales.desc"
    >
      <div className="viewer-stats">
        <div className="viewer-stat">
          <span className="viewer-stat__label">{t('dashboard.summary.todaySales')}</span>
          <span className="viewer-stat__value">
            {summary?.todaySales != null ? formatETB(summary.todaySales) : '—'}
          </span>
        </div>
        <div className="viewer-stat">
          <span className="viewer-stat__label">{t('dashboard.viewer.transactions')}</span>
          <span className="viewer-stat__value">
            {t('dashboard.viewer.transactionCount', {
              count: summary?.transactionsToday ?? recorded,
            })}
          </span>
        </div>
      </div>

      <ViewerBody
        status={sales.status}
        isEmpty={items.length === 0}
        emptyKey="dashboard.viewer.empty.today"
        onRetry={sales.refresh}
      >
        <ul className="recent-sales-list">
          {items.map((s) => (
            <SaleRecordRow
              key={s.id}
              sale={{
                id: s.id,
                receiptNo: s.receiptNo,
                total: s.total,
                createdAt: s.createdAt,
                status: s.status,
                syncStatus: s.syncStatus,
              }}
            />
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

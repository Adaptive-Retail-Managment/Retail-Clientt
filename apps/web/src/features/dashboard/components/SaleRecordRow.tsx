import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { formatETB } from '../lib/format';
import { intlTagFor } from '../../../lib/format';
import type { RecentSale } from '../api/dashboard.service';
import { Clock } from 'lucide-react';

export function saleStatusBadge(sale: RecentSale): {
  tone: 'success' | 'danger' | 'warning';
  key: TranslationKey;
} {
  if (sale.syncStatus === 'pending_sync') {
    return { tone: 'warning', key: 'sales.sync.pending_sync' };
  }
  if (sale.syncStatus === 'rejected') {
    return { tone: 'danger', key: 'sales.sync.rejected' };
  }
  if (sale.status === 'voided') return { tone: 'danger', key: 'sales.statusVoided' };
  return { tone: 'success', key: 'sales.statusCompleted' };
}

export function saleTimeLabel(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(intlTagFor(locale), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Compact receipt row shared by the Recent Sales section and viewers. */
export function SaleRecordRow({ sale }: { sale: RecentSale }) {
  const { t, locale } = useTranslation();
  const badge = saleStatusBadge(sale);
  return (
    <li className="recent-sale">
      <Link to={`/app/sales/${sale.id}`} className="recent-sale__receipt">
        {sale.receiptNo}
      </Link>
      <span className="recent-sale__total">{formatETB(sale.total)}</span>
      <time className="recent-sale__time" dateTime={sale.createdAt}>
        <Clock aria-hidden="true" />
        {saleTimeLabel(sale.createdAt, locale)}
      </time>
      <Badge tone={badge.tone}>{t(badge.key)}</Badge>
    </li>
  );
}

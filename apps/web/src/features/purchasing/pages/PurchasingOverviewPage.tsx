import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, EmptyState, Skeleton } from '../../../components/ui';
import { DashboardSection, SummaryCard } from '../../dashboard/components/SummaryCard';
import {
  useOrderEvents,
  useOrders,
  usePurchasingService,
  usePurchasingSummary,
} from '../hooks/use-purchasing';
import type { PurchaseOrderStatus } from '../api/purchasing.types';

function Icon({ kind }: { kind: 'suppliers' | 'orders' | 'units' | 'received' }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (kind) {
    case 'suppliers':
      return (
        <svg {...common}>
          <path d="M3 7h11v9H3z" />
          <path d="M14 10h4l3 3v3h-7" />
          <circle cx="7" cy="18" r="1.6" />
          <circle cx="17" cy="18" r="1.6" />
        </svg>
      );
    case 'orders':
      return (
        <svg {...common}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      );
    case 'units':
      return (
        <svg {...common}>
          <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
          <path d="M3 8l9 5 9-5" />
        </svg>
      );
    case 'received':
      return (
        <svg {...common}>
          <path d="M20 6L9 17l-5-5" />
          <path d="M3 21h18" />
        </svg>
      );
  }
}

export function orderTone(status: PurchaseOrderStatus) {
  switch (status) {
    case 'received':
      return 'success' as const;
    case 'ordered':
    case 'approved':
      return 'info' as const;
    case 'pending_approval':
    case 'partially_received':
      return 'warning' as const;
    case 'cancelled':
      return 'danger' as const;
    default:
      return 'neutral' as const;
  }
}

/** Purchasing overview — live summary cards + recent audit activity. */
export function PurchasingOverviewPage() {
  const { t } = useTranslation();
  const ctx = usePurchasingService();
  const summary = usePurchasingSummary(ctx.service, ctx.businessId);
  const orders = useOrders(ctx.service, ctx.businessId, { pageSize: 8 });
  const events = useOrderEvents(ctx.service, ctx.businessId, null);

  const s = summary.data;
  const loading = summary.status === 'loading' || summary.status === 'idle';

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('purchasing.overview.title')}</h1>
          <p className="page-header__sub">{t('purchasing.overview.subtitle')}</p>
        </div>
      </header>

      <div className="summary-grid">
        <SummaryCard
          icon={<Icon kind="suppliers" />}
          labelKey="purchasing.summary.activeSuppliers"
          value={String(s?.activeSuppliers ?? 0)}
          loading={loading}
        />
        <SummaryCard
          icon={<Icon kind="orders" />}
          labelKey="purchasing.summary.draftOrders"
          value={String(s?.draftOrders ?? 0)}
          loading={loading}
        />
        <SummaryCard
          icon={<Icon kind="orders" />}
          labelKey="purchasing.summary.pendingApproval"
          value={String(s?.pendingApproval ?? 0)}
          loading={loading}
        />
        <SummaryCard
          icon={<Icon kind="orders" />}
          labelKey="purchasing.summary.awaitingDelivery"
          value={String(s?.awaitingDelivery ?? 0)}
          loading={loading}
        />
        <SummaryCard
          icon={<Icon kind="orders" />}
          labelKey="purchasing.summary.partiallyReceived"
          value={String(s?.partiallyReceived ?? 0)}
          loading={loading}
        />
      </div>
      <details className="ui-card">
        <summary>{t('purchasing.summary.more')}</summary>
        <div className="summary-grid">
          <SummaryCard
            icon={<Icon kind="received" />}
            labelKey="purchasing.summary.completedOrders"
            value={String(s?.completedOrders ?? 0)}
            loading={loading}
          />
          <SummaryCard
            icon={<Icon kind="units" />}
            labelKey="purchasing.summary.outstandingUnits"
            value={String(s?.outstandingUnits ?? 0)}
            loading={loading}
          />
          <SummaryCard
            icon={<Icon kind="received" />}
            labelKey="purchasing.summary.receivedThisMonth"
            value={String(s?.receivedThisMonth ?? 0)}
            loading={loading}
          />
        </div>
      </details>

      <div className="inv-overview-cols">
        <DashboardSection titleKey={'purchasing.overview.recentActivity' as TranslationKey}>
          {events.status === 'loading' || events.status === 'idle' ? (
            <Skeleton height="8rem" />
          ) : events.status === 'error' || !events.data?.length ? (
            <EmptyState title={t('purchasing.overview.noActivity')} description="" />
          ) : (
            <ul className="purchasing-event-list">
              {events.data.slice(0, 10).map((e) => (
                <li key={e.id} className="purchasing-event-item">
                  <time dateTime={e.createdAt}>{new Date(e.createdAt).toLocaleString()}</time>
                  <span>{e.actorName}</span>
                  <span>{t(`purchasing.order.history.action.${e.action}` as TranslationKey)}</span>
                  {e.note ? <span className="muted">{e.note}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </DashboardSection>

        <DashboardSection titleKey={'purchasing.overview.quickOrders' as TranslationKey}>
          {orders.status === 'loading' || orders.status === 'idle' ? (
            <Skeleton height="8rem" />
          ) : !orders.data?.items.length ? (
            <EmptyState title={t('purchasing.orders.empty')} description="" />
          ) : (
            <ul className="inv-pending-list">
              {orders.data.items.slice(0, 6).map((o) => (
                <li key={o.id}>
                  <Link to={`/app/purchasing/orders/${o.id}`} className="inv-pending-row">
                    <span>
                      {o.poNumber} — {o.supplierName}
                    </span>
                    <Badge tone={orderTone(o.status)}>
                      {t(`purchasing.orders.status.${o.status}` as TranslationKey)}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DashboardSection>
      </div>
    </div>
  );
}

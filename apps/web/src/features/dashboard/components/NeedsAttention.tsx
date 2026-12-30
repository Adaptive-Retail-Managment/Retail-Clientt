import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import type {
  NotificationItem,
  NotificationsState,
} from '../../notifications/hooks/use-notifications';
import { DashboardSection } from './SummaryCard';

const SEVERITY_RANK = { danger: 0, warning: 1, info: 2 } as const;
const LIMIT = 5;

/**
 * Compact "Needs attention" feed on the Overview. Items come from the same
 * permission-scoped notifications service the notifications center uses —
 * real operational conditions only (low stock, pending approvals, overdue
 * deliveries, open exceptions…), sorted urgent-first and capped so the
 * page stays a snapshot, not a second inbox.
 */
export function NeedsAttention({ status, items }: Pick<NotificationsState, 'status' | 'items'>) {
  const { t } = useTranslation();

  const top = useMemo(
    () =>
      [...items]
        .sort(
          (a, b) =>
            SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
            b.at.localeCompare(a.at),
        )
        .slice(0, LIMIT),
    [items],
  );

  return (
    <DashboardSection titleKey="dashboard.attention.title">
      {status === 'loading' || status === 'idle' ? (
        <div className="attention-skeleton" aria-hidden="true">
          <Skeleton width="90%" />
          <Skeleton width="75%" />
          <Skeleton width="60%" />
        </div>
      ) : status === 'error' ? (
        <p className="attention-empty">{t('dashboard.attention.error')}</p>
      ) : top.length === 0 ? (
        <p className="attention-empty attention-empty--ok">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6L9 17l-5-5" />
          </svg>
          {t('dashboard.attention.empty')}
        </p>
      ) : (
        <>
          <ul className="attention-list">
            {top.map((n: NotificationItem) => (
              <li key={n.id} className="attention-item">
                <span className={`attention-dot attention-dot--${n.severity}`} aria-hidden="true" />
                <div className="attention-item__main">
                  <p className="attention-item__title">
                    {t(n.titleKey as TranslationKey, n.params)}
                  </p>
                  {n.detailKey ? (
                    <p className="attention-item__detail">
                      {t(n.detailKey as TranslationKey, n.detailParams)}
                    </p>
                  ) : null}
                </div>
                {n.href ? (
                  <Link to={n.href} className="attention-item__link">
                    {t('dashboard.attention.open')}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
          <Link to="/app/notifications" className="attention-view-all">
            {t('dashboard.attention.viewAll')}
          </Link>
        </>
      )}
    </DashboardSection>
  );
}

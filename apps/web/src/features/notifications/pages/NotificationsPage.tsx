import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Button, EmptyState, Spinner } from '../../../components/ui';
import { useNotifications } from '../hooks/use-notifications';
import { formatDateTime } from '../../reports/utils/report-utils';
import '../notifications.css';

type Filter = 'all' | 'unread';

const SEVERITY_TONE = {
  info: 'info',
  warning: 'warning',
  danger: 'danger',
} as const;

/**
 * Notifications center — read-only feed of real operational conditions
 * (low stock, pending approvals, exceptions, pending workflows). Read/unread
 * is local-only; nothing here mutates business data.
 */
export function NotificationsPage() {
  const { t, locale } = useTranslation();
  const { status, items, unreadCount, refresh, markAsRead, markAllAsRead } = useNotifications();
  const [filter, setFilter] = useState<Filter>('all');

  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((i) => !i.read) : items),
    [items, filter],
  );

  const open = (id: string) => {
    if (!items.find((i) => i.id === id)?.read) markAsRead([id]);
  };

  return (
    <main className="notifications-page">
      <header className="page-header">
        <div>
          <h1>{t('notifications.title')}</h1>
          <p className="page-header__sub">{t('notifications.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <div
            className="notifications-filters"
            role="group"
            aria-label={t('notifications.filter.label')}
          >
            <button
              type="button"
              className={filter === 'all' ? 'is-active' : ''}
              onClick={() => setFilter('all')}
            >
              {t('notifications.filter.all')}
            </button>
            <button
              type="button"
              className={filter === 'unread' ? 'is-active' : ''}
              onClick={() => setFilter('unread')}
            >
              {t('notifications.filter.unread', { count: unreadCount })}
            </button>
          </div>
          <Button variant="secondary" onClick={markAllAsRead} disabled={unreadCount === 0}>
            {t('notifications.markAllRead')}
          </Button>
          <Button variant="ghost" onClick={refresh}>
            {t('reports.filters.refresh')}
          </Button>
        </div>
      </header>

      {status === 'idle' || status === 'loading' ? (
        <div className="notifications-state" aria-busy="true">
          <Spinner label={t('notifications.loading')} />
        </div>
      ) : status === 'error' ? (
        <EmptyState title={t('notifications.error')} />
      ) : visible.length === 0 ? (
        <EmptyState
          title={t(filter === 'unread' ? 'notifications.emptyUnread' : 'notifications.empty')}
        />
      ) : (
        <ul className="notifications-list">
          {visible.map((n) => {
            const body = (
              <>
                <span
                  className={`notifications-dot notifications-dot--${n.severity}`}
                  aria-hidden="true"
                />
                <div className="notifications-item__main">
                  <p className="notifications-item__title">
                    {t(n.titleKey as TranslationKey, n.params)}
                    {!n.read ? (
                      <span
                        className="notifications-unread"
                        aria-label={t('notifications.unread')}
                      />
                    ) : null}
                  </p>
                  {n.detailKey ? (
                    <p className="notifications-item__detail">
                      {t(n.detailKey as TranslationKey, n.detailParams)}
                    </p>
                  ) : null}
                  <time className="notifications-item__time" dateTime={n.at}>
                    {formatDateTime(n.at, locale)}
                  </time>
                </div>
                <Badge tone={SEVERITY_TONE[n.severity]}>
                  {t(`notifications.severity.${n.severity}` as TranslationKey)}
                </Badge>
              </>
            );
            return (
              <li
                key={n.id}
                className={`notifications-item${n.read ? '' : ' notifications-item--unread'}`}
              >
                {n.href ? (
                  <Link to={n.href} className="notifications-item__link" onClick={() => open(n.id)}>
                    {body}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="notifications-item__link"
                    onClick={() => open(n.id)}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

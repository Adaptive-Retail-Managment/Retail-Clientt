import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession, ROLE_PERMISSIONS } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { createNotificationsService } from '../../../lib/service-factories';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { NotificationsService } from '../api/notifications.types';
import { DemoNotificationsError } from '../api/demo-notifications.service';
import type { AppNotification } from '../api/notifications.types';
import { getReadIds, markAllRead, markRead } from '../../../lib/notifications-read';

/**
 * Fail-closed actor: no valid session membership means no permissions, so
 * the feed stays empty. There is deliberately no implicit owner fallback.
 */
const DENIED_ACTOR: ReportsActor = {
  userId: 'anonymous',
  displayName: 'Anonymous',
  permissions: [],
  branchIds: [],
};

export interface NotificationItem extends AppNotification {
  read: boolean;
}

export interface NotificationsState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: NotificationItem[];
  unreadCount: number;
  refresh: () => void;
  markAsRead: (ids: string[]) => void;
  markAllAsRead: () => void;
}

/**
 * Loads the permission-scoped notification feed and merges localStorage
 * read-state. Read/unread never touches operational data.
 */
export function useNotifications(): NotificationsState {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;
  const userId = session.user?.id ?? 'demo-user';

  const actor = useMemo<ReportsActor>(() => {
    const membership = businessId
      ? session.memberships.find((m) => m.businessId === businessId)
      : session.memberships[0];
    if (!membership) return DENIED_ACTOR;
    return {
      userId: session.user?.id ?? 'demo-user',
      displayName: session.user?.displayName ?? 'Demo User',
      permissions: ROLE_PERMISSIONS[membership.role],
      branchIds: membership.branchIds,
    };
  }, [session, businessId]);

  const service: NotificationsService = useMemo(() => createNotificationsService(actor), [actor]);

  const [status, setStatus] = useState<NotificationsState['status']>('idle');
  const [raw, setRaw] = useState<AppNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [reloadToken, setReloadToken] = useState(0);
  const seq = useRef(0);
  const refresh = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    if (!businessId) {
      setStatus('idle');
      return;
    }
    const current = ++seq.current;
    setStatus('loading');
    service
      .list(businessId)
      .then((items) => {
        if (seq.current !== current) return;
        setRaw(items);
        setReadIds(getReadIds(businessId, userId));
        setStatus('ready');
      })
      .catch((err) => {
        if (seq.current !== current) return;
        // FORBIDDEN means the role has no operational visibility — an empty
        // feed is the honest result, not a load failure.
        if (err instanceof DemoNotificationsError && err.code === 'FORBIDDEN') {
          setRaw([]);
          setStatus('ready');
          return;
        }
        setStatus('error');
      });
  }, [service, businessId, userId, reloadToken]);

  const items = useMemo<NotificationItem[]>(
    () => raw.map((n) => ({ ...n, read: readIds.has(n.id) })),
    [raw, readIds],
  );

  const unreadCount = useMemo(() => items.filter((i) => !i.read).length, [items]);

  const markAsRead = useCallback(
    (ids: string[]) => {
      if (!businessId) return;
      markRead(businessId, userId, ids);
      setReadIds(getReadIds(businessId, userId));
    },
    [businessId, userId],
  );

  const markAllAsRead = useCallback(() => {
    if (!businessId) return;
    markAllRead(
      businessId,
      userId,
      raw.map((n) => n.id),
    );
    setReadIds(getReadIds(businessId, userId));
  }, [businessId, userId, raw]);

  return { status, items, unreadCount, refresh, markAsRead, markAllAsRead };
}

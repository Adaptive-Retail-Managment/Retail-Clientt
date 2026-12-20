import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from '../lib/i18n/i18n';
import { useSession } from './contexts/session';
import { useActivePermissions } from './hooks/use-permissions';
import { NAV_ITEMS } from '../features/shell/nav';

/**
 * Frontend demo route guards.
 *
 * IMPORTANT: these are UX/navigation guards for the simulated demo session —
 * NOT security. They hide unauthorized UI and keep the demo honest about
 * role boundaries, but real authentication, authorization and tenant
 * enforcement must be implemented and verified by the backend before any
 * production use.
 */

function GuardMessage({ children }: { children: ReactNode }) {
  return (
    <main className="status-page">
      <section className="card">
        <p className="lede" role="status">
          {children}
        </p>
      </section>
    </main>
  );
}

/**
 * Requires an authenticated demo session. Unauthenticated visitors are sent
 * to /login with `state.from` set to the attempted path so LoginPage can
 * return them there after choosing a demo role.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, refreshSession } = useSession();
  const { t } = useTranslation();
  const location = useLocation();

  if (session.status === 'loading') {
    return <GuardMessage>{t('guard.loading')}</GuardMessage>;
  }
  // Api-mode restore failed (network/5xx): show a retryable error instead of
  // silently redirecting to login as if the user were signed out.
  if (session.status === 'error') {
    return (
      <GuardMessage>
        <p>{t('guard.error.body')}</p>
        <p>
          <button type="button" className="btn btn--primary" onClick={() => void refreshSession()}>
            {t('guard.error.retry')}
          </button>
        </p>
      </GuardMessage>
    );
  }
  if (session.status !== 'authenticated') {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  return <>{children}</>;
}

/** Access-denied screen: clear heading, explanation, safe way back. */
export function AccessDenied() {
  const { t } = useTranslation();
  return (
    <main className="status-page">
      <section className="card">
        <h1>{t('guard.denied.title')}</h1>
        <p className="lede">{t('guard.denied.body')}</p>
        <p>
          <Link to="/app" className="btn btn--primary">
            {t('guard.denied.back')}
          </Link>
        </p>
      </section>
    </main>
  );
}

/**
 * Requires a specific permission (or any-of list) for the active workspace
 * membership. Used for routes whose requirement isn't expressed in the
 * sidebar nav map — currently POS (`pos.access`).
 */
export function RequirePermission({
  permission,
  anyOf,
  children,
}: {
  permission?: string;
  anyOf?: readonly string[];
  children: ReactNode;
}) {
  const { can } = useActivePermissions();
  const allowed = anyOf ? anyOf.some((p) => can(p)) : permission !== undefined && can(permission);
  if (!allowed) return <AccessDenied />;
  return <>{children}</>;
}

/**
 * Route guard for /app/* module pages. Resolves the required permission from
 * NAV_ITEMS — the same map the sidebar uses — by longest path-prefix match,
 * so route protection and navigation visibility can never drift apart.
 * Routes with no matching nav item (or an item without a permission, like
 * the dashboard and notifications) are open to any authenticated member.
 */
export function RequireModuleAccess({ children }: { children: ReactNode }) {
  const { can } = useActivePermissions();
  const { pathname } = useLocation();

  const match = NAV_ITEMS.filter(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
  ).sort((a, b) => b.to.length - a.to.length)[0];

  const allowed = !match
    ? true
    : match.anyOf
      ? match.anyOf.some((p) => can(p))
      : match.permission
        ? can(match.permission)
        : true;

  if (!allowed) return <AccessDenied />;
  return <>{children}</>;
}

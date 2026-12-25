import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from '../lib/i18n/i18n';
import { useSession } from './contexts/session';
import { useActivePermissions } from './hooks/use-permissions';
import { useWorkspace } from './contexts/workspace';
import { NAV_ITEMS } from '../features/shell/nav';
import { getServiceMode } from '../lib/service-mode';
import {
  demoPlanAllows,
  demoPlanGateFor,
  requiredPlanFor,
  useDemoPlanId,
} from '../features/subscription/api/demo-plan-store';
import { findPlan } from '../features/subscription/api/subscription-plans';
import { apiPlanAllows } from '../features/subscription/api/plan-entitlements';
import type { TranslationKey } from '../lib/i18n/en';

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
        <div className="lede" role="status">
          {children}
        </div>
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
 * Plan-locked preview: the feature exists in the product but the active
 * demo business's subscription plan does not include it. Owners get an
 * upgrade path to the subscription page; other roles get an honest
 * unavailable notice. Demo mode only — API mode ignores planFeatures.
 */
export function PlanLocked({
  labelKey,
  features,
  planName,
  children,
}: {
  /** i18n key naming the gated feature (falls back to generic copy). */
  labelKey?: TranslationKey;
  /** Plan feature keys that would unlock it — used to name the required plan. */
  features?: readonly string[];
  /** API mode: server-provided plan name (demo mode reads the demo store). */
  planName?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const { workspace } = useWorkspace();
  const planId = useDemoPlanId(workspace.activeBusinessId);
  const currentPlan = planName ? undefined : findPlan(planId);
  const requiredPlan = features ? requiredPlanFor(features) : undefined;
  const isOwner = can('subscription.manage');
  return (
    <main className="status-page">
      <section className="card">
        <h1>{t('demo.plan.locked.title')}</h1>
        {labelKey ? (
          <p>
            <strong>{t(labelKey)}</strong>
          </p>
        ) : null}
        <p className="lede">{t('demo.plan.locked.body')}</p>
        <p>
          {planName ? (
            <span>{t('demo.plan.locked.currentPlan', { plan: planName })}</span>
          ) : currentPlan ? (
            <span>
              {t('demo.plan.locked.currentPlan', {
                plan: t(currentPlan.nameKey as TranslationKey),
              })}
            </span>
          ) : null}
          {requiredPlan
            ? ` · ${t('demo.plan.locked.requiredPlan', {
                plan: t(requiredPlan.nameKey as TranslationKey),
              })}`
            : null}
        </p>
        <p>
          {isOwner ? (
            <Link to="/app/subscription" className="btn btn--primary">
              {t('demo.plan.locked.upgrade')}
            </Link>
          ) : (
            <>
              <span className="lede">{t('demo.plan.locked.contactOwner')}</span>{' '}
              <Link to="/app" className="btn btn--primary">
                {t('guard.denied.back')}
              </Link>
            </>
          )}
        </p>
        {children}
      </section>
    </main>
  );
}

/**
 * Route guard for /app/* module pages. Resolves the required permission from
 * NAV_ITEMS — the same map the sidebar uses — by longest path-prefix match,
 * so route protection and navigation visibility can never drift apart.
 * Routes with no matching nav item (or an item without a permission, like
 * the dashboard and notifications) are open to any authenticated member.
 *
 * In Demo Mode an additional plan dimension applies: a nav item whose
 * `planFeatures` are absent from the business's demo plan renders PlanLocked
 * — effective access = role permission AND plan entitlement.
 */
export function RequireModuleAccess({ children }: { children: ReactNode }) {
  const { can } = useActivePermissions();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  const { t } = useTranslation();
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

  // Plan dimension — effective access = role permission AND plan
  // entitlement. Demo mode reads the demo plan store; API mode reads the
  // subscription summary the server attached to the membership (the API
  // re-checks every request regardless).
  const isDemo = getServiceMode() === 'demo';
  const membershipPlan = session.memberships.find(
    (m) => m.businessId === workspace.activeBusinessId,
  )?.plan;
  const planAllows = (features: readonly string[]) =>
    isDemo
      ? demoPlanAllows(workspace.activeBusinessId, features)
      : apiPlanAllows(membershipPlan, features);

  // Two plan dimensions: the nav item's own feature list, plus any
  // sub-route gate (e.g. /app/reports/purchasing needs the purchasing
  // feature even though /app/reports itself only needs reportsBasic).
  const failedNav =
    match?.planFeatures && !planAllows(match.planFeatures)
      ? { labelKey: match.labelKey, features: match.planFeatures }
      : null;
  const gate = demoPlanGateFor(pathname);
  const failedGate =
    gate && !planAllows(gate.features)
      ? { labelKey: gate.labelKey, features: gate.features }
      : null;
  const failed = failedNav ?? failedGate;
  if (failed) {
    return (
      <PlanLocked
        labelKey={failed.labelKey}
        features={failed.features}
        planName={
          isDemo
            ? undefined
            : membershipPlan === null
              ? t('demo.plan.locked.noSubscription')
              : membershipPlan?.name
        }
      />
    );
  }

  return <>{children}</>;
}

/**
 * Requires the PLATFORM_OWNER platform role for /platform/* routes.
 *
 * Must be nested inside <RequireAuth>. The check reads `platformRole` on
 * the session user — server-provided in API mode, set by the demo-role
 * picker in Demo Mode. UX gating only; every /api/v1/platform/* call is
 * independently enforced by PlatformOwnerGuard, and demo mode serves
 * clearly-labeled simulated data that never touches real records.
 */
export function RequirePlatformOwner({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const { t } = useTranslation();

  const isOwner =
    session.status === 'authenticated' && session.user?.platformRole === 'PLATFORM_OWNER';
  if (!isOwner) {
    // Demo sessions without the platform-owner flag get an honest notice
    // instead of the business workspace or fabricated platform data.
    if (getServiceMode() !== 'api') {
      return (
        <GuardMessage>
          <p>
            <strong>{t('platform.demo.title')}</strong>
          </p>
          <p>{t('platform.demo.body')}</p>
          <p>
            <Link to="/app" className="btn btn--primary">
              {t('platform.demo.back')}
            </Link>
          </p>
        </GuardMessage>
      );
    }
    return <AccessDenied />;
  }
  return <>{children}</>;
}

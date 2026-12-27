import {
  apiGetBusinessContext,
  apiGetMe,
  apiListMyBusinesses,
  apiLogin,
  apiLogout,
  apiRefresh,
  bindApiAuthTokenProvider,
} from './api-auth';
import {
  ApiHttpError,
  ApiRequestError,
  setAuthRefreshHandler,
} from './api-client';
import type { SessionMembership, SessionUser } from '../app/contexts/session';

/**
 * Real (API-mode) session bridge.
 *
 * Token strategy per the backend contract:
 *  - Access token: short-lived JWT held in module memory ONLY — never
 *    localStorage/sessionStorage. Registered with the API client through
 *    `bindApiAuthTokenProvider` so every request carries `Authorization: Bearer`.
 *  - Refresh token: httpOnly `arp_rt` cookie managed by the browser; this
 *    module never sees or stores it (desktop uses the OS-vault flow instead).
 *  - Memberships are rebuilt from `GET /v1/me/businesses` + per-business
 *    context on every restore — the server is the only authority.
 */

interface ApiSession {
  user: SessionUser;
  memberships: SessionMembership[];
}

let accessToken: string | null = null;
let accessTokenExpiresAt = 0;
let unbindTokenProvider: (() => void) | null = null;

const ROLE_MAP: Record<string, SessionMembership['role']> = {
  OWNER: 'owner',
  MANAGER: 'manager',
  CASHIER: 'cashier',
};

function mapRole(code: string): SessionMembership['role'] | null {
  return ROLE_MAP[code] ?? null;
}

async function membershipsFromServer(): Promise<SessionMembership[]> {
  const businesses = await apiListMyBusinesses();
  const memberships: SessionMembership[] = [];
  for (const b of businesses) {
    const role = mapRole(b.role);
    if (!role) continue; // unknown role → no client-side access (fail closed)
    let branchIds: string[] = [];
    if (Array.isArray(b.branchAccess)) {
      branchIds = b.branchAccess;
    } else {
      // 'all' → resolve concrete branch ids so workspace validation works.
      const ctx = await apiGetBusinessContext(b.businessId);
      branchIds = ctx.branches.filter((br) => br.isActive).map((br) => br.id);
    }
    memberships.push({
      businessId: b.businessId,
      role,
      branchIds,
      plan: b.subscription
        ? {
            code: b.subscription.planCode,
            name: b.subscription.planName,
            status: b.subscription.status,
            trialEndsAt: b.subscription.trialEndsAt ?? null,
            featureKeys: b.subscription.featureKeys,
            branchLimit: b.subscription.branchLimit,
          }
        : null,
    });
  }
  return memberships;
}

function ensureTokenProviderBound(): void {
  if (!unbindTokenProvider) {
    unbindTokenProvider = bindApiAuthTokenProvider(() => accessToken);
    // Lets apiRequestOrThrow rotate an expired access token via the refresh
    // cookie and retry once, instead of surfacing a bare 401.
    setAuthRefreshHandler(() => refreshAccessTokenOnly());
  }
}

function clearTokens(): void {
  accessToken = null;
  accessTokenExpiresAt = 0;
  unbindTokenProvider?.();
  unbindTokenProvider = null;
}

/**
 * Sign in with email/password. Returns the session snapshot; throws
 * ApiHttpError/ApiRequestError on failure (caller maps to UI errors).
 */
export async function apiSignIn(email: string, password: string): Promise<ApiSession> {
  const res = await apiLogin({ email, password });
  accessToken = res.accessToken;
  accessTokenExpiresAt = Date.now() + res.expiresIn * 1000;
  ensureTokenProviderBound();

  const memberships = await membershipsFromServer();
  return {
    user: await sessionUserWithPlatformRole({
      id: res.user.id,
      displayName: res.user.displayName,
      email: res.user.email,
      preferredLocale: res.user.preferredLocale,
    }),
    memberships,
  };
}

/**
 * Best-effort enrichment of a SessionUser with the server-side platform
 * role. The login/onboarding payloads do not carry it; /auth/me does.
 * Failures degrade to platformRole: null — the platform guard on the API
 * remains authoritative either way.
 */
async function sessionUserWithPlatformRole(user: SessionUser): Promise<SessionUser> {
  try {
    const me = await apiGetMe();
    return { ...user, platformRole: me.platformRole ?? null };
  } catch {
    return { ...user, platformRole: null };
  }
}

/**
 * Adopt an already-issued API session — used by the public
 * POST /v1/businesses/onboarding flow, which returns an access token and
 * sets the refresh cookie without a separate login call. Memberships are
 * still rebuilt from the server so the session snapshot is authoritative.
 */
export async function adoptApiSession(input: {
  accessToken: string;
  expiresIn?: number;
  user: SessionUser;
}): Promise<ApiSession> {
  accessToken = input.accessToken;
  accessTokenExpiresAt = Date.now() + (input.expiresIn ?? 900) * 1000;
  ensureTokenProviderBound();
  const memberships = await membershipsFromServer();
  return { user: await sessionUserWithPlatformRole(input.user), memberships };
}

/** Why a session restore could not complete (never conflated with logout). */
export type ApiRestoreErrorKind = 'network' | 'server' | 'http';

export type ApiRestoreResult =
  | { status: 'authenticated'; session: ApiSession }
  | { status: 'unauthenticated' }
  | { status: 'error'; kind: ApiRestoreErrorKind };

/**
 * 401 = bad/expired credentials; 400 = no refresh token supplied (missing
 * cookie). Both mean "no usable session" — everything else is an error the
 * UI must surface instead of silently logging the user out.
 */
function isUnauthenticatedError(error: unknown): boolean {
  return error instanceof ApiHttpError && (error.status === 401 || error.status === 400);
}

function classifyRestoreError(error: unknown): ApiRestoreErrorKind {
  if (error instanceof ApiRequestError) return 'network';
  if (error instanceof ApiHttpError && error.status >= 500) return 'server';
  return 'http';
}

/** Refresh only the access token (no membership refetch) for logout. */
async function refreshAccessTokenOnly(): Promise<string | null> {
  try {
    const res = await apiRefresh();
    accessToken = res.accessToken;
    accessTokenExpiresAt = Date.now() + res.expiresIn * 1000;
    ensureTokenProviderBound();
    return accessToken;
  } catch {
    return null;
  }
}

/**
 * Restore a session from the httpOnly refresh cookie with an explicit
 * outcome: authenticated / unauthenticated / recoverable error. Network
 * failures and 5xx responses are reported as errors — never disguised as
 * a signed-out state.
 */
export async function restoreApiSession(): Promise<ApiRestoreResult> {
  let res: { accessToken: string; expiresIn: number };
  try {
    res = await apiRefresh();
  } catch (error) {
    if (isUnauthenticatedError(error)) {
      clearTokens();
      return { status: 'unauthenticated' };
    }
    return { status: 'error', kind: classifyRestoreError(error) };
  }
  accessToken = res.accessToken;
  accessTokenExpiresAt = Date.now() + res.expiresIn * 1000;
  ensureTokenProviderBound();

  try {
    const memberships = await membershipsFromServer();
    // User identity: /auth/me exists on the backend; fall back gracefully.
    let sessionUser: SessionUser = { id: '', displayName: 'User' };
    try {
      const me = await apiGetMe();
      sessionUser = {
        id: me.id,
        displayName: me.displayName,
        email: me.email,
        preferredLocale: me.preferredLocale,
        platformRole: me.platformRole ?? null,
      };
    } catch {
      // /auth/me unavailable → session still usable via memberships.
    }
    return { status: 'authenticated', session: { user: sessionUser, memberships } };
  } catch (error) {
    // Refresh succeeded but membership loading failed — the token stays
    // valid in memory; the caller shows a retryable error, not logout.
    return { status: 'error', kind: classifyRestoreError(error) };
  }
}

/**
 * Restore a session from the httpOnly refresh cookie. Returns null when no
 * valid session exists OR when restoration fails — callers needing to
 * distinguish the cases must use restoreApiSession() instead.
 */
export async function apiRestoreSession(): Promise<ApiSession | null> {
  const result = await restoreApiSession();
  return result.status === 'authenticated' ? result.session : null;
}

/** Refresh the access token if expired; returns the current token or null. */
export async function ensureFreshAccessToken(): Promise<string | null> {
  if (accessToken && Date.now() < accessTokenExpiresAt - 30_000) return accessToken;
  const restored = await apiRestoreSession();
  return restored ? accessToken : null;
}

/** Re-fetch memberships after onboarding/business changes (api mode). */
export async function refreshApiMemberships(): Promise<SessionMembership[] | null> {
  if (!accessToken) return null;
  try {
    return await membershipsFromServer();
  } catch {
    return null;
  }
}

/**
 * Sign out: revoke the session server-side (cookie transport), clear memory.
 *
 * The logout route sits behind JwtAuthGuard — with an expired access token
 * it would 401 BEFORE the refresh cookie is cleared, silently leaving a
 * live session that restores on next load. So we refresh the access token
 * first, but only when the current one is missing or inside the expiry
 * skew window (a still-valid token skips the extra round-trip). When no
 * token can be obtained the server session is already unusable or the
 * network is down — apiLogout would 401 regardless, so local state is
 * cleared without the doomed call.
 */
export async function apiSignOut(): Promise<void> {
  try {
    const hasFreshToken = accessToken !== null && Date.now() < accessTokenExpiresAt - 30_000;
    const token = hasFreshToken ? accessToken : await refreshAccessTokenOnly();
    if (token) await apiLogout();
  } catch {
    // Best-effort revocation — local state is cleared regardless. If the
    // network is down the arp_rt cookie may survive; the next restore will
    // either succeed (user was never really signed out server-side) or fail
    // cleanly — it is never silently treated as a fresh login.
  } finally {
    clearTokens();
  }
}

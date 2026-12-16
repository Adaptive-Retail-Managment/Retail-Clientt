import {
  apiGetBusinessContext,
  apiListMyBusinesses,
  apiLogin,
  apiLogout,
  apiRefresh,
  bindApiAuthTokenProvider,
} from './api-auth';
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
  BUSINESS_ADMIN: 'business_admin',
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
    memberships.push({ businessId: b.businessId, role, branchIds });
  }
  return memberships;
}

function ensureTokenProviderBound(): void {
  if (!unbindTokenProvider) {
    unbindTokenProvider = bindApiAuthTokenProvider(() => accessToken);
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
    user: { id: res.user.id, displayName: res.user.displayName, email: res.user.email },
    memberships,
  };
}

/**
 * Restore a session from the httpOnly refresh cookie. Returns null when no
 * valid session exists — never throws for the "not signed in" case.
 */
export async function apiRestoreSession(): Promise<ApiSession | null> {
  try {
    const res = await apiRefresh();
    accessToken = res.accessToken;
    accessTokenExpiresAt = Date.now() + res.expiresIn * 1000;
    ensureTokenProviderBound();
    const memberships = await membershipsFromServer();
    // User identity: /auth/me exists on the backend; fall back gracefully.
    let sessionUser: SessionUser = { id: '', displayName: 'User' };
    try {
      const { apiRequestOrThrow } = await import('./api-client');
      const me = await apiRequestOrThrow<{ id: string; email: string; fullName: string }>(
        '/api/v1/auth/me',
      );
      if (me && typeof me === 'object' && 'id' in me) {
        sessionUser = { id: me.id, displayName: me.fullName, email: me.email };
      }
    } catch {
      // /auth/me unavailable → session still usable via memberships.
    }
    return { user: sessionUser, memberships };
  } catch {
    clearTokens();
    return null;
  }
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

/** Sign out: revoke the session server-side (cookie transport), clear memory. */
export async function apiSignOut(): Promise<void> {
  try {
    await apiLogout();
  } catch {
    // Best-effort revocation — local state is cleared regardless.
  } finally {
    clearTokens();
  }
}

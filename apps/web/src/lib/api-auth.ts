import {
  apiRequestOrThrow,
  setAuthTokenProvider,
  unwrapData,
  type ApiRequestError,
} from './api-client';

/**
 * Typed client for the authentication and workspace-context endpoints
 * documented in Retail-Server `docs/api/API_ARCHITECTURE.md` §12.1–12.3.
 *
 * STATUS: contract documented, server NOT implemented — every call here will
 * currently fail with a transport or HTTP error. This module is the prepared
 * integration boundary only; nothing wires it into SessionProvider or the
 * demo login flow. Do not treat it as working authentication.
 *
 * Contract notes honored here:
 * - All business paths live under `/api/v1` (global `api` prefix + version).
 * - Success bodies use the `{ data }` envelope — unwrapped via unwrapData().
 * - Business/branch context travels in the URL path, never in headers.
 * - The refresh token is an httpOnly cookie (web) — the client never sees or
 *   stores it; only the short-lived access token stays in memory.
 * - Errors are RFC 9457 problem documents; apiRequestOrThrow surfaces them as
 *   ApiHttpError with `kind`, `code` and `correlationId`.
 */

const API_V1 = '/api/v1';

export interface ApiSessionUser {
  id: string;
  email: string;
  displayName: string;
}

export interface ApiLoginResponse {
  accessToken: string;
  /** Seconds until the access token expires (contract example: 900). */
  expiresIn: number;
  user: ApiSessionUser;
}

export interface ApiMyBusiness {
  businessId: string;
  name: string;
  businessType: string;
  role: string;
  /** 'all' or an explicit list of authorized branch ids. */
  branchAccess: 'all' | string[];
  lastUsedAt?: string;
}

export interface ApiBusinessContext {
  business: { id: string; name: string; businessType: string };
  membership: { role: string; branchAccess: 'all' | string[] };
  branches: { id: string; name: string; code?: string }[];
  capabilities: string[];
  /** Navigation-shaping only — the server re-checks every request. */
  permissions: string[];
}

export interface ApiCreateBusinessInput {
  name: string;
  businessType: string;
  currency: string;
  timezone: string;
  firstBranch: { name: string; code: string };
}

export interface ApiCreateBusinessResponse {
  business: { id: string; name: string; businessType: string; status: string };
  membership: { id: string; role: string; branchAccess: string };
  branch: { id: string; name: string; code: string };
}

/** POST /v1/auth/login — public, rate-limited. Generic 401 on bad credentials. */
export async function apiLogin(credentials: {
  email: string;
  password: string;
}): Promise<ApiLoginResponse> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/auth/login`, {
    method: 'POST',
    body: credentials,
  });
  return unwrapData<ApiLoginResponse>(body);
}

/**
 * POST /v1/auth/refresh — the refresh token travels via httpOnly cookie, so
 * this call needs no body and no stored secret. Rotates the session.
 */
export async function apiRefresh(): Promise<{ accessToken: string; expiresIn: number }> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/auth/refresh`, {
    method: 'POST',
  });
  return unwrapData<{ accessToken: string; expiresIn: number }>(body);
}

/** POST /v1/auth/logout — revokes the current session family server-side. */
export async function apiLogout(): Promise<void> {
  await apiRequestOrThrow<unknown>(`${API_V1}/auth/logout`, { method: 'POST' });
}

/** GET /v1/me/businesses — memberships for the signed-in user. */
export async function apiListMyBusinesses(): Promise<ApiMyBusiness[]> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/me/businesses`);
  return unwrapData<ApiMyBusiness[]>(body);
}

/**
 * GET /v1/businesses/{businessId}/context — branches, capabilities and
 * navigation permissions for the selected workspace. A revoked membership
 * returns 404 on the next business call.
 */
export async function apiGetBusinessContext(businessId: string): Promise<ApiBusinessContext> {
  const body = await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/context`,
  );
  return unwrapData<ApiBusinessContext>(body);
}

/** POST /v1/businesses — creates a business; creator becomes Owner. */
export async function apiCreateBusiness(
  input: ApiCreateBusinessInput,
): Promise<ApiCreateBusinessResponse> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/businesses`, {
    method: 'POST',
    body: input,
  });
  return unwrapData<ApiCreateBusinessResponse>(body);
}

/**
 * Bridge between a future real session and the API client: registers a
 * provider that returns the current in-memory access token (or null). The
 * token must NEVER be persisted to localStorage — the contract keeps it in
 * memory and the refresh token in an httpOnly cookie / OS vault.
 */
export function bindApiAuthTokenProvider(getAccessToken: () => string | null): () => void {
  setAuthTokenProvider(getAccessToken);
  return () => setAuthTokenProvider(undefined);
}

export type { ApiRequestError };

import {
  apiRequestOrThrow,
  ApiHttpError,
  setAuthTokenProvider,
  type ApiRequestError,
} from './api-client';

/**
 * Typed client for the authentication and workspace-context endpoints
 * (Retail-Server `apps/api/src/identity` + `src/business`).
 *
 * Transport notes (aligned with the implemented backend):
 * - Access token: short-lived Bearer JWT kept in memory only — registered via
 *   `bindApiAuthTokenProvider`. Never persisted to localStorage.
 * - Refresh token: httpOnly `arp_rt` cookie set by the server on login/refresh
 *   (web). The desktop main process may pass it in the request body instead.
 * - Backend success bodies are currently BARE payloads (no `{data}` envelope
 *   yet — a global envelope interceptor is a pending backend change). The
 *   tolerant `unwrap` below accepts both shapes so this client keeps working
 *   when the envelope lands.
 * - Errors are problem-details documents; apiRequestOrThrow surfaces them as
 *   ApiHttpError with `kind`, `code` and `correlationId`.
 */

const API_V1 = '/api/v1';

/** Accept `{data: T}` envelope or a bare `T` body (backend transition period). */
function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

export interface ApiSessionUser {
  id: string;
  email: string;
  displayName: string;
  /** Server-persisted UI language preference (P10). */
  preferredLocale?: string;
  /** Platform-level role code (e.g. 'PLATFORM_OWNER'); null for business users. */
  platformRole?: string | null;
}

interface ApiLoginWireUser {
  id: string;
  email: string;
  fullName: string;
  preferredLocale?: string;
}

export interface ApiLoginResponse {
  accessToken: string;
  /** Seconds until the access token expires (JWT_ACCESS_EXPIRY, default 900). */
  expiresIn: number;
  user: ApiSessionUser;
}

/** Plan entitlement summary from GET /v1/me/businesses (server-enforced). */
export interface ApiPlanSubscription {
  planCode: string;
  planName: string;
  status: string;
  trialEndsAt?: string | null;
  /** Backend PlanFeature keys (snake_case): purchasing, employees, … */
  featureKeys: string[];
  /** Active-branch quota; null = unlimited or no 'branches' feature. */
  branchLimit: number | null;
}

export interface ApiMyBusiness {
  businessId: string;
  name: string;
  businessType: string;
  /** System role code: OWNER | MANAGER | CASHIER | SELLER. */
  role: string;
  /** 'all' or an explicit list of authorized branch ids. */
  branchAccess: 'all' | string[];
  lastUsedAt?: string | null;
  /** null = business has no subscription; absent on older payloads. */
  subscription?: ApiPlanSubscription | null;
}

/** Mirrors GET /v1/businesses/{id}/context (business module BusinessContextDto). */
export interface ApiBusinessContext {
  business: {
    id: string;
    name: string;
    slug: string;
    type: string;
    status: string;
    defaultCurrency: string;
    timezone: string;
  };
  membership: {
    id: string;
    roleCode: string;
    roleName: string;
    isOwner: boolean;
    status: string;
    joinedAt?: string | null;
  };
  branches: { id: string; businessId: string; name: string; code: string; isActive: boolean }[];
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
  membership: { id: string; role: string; branchAccess: 'all' | string[] };
  branch: { id: string; name: string; code: string };
}

/**
 * POST /v1/businesses/onboarding — the PUBLIC combined endpoint: registers
 * the owner account, creates the first business + default branch + OWNER
 * membership in one transaction, and returns an access token. The refresh
 * token travels only via the httpOnly `arp_rt` cookie (stripped from the
 * body by the controller), so session restore works immediately after.
 */
export interface ApiOnboardBusinessInput {
  name: string;
  /** Lowercase-hyphen slug, unique across the platform (client-generated). */
  slug: string;
  type: 'GROCERY' | 'FASHION' | 'PHARMACY' | 'COSMETICS';
  ownerEmail: string;
  /** Full owner name — split server-side into firstName/lastName columns. */
  ownerFullName: string;
  ownerPassword: string;
  /** Optional owner phone; unique when provided. Omit when absent. */
  ownerPhone?: string;
  /**
   * Client-generated idempotency key. The backend derives a deterministic
   * business slug and replays the stored response, so network retries never
   * create a duplicate business.
   */
  idempotencyKey?: string;
  defaultBranchName: string;
  defaultBranchCode: string;
  defaultCurrency?: string;
  timezone?: string;
  planCode: string;
  billingCycle: 'MONTHLY' | 'ANNUAL';
}

export interface ApiOnboardBusinessResponse {
  business: { id: string; name: string; slug: string; type: string; status: string };
  branch: { id: string; name: string; code: string };
  membership: { id: string; userId: string; roleCode: string; isOwner: boolean };
  tokens: { accessToken: string; expiresIn?: number };
}

/** POST /v1/auth/login — public, rate-limited. Generic 401 on bad credentials. */
export async function apiLogin(credentials: {
  email: string;
  password: string;
}): Promise<ApiLoginResponse> {
  const body = await apiRequestOrThrow<{
    accessToken: string;
    expiresIn?: number;
    user: ApiLoginWireUser;
  }>(`${API_V1}/auth/login`, {
    method: 'POST',
    body: credentials,
  });
  const data = unwrap<{
    accessToken: string;
    expiresIn?: number;
    user: ApiLoginWireUser;
  }>(body);
  return {
    accessToken: data.accessToken,
    expiresIn: data.expiresIn ?? 900,
    user: {
      id: data.user.id,
      email: data.user.email,
      displayName: data.user.fullName,
      preferredLocale: data.user.preferredLocale,
    },
  };
}

/**
 * POST /v1/auth/forgot-password — always resolves (anti-enumeration): the
 * server returns the same generic message whether or not the email exists.
 */
export async function apiForgotPassword(email: string): Promise<{ message: string }> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/auth/forgot-password`, {
    method: 'POST',
    body: { email },
  });
  return unwrap<{ message: string }>(body);
}

/**
 * POST /v1/auth/reset-password — exchanges the emailed token for a new
 * password. On success the server revokes all of the user's sessions.
 */
export async function apiResetPassword(
  token: string,
  newPassword: string,
): Promise<{ success: boolean; message: string }> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/auth/reset-password`, {
    method: 'POST',
    body: { token, newPassword },
  });
  return unwrap<{ success: boolean; message: string }>(body);
}

/** GET /v1/auth/me — current user profile incl. preferredLocale + platformRole. */
export async function apiGetMe(): Promise<ApiSessionUser & { fullName?: string }> {
  const body = await apiRequestOrThrow<{
    id: string;
    email: string;
    fullName: string;
    preferredLocale?: string;
    platformRole?: string | null;
  }>(`${API_V1}/auth/me`);
  const data = unwrap<{
    id: string;
    email: string;
    fullName: string;
    preferredLocale?: string;
    platformRole?: string | null;
  }>(body);
  return {
    id: data.id,
    email: data.email,
    displayName: data.fullName,
    fullName: data.fullName,
    preferredLocale: data.preferredLocale,
    platformRole: data.platformRole ?? null,
  };
}

/** PATCH /v1/auth/me — persist the user's UI language preference. */
export async function apiUpdateLocale(locale: string): Promise<{ preferredLocale: string }> {
  const body = await apiRequestOrThrow<{ preferredLocale?: string }>(`${API_V1}/auth/me`, {
    method: 'PATCH',
    body: { locale },
  });
  const data = unwrap<{ preferredLocale?: string }>(body);
  return { preferredLocale: data.preferredLocale ?? locale };
}

/**
 * POST /v1/auth/refresh — rotation-based. Web clients authenticate via the
 * httpOnly `arp_rt` cookie (credentials included by the browser); the
 * optional body token supports the desktop main-process flow.
 */
export async function apiRefresh(refreshToken?: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  const body = await apiRequestOrThrow<{
    accessToken: string;
    expiresIn?: number;
    refreshToken?: string;
  }>(`${API_V1}/auth/refresh`, {
    method: 'POST',
    body: refreshToken ? { refreshToken } : undefined,
  });
  const data = unwrap<{ accessToken: string; expiresIn?: number }>(body);
  return { accessToken: data.accessToken, expiresIn: data.expiresIn ?? 900 };
}

/** POST /v1/auth/logout — revokes the session (cookie or body transport). */
export async function apiLogout(refreshToken?: string): Promise<void> {
  await apiRequestOrThrow<unknown>(`${API_V1}/auth/logout`, {
    method: 'POST',
    body: refreshToken ? { refreshToken } : undefined,
  });
}

/** POST /v1/auth/verify-email — verifies email with 6-digit code. */
export async function apiVerifyEmail(code: string): Promise<{ message: string }> {
  const body = await apiRequestOrThrow<{ success?: boolean; message: string }>(
    `${API_V1}/auth/verify-email`,
    {
      method: 'POST',
      body: { code },
    },
  );
  const result = unwrap<{ success?: boolean; message: string }>(body);
  // The backend returns HTTP 200 with { success: false } for an invalid or
  // expired code — surface that as an error so callers don't proceed.
  if (result.success === false) {
    throw new ApiHttpError(400, 'validation', result.message || 'Invalid verification code');
  }
  return result;
}

/** GET /v1/auth/availability — public check whether an email or phone is taken. */
export async function apiCheckAvailability(params: {
  email?: string;
  phone?: string;
}): Promise<{ emailTaken: boolean; phoneTaken: boolean }> {
  const query = new URLSearchParams();
  if (params.email?.trim()) query.set('email', params.email.trim().toLowerCase());
  if (params.phone?.trim()) query.set('phone', params.phone.trim().replace(/\s+/g, ''));
  const body = await apiRequestOrThrow<{ emailTaken: boolean; phoneTaken: boolean }>(
    `${API_V1}/auth/availability?${query.toString()}`,
    { method: 'GET' },
  );
  return unwrap<{ emailTaken: boolean; phoneTaken: boolean }>(body);
}

/** POST /v1/auth/resend-verification — resends verification code. */
export async function apiResendVerification(email: string): Promise<{ message: string }> {
  const body = await apiRequestOrThrow<{ message: string }>(`${API_V1}/auth/resend-verification`, {
    method: 'POST',
    body: { email },
  });
  return unwrap<{ message: string }>(body);
}

/** GET /v1/me/businesses — memberships for the signed-in user. */
export async function apiListMyBusinesses(): Promise<ApiMyBusiness[]> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/me/businesses`);
  return unwrap<ApiMyBusiness[]>(body);
}

export interface ApiPortfolioBusiness {
  businessId: string;
  name: string;
  slug: string;
  businessType: string;
  status: string;
  role: string;
  isOwner: boolean;
  joinedAt: string | null;
  subscription: {
    planCode: string;
    planName: string;
    status: string;
    billingCycle: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
  } | null;
}

export interface ApiPortfolio {
  businesses: ApiPortfolioBusiness[];
  discount: {
    eligibleBusinesses: number;
    discountPercent: number;
    tiers: { minBusinesses: number; discountPercent: number }[];
  };
}

/** GET /v1/me/portfolio — owner portfolio + multi-business discount tier. */
export async function apiGetPortfolio(): Promise<ApiPortfolio> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/me/portfolio`);
  return unwrap<ApiPortfolio>(body);
}

/**
 * GET /v1/businesses/{businessId}/context — branches, permissions and
 * membership for the selected workspace. A revoked membership returns 403/404
 * on the next business call.
 */
export async function apiGetBusinessContext(businessId: string): Promise<ApiBusinessContext> {
  const body = await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/context`,
  );
  return unwrap<ApiBusinessContext>(body);
}

/** POST /v1/businesses — creates a business; creator becomes Owner. */
export async function apiCreateBusiness(
  input: ApiCreateBusinessInput,
): Promise<ApiCreateBusinessResponse> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/businesses`, {
    method: 'POST',
    body: input,
  });
  return unwrap<ApiCreateBusinessResponse>(body);
}

/** POST /v1/businesses/onboarding — public register + first business. */
export async function apiOnboardBusiness(
  input: ApiOnboardBusinessInput,
): Promise<ApiOnboardBusinessResponse> {
  const body = await apiRequestOrThrow<unknown>(`${API_V1}/businesses/onboarding`, {
    method: 'POST',
    body: input,
  });
  return unwrap<ApiOnboardBusinessResponse>(body);
}

/**
 * GET /v1/businesses/{id}/reports/{report} — inventory report rows.
 * `report` is a path suffix like 'inventory/stock-balance'. The response is
 * `{ meta, data: T[] }`; callers unwrap `.data`.
 */
export async function apiGetReportData<T>(
  businessId: string,
  report: string,
  branchId?: string | null,
): Promise<T[]> {
  const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
  const body = await apiRequestOrThrow<unknown>(
    `${API_V1}/businesses/${encodeURIComponent(businessId)}/reports/${report}${qs}`,
  );
  const unwrapped = unwrap<{ data?: T[] } & Record<string, unknown>>(body);
  return Array.isArray(unwrapped.data) ? unwrapped.data : [];
}

/**
 * Bridge between a real session and the API client: registers a provider that
 * returns the current in-memory access token (or null). The token must NEVER
 * be persisted to localStorage — refresh rides the httpOnly cookie / OS vault.
 */
export function bindApiAuthTokenProvider(getAccessToken: () => string | null): () => void {
  setAuthTokenProvider(getAccessToken);
  return () => setAuthTokenProvider(undefined);
}

export type { ApiRequestError };

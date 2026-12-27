import { resolveApiBaseUrl } from './api-config';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  body: T | null;
}

export type ApiErrorKind = 'timeout' | 'network' | 'aborted' | 'config';

/** Typed failure for requests that never produced an HTTP response. */
export class ApiRequestError extends Error {
  readonly kind: ApiErrorKind;

  constructor(kind: ApiErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ApiRequestError';
    this.kind = kind;
  }
}

/** @deprecated Use ApiRequestError; kept for compatibility with existing imports. */
export class ApiUnreachableError extends ApiRequestError {
  constructor(message: string, options?: { cause?: unknown }) {
    super('network', message, options);
    this.name = 'ApiUnreachableError';
  }
}

export type ApiHttpErrorKind =
  | 'unauthorized' // 401
  | 'forbidden' // 403
  | 'not_found' // 404
  | 'conflict' // 409
  | 'validation' // 422 (and other 4xx)
  | 'server' // 5xx
  | 'http'; // any other non-2xx

/** Typed failure for responses that DID arrive but were not successful. */
export class ApiHttpError extends Error {
  readonly status: number;
  readonly kind: ApiHttpErrorKind;
  /** Parsed error body when the server returned one (shape is contract-defined). */
  readonly body: unknown;
  /** Stable machine code from the RFC 9457 problem document, when present. */
  readonly code?: string;
  /** Correlation id for support/tracing, when the server provides one. */
  readonly correlationId?: string;

  constructor(
    status: number,
    kind: ApiHttpErrorKind,
    message: string,
    body?: unknown,
    problem?: Pick<ApiProblemDetails, 'code' | 'correlationId'>,
  ) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.kind = kind;
    this.body = body;
    this.code = problem?.code;
    this.correlationId = problem?.correlationId;
  }
}

/** Map an HTTP status to a stable error kind for consistent handling. */
export function httpErrorKind(status: number): ApiHttpErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 422 || (status >= 400 && status < 500)) return 'validation';
  if (status >= 500) return 'server';
  return 'http';
}

/**
 * RFC 9457 problem-details fields the API contract defines
 * (Retail-Server docs/api/API_ARCHITECTURE.md §6). `code` is the stable
 * branch key; `title`/`detail` are human-facing and may be localized.
 */
export interface ApiProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  correlationId?: string;
  errors?: { field?: string; code?: string; message?: string }[];
}

/** Extract problem-details fields from an error response body, if present. */
export function parseProblemDetails(body: unknown): ApiProblemDetails | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  // Problem docs always carry `status` or `code`; a bare `{data: ...}` success
  // envelope is not a problem document.
  if (typeof b.code !== 'string' && typeof b.status !== 'number' && !b.title) return null;
  return {
    type: typeof b.type === 'string' ? b.type : undefined,
    title: typeof b.title === 'string' ? b.title : undefined,
    status: typeof b.status === 'number' ? b.status : undefined,
    detail: typeof b.detail === 'string' ? b.detail : undefined,
    code: typeof b.code === 'string' ? b.code : undefined,
    correlationId: typeof b.correlationId === 'string' ? b.correlationId : undefined,
    errors: Array.isArray(b.errors) ? (b.errors as ApiProblemDetails['errors']) : undefined,
  };
}

/** Build an ApiHttpError from a non-2xx response, attaching problem details. */
export function apiHttpErrorFromResponse(status: number, body: unknown): ApiHttpError {
  const problem = parseProblemDetails(body);
  const message = problem?.detail ?? problem?.title ?? `Request failed with status ${status}`;
  return new ApiHttpError(status, httpErrorKind(status), message, body, problem ?? undefined);
}

/**
 * Successful API responses use a `data` envelope (contract §5). This unwraps
 * it; a body without a `data` member is a contract violation, not data.
 */
export function unwrapData<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  throw new ApiContractError('Response did not match the { data } envelope contract');
}

/** Thrown when a response body violates the documented envelope/problem shape. */
export class ApiContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiContractError';
  }
}

/**
 * apiRequest variant for business endpoints: throws ApiHttpError (with
 * problem-details `code`/`correlationId` attached) on any non-2xx status
 * instead of returning `{ ok: false }`. Returns the parsed body on success —
 * callers unwrap the `data` envelope with unwrapData() or their own mapper.
 * Transport failures still surface as ApiRequestError.
 */
export async function apiRequestOrThrow<T>(
  path: string,
  options: Parameters<typeof apiRequest<T>>[1] = {},
): Promise<T | null> {
  const result = await apiRequest<T>(path, options);
  if (result.ok) return result.body;

  // Expired access token → rotate once via the refresh cookie and retry.
  // Only attempted when a token was actually sent (public endpoints like
  // login must surface their own 401 untouched) and at most once per call.
  if (result.status === 401 && authTokenProvider?.() && authRefreshHandler) {
    const refreshed = await authRefreshHandler().catch(() => null);
    if (refreshed) {
      const retry = await apiRequest<T>(path, options);
      if (retry.ok) return retry.body;
      throw apiHttpErrorFromResponse(retry.status, retry.body);
    }
  }
  throw apiHttpErrorFromResponse(result.status, result.body);
}

export { ApiConfigError } from './api-config';

/**
 * Optional auth hook. The authentication mechanism is a pending backend
 * contract; when the server defines it, register a provider that returns the
 * current access token (or null). Requests then carry `Authorization: Bearer`.
 */
let authTokenProvider: (() => string | null) | undefined;

export function setAuthTokenProvider(provider: (() => string | null) | undefined): void {
  authTokenProvider = provider;
}

/**
 * Optional refresh hook for expired access tokens. Access JWTs are short-
 * lived (~15 min); without this, any request made after expiry fails 401
 * until the next full session restore. The provider (api-session) registers
 * a handler that rotates the token via the httpOnly refresh cookie.
 */
let authRefreshHandler: (() => Promise<string | null>) | undefined;

export function setAuthRefreshHandler(
  handler: (() => Promise<string | null>) | undefined,
): void {
  authRefreshHandler = handler;
}

function requestId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Returns the parsed body for any HTTP status (probes use 503 meaningfully).
 * Throws ApiRequestError when the request could not complete:
 *  - 'timeout'  — exceeded timeoutMs
 *  - 'network'  — connection/DNS/CORS failure
 *  - 'aborted'  — caller cancelled via the supplied signal
 *  - 'config'   — API base URL could not be resolved (see api-config.ts)
 */
export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
    timeoutMs?: number;
    signal?: AbortSignal;
    validate?: (body: unknown) => T | null;
  } = {},
): Promise<ApiResult<T>> {
  const {
    method = 'GET',
    body,
    headers: extraHeaders,
    timeoutMs = 5000,
    signal: externalSignal,
    validate,
  } = options;

  let baseUrl: string;
  try {
    baseUrl = await resolveApiBaseUrl();
  } catch (error) {
    throw new ApiRequestError(
      'config',
      error instanceof Error ? error.message : 'API configuration is invalid',
      { cause: error },
    );
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Request-Id': requestId(),
    ...extraHeaders,
  };
  const token = authTokenProvider?.();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    // Multipart upload — the browser sets the boundary; never JSON-encode.
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: payload,
      // Required so the httpOnly refresh cookie (arp_rt) is sent on
      // /v1/auth/refresh and cleared on logout. SameSite=Lax + CORS
      // credentials are configured on the API.
      credentials: 'include',
      signal: controller.signal,
    });
    // The API contract is JSON-only. When the backend is not deployed,
    // same-origin /api/* requests can be answered by a static host's SPA
    // fallback or error page (HTML/text) instead of the API — surface that
    // as an honest transport failure rather than a contract/parse error.
    // Responses with no Content-Type (e.g. 204) are left alone.
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType !== '' && !contentType.includes('json')) {
      throw new ApiRequestError(
        'network',
        `API endpoint ${path} returned ${contentType} instead of JSON — the backend is not reachable at the configured origin`,
      );
    }
    const raw: unknown = await response.json().catch(() => null);
    const body = validate ? validate(raw) : (raw as T | null);

    return { ok: response.ok, status: response.status, body };
  } catch (error) {
    // DOMException is not `instanceof Error` in every DOM implementation, so
    // detect aborts by name rather than by class.
    const errorName = (error as { name?: unknown } | null)?.name;
    if (errorName === 'AbortError') {
      throw new ApiRequestError(
        timedOut ? 'timeout' : 'aborted',
        timedOut ? `Request timed out after ${timeoutMs}ms` : 'Request was cancelled',
        { cause: error },
      );
    }
    const reason = error instanceof Error ? error.message : 'Unknown network error';
    throw new ApiRequestError('network', reason, { cause: error });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

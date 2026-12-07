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

  constructor(status: number, kind: ApiHttpErrorKind, message: string, body?: unknown) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.kind = kind;
    this.body = body;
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
  let payload: string | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: payload,
      signal: controller.signal,
    });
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

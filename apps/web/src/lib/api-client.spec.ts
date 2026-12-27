import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  apiRequestOrThrow,
  apiHttpErrorFromResponse,
  parseProblemDetails,
  setAuthTokenProvider,
  setAuthRefreshHandler,
  unwrapData,
  ApiContractError,
  ApiHttpError,
} from './api-client';
import { resetApiConfigCache } from './api-config';
import type { DesktopApi } from '@arp/contracts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setAuthTokenProvider(undefined);
  setAuthRefreshHandler(undefined);
  resetApiConfigCache();
  delete window.desktop;
});

describe('apiRequest', () => {
  it('returns parsed body and status for any HTTP status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse({ ok: 1 }, 503))),
    );

    const result = await apiRequest<{ ok: number }>('/ready');

    expect(result.ok).toBe(false);
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ ok: 1 });
  });

  it('classifies connection failures as network errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    );

    await expect(apiRequest('/health')).rejects.toMatchObject({
      name: 'ApiRequestError',
      kind: 'network',
    });
  });

  it('classifies exceeding the timeout as a timeout error', async () => {
    vi.useFakeTimers();
    // Mimic real fetch: the promise only settles when the abort signal fires.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      ),
    );

    const pending = apiRequest('/health', { timeoutMs: 50 });
    const assertion = expect(pending).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
  });

  it('classifies caller cancellation as aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new DOMException('Aborted', 'AbortError'))),
    );

    await expect(apiRequest('/health', { signal: controller.signal })).rejects.toMatchObject({
      kind: 'aborted',
    });
  });

  it('uses the desktop runtime API base URL when provided', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);
    window.desktop = {
      getRuntimeConfig: () =>
        Promise.resolve({
          apiBaseUrl: 'https://api.example.com',
          environment: 'production',
          isPackaged: true,
        }),
    } as unknown as DesktopApi;

    await apiRequest('/health');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/health',
      expect.objectContaining({ headers: expect.any(Object) }),
    );
  });

  it('sends the auth token only when a provider is registered', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);

    setAuthTokenProvider(() => 'token-123');
    await apiRequest('/health');
    const firstCall = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(firstCall[1]).toMatchObject({
      headers: expect.objectContaining({ Authorization: 'Bearer token-123' }),
    });

    setAuthTokenProvider(undefined);
    await apiRequest('/health');
    const secondCall = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    const headers = secondCall[1].headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it('runs the response validator and surfaces null for invalid bodies', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse({ wrong: true }))),
    );

    const result = await apiRequest<unknown>('/health', {
      validate: (body) => ((body as { ok?: boolean }).ok === true ? body : null),
    });

    expect(result.body).toBeNull();
  });
});

describe('write support & error kinds', () => {
  it('sends method, JSON body and custom headers', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ id: 'x' })));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/sales', {
      method: 'POST',
      body: { a: 1 },
      headers: { 'Idempotency-Key': 'ctx-1' },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/sales');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('ctx-1');
    expect((init.headers as Record<string, string>)['X-Request-Id']).toBeTruthy();
    // httpOnly refresh cookie transport requires credentials on every request.
    expect(init.credentials).toBe('include');
  });

  it('httpErrorKind maps statuses consistently', async () => {
    const { httpErrorKind } = await import('./api-client');
    expect(httpErrorKind(401)).toBe('unauthorized');
    expect(httpErrorKind(403)).toBe('forbidden');
    expect(httpErrorKind(404)).toBe('not_found');
    expect(httpErrorKind(409)).toBe('conflict');
    expect(httpErrorKind(422)).toBe('validation');
    expect(httpErrorKind(500)).toBe('server');
    expect(httpErrorKind(302)).toBe('http');
  });
});

describe('problem details & envelope helpers', () => {
  const problem = {
    type: 'https://errors.arp.example/insufficient-stock',
    title: 'Insufficient stock',
    status: 422,
    detail: 'Branch stock is 1.000 and requested is 2.000.',
    code: 'INSUFFICIENT_STOCK',
    correlationId: 'corr-1',
    errors: [{ field: 'items[0].quantity', code: 'insufficient', message: 'Too many' }],
  };

  it('parseProblemDetails extracts RFC 9457 fields', () => {
    expect(parseProblemDetails(problem)).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      correlationId: 'corr-1',
      status: 422,
    });
  });

  it('parseProblemDetails rejects non-problem bodies', () => {
    expect(parseProblemDetails({ data: { id: 1 } })).toBeNull();
    expect(parseProblemDetails(null)).toBeNull();
    expect(parseProblemDetails('oops')).toBeNull();
  });

  it('apiHttpErrorFromResponse attaches kind, code and correlationId', () => {
    const err = apiHttpErrorFromResponse(422, problem);
    expect(err).toBeInstanceOf(ApiHttpError);
    expect(err.kind).toBe('validation');
    expect(err.code).toBe('INSUFFICIENT_STOCK');
    expect(err.correlationId).toBe('corr-1');
    expect(err.message).toContain('Branch stock');
  });

  it('apiHttpErrorFromResponse falls back to a generic message', () => {
    const err = apiHttpErrorFromResponse(503, null);
    expect(err.kind).toBe('server');
    expect(err.message).toContain('503');
    expect(err.code).toBeUndefined();
  });

  it('unwrapData returns the envelope payload', () => {
    expect(unwrapData<{ id: string }>({ data: { id: 'x' }, page: { page: 1 } })).toEqual({
      id: 'x',
    });
  });

  it('unwrapData throws ApiContractError on a non-envelope body', () => {
    expect(() => unwrapData({ id: 'x' })).toThrow(ApiContractError);
    expect(() => unwrapData(null)).toThrow(ApiContractError);
  });
});

describe('apiRequestOrThrow', () => {
  it('returns the body on 2xx', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse({ data: { ok: 1 } }))),
    );
    await expect(apiRequestOrThrow('/v1/things')).resolves.toEqual({ data: { ok: 1 } });
  });

  it('throws ApiHttpError with problem code on 4xx', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            {
              type: 'https://errors.arp.example/forbidden',
              title: 'Forbidden',
              status: 403,
              code: 'PERMISSION_DENIED',
            },
            403,
          ),
        ),
      ),
    );
    const err = await apiRequestOrThrow('/v1/things').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiHttpError);
    expect((err as ApiHttpError).kind).toBe('forbidden');
    expect((err as ApiHttpError).code).toBe('PERMISSION_DENIED');
  });

  it('still throws ApiRequestError on transport failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('down'))),
    );
    await expect(apiRequestOrThrow('/v1/things')).rejects.toMatchObject({ kind: 'network' });
  });

  it('rotates an expired access token and retries once on 401', async () => {
    let token: string | null = 'expired-token';
    setAuthTokenProvider(() => token);
    const refresh = vi.fn(async () => {
      token = 'fresh-token';
      return token;
    });
    setAuthRefreshHandler(refresh);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ data: { ok: 1 } }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequestOrThrow('/v1/things')).resolves.toEqual({ data: { ok: 1 } });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retryInit = fetchMock.mock.calls[1]![1] as RequestInit;
    expect((retryInit.headers as Record<string, string>).Authorization).toBe('Bearer fresh-token');
  });

  it('does not attempt a refresh on 401 when no token was sent', async () => {
    const refresh = vi.fn(async () => 'fresh-token');
    setAuthRefreshHandler(refresh);
    setAuthTokenProvider(() => null);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse({}, 401))),
    );

    await expect(apiRequestOrThrow('/v1/login')).rejects.toBeInstanceOf(ApiHttpError);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('surfaces the original 401 when the refresh fails', async () => {
    setAuthTokenProvider(() => 'expired-token');
    setAuthRefreshHandler(async () => null);
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({}, 401)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequestOrThrow('/v1/things')).rejects.toBeInstanceOf(ApiHttpError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

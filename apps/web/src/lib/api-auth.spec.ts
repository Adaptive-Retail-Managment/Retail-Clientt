import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiCreateBusiness,
  apiForgotPassword,
  apiGetBusinessContext,
  apiGetMe,
  apiListMyBusinesses,
  apiLogin,
  apiLogout,
  apiOnboardBusiness,
  apiRefresh,
  apiResetPassword,
  apiUpdateLocale,
  bindApiAuthTokenProvider,
} from './api-auth';
import { ApiHttpError, setAuthTokenProvider } from './api-client';
import { resetApiConfigCache } from './api-config';

/**
 * Contract-shape tests for the documented-but-unimplemented auth endpoints.
 * These verify request construction and response mapping ONLY — they do not
 * imply the server exists. All fetch calls are mocked.
 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function envelope(data: unknown): unknown {
  return { data };
}

afterEach(() => {
  vi.unstubAllGlobals();
  setAuthTokenProvider(undefined);
  resetApiConfigCache();
});

describe('apiLogin', () => {
  it('POSTs credentials to /api/v1/auth/login and unwraps the envelope', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          envelope({
            accessToken: 'at-1',
            expiresIn: 900,
            // Backend wire shape uses fullName; the client maps to displayName.
            user: { id: 'u1', email: 'o@x.example', fullName: 'Owner' },
          }),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiLogin({ email: 'o@x.example', password: 'secret' });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/login');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      email: 'o@x.example',
      password: 'secret',
    });
    expect(result.accessToken).toBe('at-1');
    expect(result.user.displayName).toBe('Owner');
  });

  it('accepts a bare (non-envelope) login body during the backend transition', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({
            accessToken: 'at-bare',
            expiresIn: 900,
            user: { id: 'u2', email: 'b@x.example', fullName: 'Bare' },
          }),
        ),
      ),
    );
    const result = await apiLogin({ email: 'b@x.example', password: 'secret' });
    expect(result.accessToken).toBe('at-bare');
    expect(result.user.displayName).toBe('Bare');
  });

  it('surfaces 401 INVALID_CREDENTIALS as a typed ApiHttpError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            {
              title: 'Unauthorized',
              status: 401,
              code: 'INVALID_CREDENTIALS',
              correlationId: 'c-9',
            },
            401,
          ),
        ),
      ),
    );
    const err = (await apiLogin({ email: 'a@b.c', password: 'x' }).catch(
      (e: unknown) => e,
    )) as ApiHttpError;
    expect(err).toBeInstanceOf(ApiHttpError);
    expect(err.kind).toBe('unauthorized');
    expect(err.code).toBe('INVALID_CREDENTIALS');
    expect(err.correlationId).toBe('c-9');
  });
});

describe('session lifecycle endpoints', () => {
  it('apiRefresh POSTs with no body (cookie carries the refresh token)', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(jsonResponse(envelope({ accessToken: 'at-2', expiresIn: 900 }))),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await apiRefresh();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/refresh');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(result.accessToken).toBe('at-2');
  });

  it('apiLogout POSTs to /api/v1/auth/logout', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(envelope({ revoked: true }))));
    vi.stubGlobal('fetch', fetchMock);
    await apiLogout();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/logout');
    expect(init.method).toBe('POST');
  });
});

describe('locale preference endpoints', () => {
  it('apiGetMe GETs /api/v1/auth/me and maps preferredLocale', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          envelope({
            id: 'u1',
            email: 'o@x.example',
            fullName: 'Owner',
            preferredLocale: 'am',
          }),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const me = await apiGetMe();

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/me');
    expect(init.method ?? 'GET').toBe('GET');
    expect(me).toMatchObject({
      id: 'u1',
      displayName: 'Owner',
      preferredLocale: 'am',
    });
  });

  it('apiUpdateLocale PATCHes /api/v1/auth/me with the locale', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(jsonResponse(envelope({ id: 'u1', preferredLocale: 'am' }))),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiUpdateLocale('am');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/me');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ locale: 'am' });
    expect(result).toEqual({ preferredLocale: 'am' });
  });
});

describe('workspace context endpoints', () => {
  it('apiListMyBusinesses GETs /api/v1/me/businesses', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          envelope([
            {
              businessId: 'b1',
              name: 'Selam Mart',
              businessType: 'grocery',
              role: 'owner',
              branchAccess: 'all',
            },
          ]),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const list = await apiListMyBusinesses();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/me/businesses');
    expect(init.method ?? 'GET').toBe('GET');
    expect(list[0]?.businessId).toBe('b1');
  });

  it('apiGetBusinessContext puts the business id in the URL path, not headers', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          envelope({
            business: { id: 'b/1', name: 'X', businessType: 'grocery' },
            membership: { role: 'owner', branchAccess: 'all' },
            branches: [],
            capabilities: [],
            permissions: [],
          }),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await apiGetBusinessContext('b/1');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/businesses/b%2F1/context');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Business-Id']).toBeUndefined();
    expect(headers['X-Branch-Id']).toBeUndefined();
  });

  it('apiCreateBusiness POSTs the documented payload', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          envelope({
            business: { id: 'b9', name: 'New', businessType: 'grocery', status: 'active' },
            membership: { id: 'm1', role: 'owner', branchAccess: 'all' },
            branch: { id: 'br1', name: 'Main', code: 'M-01' },
          }),
          201,
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await apiCreateBusiness({
      name: 'New',
      businessType: 'grocery',
      currency: 'ETB',
      timezone: 'Africa/Addis_Ababa',
      firstBranch: { name: 'Main', code: 'M-01' },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/businesses');
    expect(JSON.parse(init.body as string).firstBranch.code).toBe('M-01');
    expect(result.membership.role).toBe('owner');
  });
});

describe('apiOnboardBusiness', () => {
  const input = {
    name: 'Selam Mart',
    slug: 'selam-mart-x7k2p',
    type: 'GROCERY' as const,
    ownerEmail: 'owner@x.example',
    ownerFullName: 'Owner One',
    ownerPassword: 'secret123',
    defaultBranchName: 'Main Branch',
    defaultBranchCode: 'MAIN',
    defaultCurrency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
    ownerFirstName: 'John',
    ownerLastName: 'Doe',
    ownerPhone: '+251911000000',
    planCode: 'growth',
    billingCycle: 'MONTHLY' as const,
  };

  it('POSTs the onboarding DTO to /api/v1/businesses/onboarding', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          envelope({
            business: {
              id: 'b1',
              name: 'Selam Mart',
              slug: 'selam-mart-x7k2p',
              type: 'GROCERY',
              status: 'ACTIVE',
            },
            branch: { id: 'br1', name: 'Main Branch', code: 'MAIN' },
            membership: { id: 'm1', userId: 'u1', roleCode: 'OWNER', isOwner: true },
            tokens: { accessToken: 'at-ob' },
          }),
          201,
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiOnboardBusiness(input);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/businesses/onboarding');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(input);
    expect(result.tokens.accessToken).toBe('at-ob');
    expect(result.membership.userId).toBe('u1');
    expect(result.business.id).toBe('b1');
  });

  it('surfaces duplicate-email/slug failures as typed ApiHttpError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonResponse(
            { title: 'Not Found', status: 404, detail: 'Email already registered' },
            404,
          ),
        ),
      ),
    );
    const err = (await apiOnboardBusiness(input).catch((e: unknown) => e)) as ApiHttpError;
    expect(err).toBeInstanceOf(ApiHttpError);
    expect(err.kind).toBe('not_found');
  });
});

describe('bindApiAuthTokenProvider', () => {
  it('registers the token provider and restores on unbind', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(envelope({ ok: true }))));
    vi.stubGlobal('fetch', fetchMock);

    let token: string | null = 'at-1';
    const unbind = bindApiAuthTokenProvider(() => token);
    await apiListMyBusinesses();
    let headers = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
      .headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer at-1');

    token = null;
    await apiListMyBusinesses();
    headers = (fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<
      string,
      string
    >;
    expect(headers.Authorization).toBeUndefined();

    unbind();
    token = 'at-2';
    await apiListMyBusinesses();
    headers = (fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].headers as Record<
      string,
      string
    >;
    expect(headers.Authorization).toBeUndefined();
  });
});

describe('password reset endpoints', () => {
  it('apiForgotPassword POSTs the email to /api/v1/auth/forgot-password', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(jsonResponse({ message: 'If the email exists, a reset link was sent' })),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiForgotPassword('owner@x.example');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/forgot-password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ email: 'owner@x.example' });
    expect(result.message).toContain('reset link');
  });

  it('apiResetPassword POSTs token + newPassword to /api/v1/auth/reset-password', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(jsonResponse({ success: true, message: 'Password reset successfully' })),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiResetPassword('tok-123', 'NewPass123!');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/reset-password');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      token: 'tok-123',
      newPassword: 'NewPass123!',
    });
    expect(result.success).toBe(true);
  });

  it('apiResetPassword surfaces invalid/expired tokens as success:false payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(jsonResponse({ success: false, message: 'Invalid or expired token' })),
      ),
    );
    const result = await apiResetPassword('bad', 'NewPass123!');
    expect(result.success).toBe(false);
  });
});

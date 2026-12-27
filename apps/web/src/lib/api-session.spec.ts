import { afterEach, describe, expect, it, vi } from 'vitest';
import { adoptApiSession, apiSignOut, restoreApiSession } from './api-session';
import { ApiHttpError, ApiRequestError } from './api-client';

/**
 * Session-transport contract tests: restore classification (unauthenticated
 * vs recoverable error) and logout self-healing for expired access tokens.
 * All network functions are mocked — no real fetch happens.
 */

const unbindTokenProvider = vi.hoisted(() => vi.fn());

const api = vi.hoisted(() => ({
  apiRefresh: vi.fn(),
  apiLogin: vi.fn(),
  apiLogout: vi.fn(async () => {}),
  apiListMyBusinesses: vi.fn(async () => [] as unknown[]),
  apiGetBusinessContext: vi.fn(),
  bindApiAuthTokenProvider: vi.fn(() => unbindTokenProvider),
}));

vi.mock('./api-auth', () => api);

vi.mock('./api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api-client')>();
  return {
    ...actual,
    // /auth/me is optional identity enrichment — always unavailable here.
    apiRequestOrThrow: vi.fn(async () => {
      throw new Error('no /auth/me in tests');
    }),
  };
});

const USER = { id: 'u1', displayName: 'U', email: 'u@x.example' };

afterEach(() => {
  vi.clearAllMocks();
});

describe('restoreApiSession', () => {
  it('returns authenticated with server memberships on success', async () => {
    api.apiRefresh.mockResolvedValue({ accessToken: 'at-1', expiresIn: 900 });
    api.apiListMyBusinesses.mockResolvedValue([
      {
        businessId: 'b1',
        name: 'Biz',
        businessType: 'GROCERY',
        role: 'OWNER',
        branchAccess: ['br1'],
      },
    ]);

    const result = await restoreApiSession();

    expect(result.status).toBe('authenticated');
    if (result.status === 'authenticated') {
      expect(result.session.memberships).toEqual([
        { businessId: 'b1', role: 'owner', branchIds: ['br1'], plan: null },
      ]);
    }
  });

  it.each([401, 400])('treats HTTP %i as unauthenticated (no usable session)', async (status) => {
    api.apiRefresh.mockRejectedValue(new ApiHttpError(status, 'unauthorized', 'no session'));
    expect(await restoreApiSession()).toEqual({ status: 'unauthenticated' });
  });

  it('reports network failures as a retryable error, not logout', async () => {
    api.apiRefresh.mockRejectedValue(new ApiRequestError('network', 'fetch failed'));
    const result = await restoreApiSession();
    expect(result).toEqual({ status: 'error', kind: 'network' });
  });

  it('reports 5xx as a retryable server error', async () => {
    api.apiRefresh.mockRejectedValue(new ApiHttpError(503, 'server', 'unavailable'));
    expect(await restoreApiSession()).toEqual({ status: 'error', kind: 'server' });
  });

  it('reports unexpected HTTP errors distinctly', async () => {
    api.apiRefresh.mockRejectedValue(new ApiHttpError(418, 'http', 'teapot'));
    expect(await restoreApiSession()).toEqual({ status: 'error', kind: 'http' });
  });
});

describe('apiSignOut', () => {
  it('skips refresh when the access token is still valid', async () => {
    await adoptApiSession({ accessToken: 'at-live', expiresIn: 900, user: USER });
    api.apiRefresh.mockClear();
    api.apiLogout.mockClear();

    await apiSignOut();

    expect(api.apiRefresh).not.toHaveBeenCalled();
    expect(api.apiLogout).toHaveBeenCalledTimes(1);
  });

  it('refreshes an expired access token so logout can revoke the session', async () => {
    // expiresIn: -1 → token already expired.
    await adoptApiSession({ accessToken: 'at-old', expiresIn: -1, user: USER });
    api.apiRefresh.mockResolvedValue({ accessToken: 'at-new', expiresIn: 900 });
    api.apiLogout.mockClear();

    await apiSignOut();

    expect(api.apiRefresh).toHaveBeenCalledTimes(1);
    expect(api.apiLogout).toHaveBeenCalledTimes(1);
    // Local token state is cleared even after revocation (provider unbound).
    expect(unbindTokenProvider).toHaveBeenCalled();
  });

  it('clears local state even when the logout request fails', async () => {
    await adoptApiSession({ accessToken: 'at-live2', expiresIn: 900, user: USER });
    api.apiLogout.mockRejectedValueOnce(new ApiHttpError(500, 'server', 'boom'));

    await expect(apiSignOut()).resolves.toBeUndefined();
    expect(unbindTokenProvider).toHaveBeenCalled();
  });

  it('does not call logout when no token can be obtained, but still resolves', async () => {
    // Expired in-memory token + refresh rejected → nothing to revoke with.
    await adoptApiSession({ accessToken: 'at-stale', expiresIn: -1, user: USER });
    api.apiRefresh.mockRejectedValue(new ApiHttpError(401, 'unauthorized', 'expired'));
    api.apiLogout.mockClear();

    await expect(apiSignOut()).resolves.toBeUndefined();
    expect(api.apiLogout).not.toHaveBeenCalled();
    expect(unbindTokenProvider).toHaveBeenCalled();
  });
});

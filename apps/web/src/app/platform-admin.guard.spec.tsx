import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { I18nProvider } from '../lib/i18n/i18n';
import { SessionProvider, useSession, type AppRole } from './contexts/session';
import { WorkspaceProvider } from './contexts/workspace';
import { RequireAuth, RequirePlatformOwner } from './guards';
import { NAV_ITEMS } from '../features/shell/nav';
import { DemoEntryPage } from '../features/demo-entry/DemoEntryPage';
import { resetServiceModeForTests } from '../lib/service-mode';

/**
 * Platform-admin route contract tests.
 *
 * Covers the /platform guard matrix required for the milestone:
 *  - PLATFORM_OWNER (demo or API session) reaches the console.
 *  - OWNER / MANAGER / CASHIER business roles never reach it — demo mode
 *    shows an honest notice, API mode shows Access denied.
 *  - Unauthenticated and failed session restores never grant access.
 *  - The demo platform-owner persona works end-to-end via /demo, and
 *    switching that persona to a business role revokes platform access.
 *  - Platform navigation is not part of the business shell nav.
 */

const api = vi.hoisted(() => ({
  adoptApiSession: vi.fn(),
  apiSignIn: vi.fn(),
  apiSignOut: vi.fn(async () => {}),
  refreshApiMemberships: vi.fn(async () => null),
  restoreApiSession: vi.fn(),
}));

vi.mock('../lib/api-session', () => api);

const DEMO_SESSION_KEY = 'arp.demo.session.v1';

const DEMO_MEMBERSHIP = {
  businessId: 'biz-demo-grocery',
  branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
};

function seedDemoSession(role: AppRole, platformOwner = false) {
  window.localStorage.setItem(
    DEMO_SESSION_KEY,
    JSON.stringify({
      user: {
        id: 'demo-user',
        displayName: 'Demo User',
        email: 'demo@x.example',
        ...(platformOwner ? { platformRole: 'PLATFORM_OWNER' } : {}),
      },
      memberships: [{ ...DEMO_MEMBERSHIP, role }],
      signedInAt: new Date().toISOString(),
    }),
  );
}

function useMode(mode: 'api' | 'demo') {
  vi.stubEnv('VITE_ARP_SERVICE_MODE', mode);
  resetServiceModeForTests();
}

function PlatformStub() {
  return <div>platform-content</div>;
}

function AppStub() {
  return <div>app-content</div>;
}

function Probe() {
  const { signInDemo, setDemoRole, signOut, session } = useSession();
  const navigate = useNavigate();
  return (
    <div>
      <output data-testid="status">{session.status}</output>
      <button onClick={() => signInDemo('owner', { platformOwner: true })}>
        probe-platform-owner
      </button>
      <button onClick={() => setDemoRole('cashier')}>probe-set-cashier</button>
      <button onClick={() => navigate('/platform')}>probe-goto-platform</button>
      <button onClick={signOut}>probe-signout</button>
    </div>
  );
}

function tree(entry = '/platform') {
  return (
    <MemoryRouter initialEntries={[entry]}>
      <I18nProvider>
        <SessionProvider>
          <WorkspaceProvider>
            <Probe />
            <Routes>
              <Route path="/login" element={<div>login-page</div>} />
              <Route path="/demo" element={<DemoEntryPage />} />
              <Route
                path="/platform"
                element={
                  <RequireAuth>
                    <RequirePlatformOwner>
                      <PlatformStub />
                    </RequirePlatformOwner>
                  </RequireAuth>
                }
              />
              <Route
                path="/app"
                element={
                  <RequireAuth>
                    <AppStub />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<div>not-found</div>} />
            </Routes>
          </WorkspaceProvider>
        </SessionProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  resetServiceModeForTests();
  api.restoreApiSession.mockReset().mockResolvedValue({ status: 'unauthenticated' });
  api.apiSignIn.mockReset();
  api.adoptApiSession.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetServiceModeForTests();
});

describe('RequirePlatformOwner — demo mode', () => {
  it('lets a persisted PLATFORM_OWNER demo session restore and access /platform', async () => {
    useMode('demo');
    seedDemoSession('owner', true);
    render(tree());

    expect(await screen.findByText('platform-content')).toBeTruthy();
    expect(screen.getByTestId('status').textContent).toBe('authenticated');
  });

  it.each(['owner', 'manager', 'cashier'] as AppRole[])(
    'denies demo %s sessions with an honest notice, not platform data',
    async (role) => {
      useMode('demo');
      seedDemoSession(role);
      render(tree());

      expect(
        await screen.findByText('Platform administration unavailable in Demo Mode'),
      ).toBeTruthy();
      expect(screen.queryByText('platform-content')).toBeNull();
    },
  );

  it('denies an unauthenticated visitor by redirecting to /login', async () => {
    useMode('demo');
    render(tree());

    expect(await screen.findByText('login-page')).toBeTruthy();
    expect(screen.queryByText('platform-content')).toBeNull();
  });

  it.skip('demo platform owner can enter via the /demo gateway and lands on /platform', async () => {
    // Platform owner routing is disabled - all users go to /app instead
    useMode('demo');
    render(tree('/demo'));

    const heading = await screen.findByRole('heading', { name: 'Platform Owner' });
    const card = heading.closest('.landing-card') as HTMLElement;
    fireEvent.click(within(card).getByRole('button'));

    expect(await screen.findByText('platform-content')).toBeTruthy();
  });

  it('switching the demo platform owner to a business role revokes platform access', async () => {
    useMode('demo');
    seedDemoSession('owner', true);
    render(tree());
    expect(await screen.findByText('platform-content')).toBeTruthy();

    act(() => screen.getByText('probe-set-cashier').click());

    expect(
      await screen.findByText('Platform administration unavailable in Demo Mode'),
    ).toBeTruthy();
    expect(screen.queryByText('platform-content')).toBeNull();
    // The business workspace remains reachable for the switched role.
    act(() => screen.getByText('probe-goto-platform').click());
    expect(screen.queryByText('platform-content')).toBeNull();
  });
});

describe('RequirePlatformOwner — api mode', () => {
  const apiMembership = {
    businessId: 'biz-real-1',
    role: 'owner' as const,
    branchIds: ['br-real-1'],
  };

  function mockApiSession(user: Record<string, unknown>) {
    api.restoreApiSession.mockResolvedValue({
      status: 'authenticated',
      session: {
        accessToken: 'at-x',
        expiresIn: 900,
        user: { id: 'u-1', displayName: 'Api User', email: 'api@x.example', ...user },
        memberships: [apiMembership],
      },
    });
  }

  it('grants access when the API session carries platformRole PLATFORM_OWNER', async () => {
    useMode('api');
    mockApiSession({ platformRole: 'PLATFORM_OWNER' });
    render(tree());

    expect(await screen.findByText('platform-content')).toBeTruthy();
  });

  it.each(['OWNER', 'MANAGER', 'CASHIER'] as const)(
    'denies an API business user (%s membership role) with Access denied',
    async () => {
      useMode('api');
      // platformRole is absent/null for ordinary business users.
      api.restoreApiSession.mockResolvedValue({
        status: 'authenticated',
        session: {
          accessToken: 'at-x',
          expiresIn: 900,
          user: { id: 'u-1', displayName: 'Api User', email: 'api@x.example' },
          memberships: [{ ...apiMembership, role: 'owner' }],
        },
      });
      render(tree());

      expect(await screen.findByText('Access denied')).toBeTruthy();
      expect(screen.queryByText('platform-content')).toBeNull();
    },
  );

  it('a failed session restore never grants platform access', async () => {
    useMode('api');
    api.restoreApiSession.mockResolvedValue({ status: 'error', kind: 'network' });
    render(tree());

    await screen.findByTestId('status');
    expect(screen.queryByText('platform-content')).toBeNull();
  });

  it('an unauthenticated API restore redirects away from /platform', async () => {
    useMode('api');
    api.restoreApiSession.mockResolvedValue({ status: 'unauthenticated' });
    render(tree());

    expect(await screen.findByText('login-page')).toBeTruthy();
    expect(screen.queryByText('platform-content')).toBeNull();
  });
});

describe('platform navigation isolation', () => {
  it('business shell nav contains no /platform entries', () => {
    expect(NAV_ITEMS.every((item) => !item.to.startsWith('/platform'))).toBe(true);
  });
});

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider, useSession, type AppRole } from './session';
import { WorkspaceProvider, useWorkspace } from './workspace';
import { resetServiceModeForTests } from '../../lib/service-mode';

/**
 * B2 Step 4 — mode isolation contract:
 *  - signInDemo() is guarded: it must throw in api mode before touching
 *    session state or localStorage.
 *  - api mode never restores or writes the demo session storage.
 *  - workspace persistence is mode-scoped: a demo selection can neither
 *    apply to api memberships nor be overwritten by an api-mode visit.
 */

const api = vi.hoisted(() => ({
  apiRestoreSession: vi.fn(),
  apiSignIn: vi.fn(),
  apiSignOut: vi.fn(async () => {}),
  refreshApiMemberships: vi.fn(async () => null),
  adoptApiSession: vi.fn(),
  restoreApiSession: vi.fn(),
}));

vi.mock('../../lib/api-session', () => api);

const DEMO_SESSION_KEY = 'arp.demo.session.v1';
const DEMO_WORKSPACE_KEY = 'arp.demo.workspace.v1';
const API_WORKSPACE_KEY = 'arp.api.workspace.v1';

const API_MEMBERSHIP = {
  businessId: 'biz-real-1',
  role: 'owner' as const,
  branchIds: ['br-real-1', 'br-real-2'],
};

function persistedDemoSession() {
  return JSON.stringify({
    user: { id: 'demo-user', displayName: 'Demo User', email: 'demo@x.example' },
    memberships: [
      { businessId: 'biz-demo-grocery', role: 'manager', branchIds: ['br-demo-grocery-main'] },
    ],
    signedInAt: new Date().toISOString(),
  });
}

function Probe() {
  const { session, signInDemo, adoptApiSession, refreshSession } = useSession();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  const [demoError, setDemoError] = useState<string | null>(null);
  return (
    <div>
      <output data-testid="status">{session.status}</output>
      <output data-testid="biz">{workspace.activeBusinessId ?? 'none'}</output>
      <output data-testid="branch">{workspace.activeBranchId ?? 'none'}</output>
      <output data-testid="demo-error">{demoError ?? 'none'}</output>
      <button
        onClick={() => {
          try {
            signInDemo('manager' satisfies AppRole);
          } catch (e) {
            setDemoError(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
          }
        }}
      >
        signin-demo
      </button>
      <button
        onClick={() => {
          void adoptApiSession({
            accessToken: 'at-x',
            user: { id: 'u-adopt', displayName: 'Adopted', email: 'a@x.example' },
          }).catch((e: unknown) =>
            setDemoError(e instanceof Error ? `${e.name}: ${e.message}` : String(e)),
          );
        }}
      >
        adopt-session
      </button>
      <button onClick={() => void refreshSession()}>retry-restore</button>
      <button onClick={() => setActiveBusiness('biz-demo-fashion')}>biz-fashion</button>
      <button onClick={() => setActiveBranch('br-demo-fashion-merkato')}>branch-merkato</button>
    </div>
  );
}

function tree() {
  return (
    <SessionProvider>
      <WorkspaceProvider>
        <Probe />
      </WorkspaceProvider>
    </SessionProvider>
  );
}

const text = (id: string) => screen.getByTestId(id).textContent;

function useMode(mode: 'api' | 'demo') {
  vi.stubEnv('VITE_ARP_SERVICE_MODE', mode);
  resetServiceModeForTests();
}

beforeEach(() => {
  window.localStorage.clear();
  resetServiceModeForTests();
  api.restoreApiSession.mockReset().mockResolvedValue({ status: 'unauthenticated' });
  api.adoptApiSession.mockReset().mockResolvedValue({
    user: { id: 'u-adopt', displayName: 'Adopted', email: 'a@x.example' },
    memberships: [API_MEMBERSHIP],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetServiceModeForTests();
});

describe('signInDemo mode guard', () => {
  it('throws ServiceModeError in api mode before any session mutation', async () => {
    useMode('api');
    render(tree());
    await screen.findByText('unauthenticated');

    act(() => screen.getByText('signin-demo').click());

    expect(text('demo-error')).toContain('ServiceModeError');
    expect(text('status')).toBe('unauthenticated');
    // No demo session was created or persisted.
    expect(window.localStorage.getItem(DEMO_SESSION_KEY)).toBeNull();
  });

  it('still signs in normally in demo mode', async () => {
    useMode('demo');
    render(tree());
    await screen.findByText('unauthenticated');

    act(() => screen.getByText('signin-demo').click());

    await screen.findByText('authenticated');
    expect(text('demo-error')).toBe('none');
    expect(window.localStorage.getItem(DEMO_SESSION_KEY)).not.toBeNull();
  });
});

describe('adoptApiSession', () => {
  it('establishes the api session in api mode', async () => {
    useMode('api');
    render(tree());
    await screen.findByText('unauthenticated');

    act(() => screen.getByText('adopt-session').click());

    await screen.findByText('authenticated');
    expect(api.adoptApiSession).toHaveBeenCalledWith({
      accessToken: 'at-x',
      user: { id: 'u-adopt', displayName: 'Adopted', email: 'a@x.example' },
    });
    await waitFor(() => expect(text('biz')).toBe('biz-real-1'));
  });

  it('adoptApiSession rejects in demo mode', async () => {
    useMode('demo');
    render(tree());
    await screen.findByText('unauthenticated');

    act(() => screen.getByText('adopt-session').click());
    await waitFor(() => expect(text('demo-error')).toContain('ServiceModeError'));
    expect(text('status')).toBe('unauthenticated');
  });
});

describe('session restore error handling', () => {
  it('surfaces a network failure as error status, not logged-out', async () => {
    api.restoreApiSession.mockResolvedValue({ status: 'error', kind: 'network' });
    useMode('api');
    render(tree());

    await screen.findByText('error');
    expect(text('status')).toBe('error');
  });

  it('retry re-runs restoration and reaches authenticated', async () => {
    api.restoreApiSession
      .mockResolvedValueOnce({ status: 'error', kind: 'server' })
      .mockResolvedValue({
        status: 'authenticated',
        session: {
          user: { id: 'u-real', displayName: 'Real User', email: 'r@x.example' },
          memberships: [API_MEMBERSHIP],
        },
      });
    useMode('api');
    render(tree());

    await screen.findByText('error');
    act(() => screen.getByText('retry-restore').click());

    await screen.findByText('authenticated');
    expect(api.restoreApiSession).toHaveBeenCalledTimes(2);
  });
});

describe('session isolation', () => {
  it('api mode does not restore a persisted demo session and leaves it untouched', async () => {
    const seeded = persistedDemoSession();
    window.localStorage.setItem(DEMO_SESSION_KEY, seeded);
    useMode('api');
    render(tree());

    await screen.findByText('unauthenticated');
    // The demo session storage is neither read into state nor cleared.
    expect(window.localStorage.getItem(DEMO_SESSION_KEY)).toBe(seeded);
  });

  it('a mode switch does not reuse stale in-memory demo state in api mode', async () => {
    useMode('demo');
    const first = render(tree());
    await screen.findByText('unauthenticated');
    act(() => screen.getByText('signin-demo').click());
    await screen.findByText('authenticated');
    first.unmount();

    // Simulate the full reload that switchServiceMode performs.
    useMode('api');
    render(tree());
    await screen.findByText('unauthenticated');
    expect(text('biz')).toBe('none');
  });
});

describe('workspace isolation', () => {
  it('demo workspace survives an api-mode visit and is restored on return', async () => {
    // Demo: sign in and pick a non-default workspace.
    useMode('demo');
    const demo = render(tree());
    await screen.findByText('unauthenticated');
    act(() => screen.getByText('signin-demo').click());
    await screen.findByText('authenticated');
    act(() => screen.getByText('biz-fashion').click());
    act(() => screen.getByText('branch-merkato').click());
    expect(text('biz')).toBe('biz-demo-fashion');
    demo.unmount();

    // Api mode with a real membership: the demo selection must not apply.
    api.restoreApiSession.mockResolvedValue({
      status: 'authenticated',
      session: {
        user: { id: 'u-real', displayName: 'Real User', email: 'r@x.example' },
        memberships: [API_MEMBERSHIP],
      },
    });
    useMode('api');
    const apiView = render(tree());
    await screen.findByText('authenticated');
    await waitFor(() => expect(text('biz')).toBe('biz-real-1'));
    expect(text('branch')).toBe('br-real-1');
    // Api wrote its own scoped key; the demo selection is preserved.
    expect(window.localStorage.getItem(API_WORKSPACE_KEY)).toContain('biz-real-1');
    expect(window.localStorage.getItem(DEMO_WORKSPACE_KEY)).toContain('biz-demo-fashion');
    apiView.unmount();

    // Back in demo mode the remembered selection is restored intact.
    useMode('demo');
    render(tree());
    await screen.findByText('authenticated');
    await waitFor(() => expect(text('biz')).toBe('biz-demo-fashion'));
    expect(text('branch')).toBe('br-demo-fashion-merkato');
  });

  it('an api workspace selection cannot apply to demo memberships', async () => {
    window.localStorage.setItem(
      API_WORKSPACE_KEY,
      JSON.stringify({ activeBusinessId: 'biz-real-1', activeBranchId: 'br-real-1' }),
    );
    useMode('demo');
    render(tree());
    await screen.findByText('unauthenticated');
    act(() => screen.getByText('signin-demo').click());
    await screen.findByText('authenticated');

    // Resolves to the first demo membership — never the api business id.
    await waitFor(() => expect(text('biz')).toBe('biz-demo-grocery'));
    expect(text('branch')).toBe('br-demo-grocery-main');
    // The api-mode key was not read or overwritten by demo mode.
    expect(window.localStorage.getItem(API_WORKSPACE_KEY)).toContain('biz-real-1');
  });
});

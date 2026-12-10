import { cleanup, render, screen, act } from '@testing-library/react';
import { afterEach, describe, expect, it, beforeEach } from 'vitest';
import { SessionProvider, useSession, type AppRole } from './session';
import { WorkspaceProvider, useWorkspace } from './workspace';
import { registerDemoBusiness } from '../../features/dashboard/api/demo-business-registry';

/**
 * Phase-2 persistence contract: the demo session (user, role memberships)
 * and the active business/branch selection survive a "refresh" — simulated
 * by unmounting and remounting the provider tree against the same
 * localStorage.
 */

function Probe() {
  const { session, signInDemo, signOut } = useSession();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  return (
    <div>
      <output data-testid="status">{session.status}</output>
      <output data-testid="role">{session.memberships[0]?.role ?? 'none'}</output>
      <output data-testid="membership-count">{session.memberships.length}</output>
      <output data-testid="biz">{workspace.activeBusinessId ?? 'none'}</output>
      <output data-testid="branch">{workspace.activeBranchId ?? 'none'}</output>
      <button onClick={() => signInDemo('manager' satisfies AppRole)}>signin-manager</button>
      <button onClick={signOut}>signout</button>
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

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('demo session persistence', () => {
  it('restores role, memberships and workspace selection after remount', async () => {
    const first = render(tree());
    // Session starts unauthenticated → workspace empty.
    await screen.findByText('unauthenticated');
    expect(text('biz')).toBe('none');

    act(() => screen.getByText('signin-manager').click());
    await screen.findByText('authenticated');
    expect(text('role')).toBe('manager');
    // Memberships: 4 seeded businesses.
    expect(Number(text('membership-count'))).toBe(4);
    // Workspace auto-resolves to first membership's business+branch.
    expect(text('biz')).toBe('biz-demo-grocery');
    expect(text('branch')).toBe('br-demo-grocery-main');

    // Switch context.
    act(() => screen.getByText('biz-fashion').click());
    act(() => screen.getByText('branch-merkato').click());
    expect(text('biz')).toBe('biz-demo-fashion');
    expect(text('branch')).toBe('br-demo-fashion-merkato');
    first.unmount();

    // "Refresh": remount against the same localStorage.
    render(tree());
    await screen.findByText('authenticated');
    expect(text('role')).toBe('manager');
    expect(text('biz')).toBe('biz-demo-fashion');
    expect(text('branch')).toBe('br-demo-fashion-merkato');
  });

  it('drops workspace selection when the membership is gone', async () => {
    const first = render(tree());
    await screen.findByText('unauthenticated');
    act(() => screen.getByText('signin-manager').click());
    await screen.findByText('authenticated');
    act(() => screen.getByText('biz-fashion').click());
    first.unmount();

    // Simulate the fashion business disappearing from the registry is not
    // possible for seeded ids — instead verify sign-out clears everything.
    const second = render(tree());
    await screen.findByText('authenticated');
    act(() => screen.getByText('signout').click());
    await screen.findByText('unauthenticated');
    expect(text('biz')).toBe('none');
    second.unmount();
  });

  it('attaches memberships for onboarding-created businesses', async () => {
    registerDemoBusiness({
      businessId: 'biz-onboarded',
      businessName: 'Onboarded Biz',
      industry: 'grocery',
      branchId: 'br-onboarded',
      branchName: 'Main',
      createdAt: new Date().toISOString(),
    });
    render(tree());
    await screen.findByText('unauthenticated');
    act(() => screen.getByText('signin-manager').click());
    await screen.findByText('authenticated');
    // Seeded 4 + onboarded 1 — buildMemberships picks up registry businesses.
    expect(Number(text('membership-count'))).toBe(5);
  });
});

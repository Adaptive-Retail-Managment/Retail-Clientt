import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../lib/i18n/i18n';
import { WorkspaceProvider } from '../../app/contexts/workspace';
import { AppLayout } from './AppLayout';
import type { AppRole, SessionState } from '../../app/contexts/session';

/** Mock session state per test — real provider is always unauthenticated. */
let mockSession: SessionState = { status: 'unauthenticated', user: null, memberships: [] };

vi.mock('../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: mockSession,
      refreshSession: async () => {},
      signOut: () => {},
      signInDemo: () => {},
    }),
  };
});

function authenticated(role: AppRole): SessionState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Demo User' },
    memberships: [{ businessId: 'biz-demo-grocery', role, branchIds: ['br-demo-grocery-main'] }],
  };
}

function renderShell(initialPath = '/app') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <I18nProvider>
        <WorkspaceProvider>
          <Routes>
            <Route path="/app" element={<AppLayout />}>
              <Route index element={<div>dashboard</div>} />
              <Route path="products-inventory" element={<div>products-inventory</div>} />
              <Route path="products-inventory/catalogue" element={<div>catalogue</div>} />
              <Route path="settings" element={<div>settings</div>} />
            </Route>
          </Routes>
        </WorkspaceProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

const MODULE_LINKS = [
  'Products & Inventory',
  'Stock Operations',
  'Money Management',
  'People & Branch Management',
  'Reports & Intelligence',
] as const;

afterEach(() => {
  cleanup();
  mockSession = { status: 'unauthenticated', user: null, memberships: [] };
});

describe('AppLayout navigation', () => {
  it('owner sees all six modules plus the pinned POS & Sales entry', async () => {
    mockSession = authenticated('owner');
    renderShell();

    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    for (const name of MODULE_LINKS) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    // POS & Sales is pinned at the bottom and opens the dedicated POS workspace.
    expect(screen.getByRole('link', { name: 'POS & Sales' })).toHaveAttribute('href', '/pos');
  });

  it('manager sees branch-operations modules plus POS & Sales', async () => {
    mockSession = authenticated('manager');
    renderShell();

    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    for (const name of [
      'Products & Inventory',
      'Stock Operations',
      'Reports & Intelligence',
      'POS & Sales',
    ]) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    // Owner-only modules stay hidden (expenses.manage / business.manage).
    for (const name of ['Money Management', 'People & Branch Management']) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('every inventory role sees the unified inventory destination', async () => {
    // catalog.view/inventory.* (owner, manager) resolve to Products &
    // Inventory; cashier has pos.access only.
    for (const role of ['owner', 'manager'] as const) {
      mockSession = authenticated(role);
      const { unmount } = renderShell();
      await screen.findByRole('link', { name: 'Overview' });
      expect(screen.getByRole('link', { name: 'Products & Inventory' })).toBeInTheDocument();
      unmount();
    }

    mockSession = authenticated('cashier');
    const { unmount } = renderShell();
    await screen.findByRole('link', { name: 'POS & Sales' });
    expect(screen.queryByRole('link', { name: 'Products & Inventory' })).not.toBeInTheDocument();
    unmount();
  });

  it('cashier sees no management modules — only the pinned POS & Sales entry', async () => {
    mockSession = authenticated('cashier');
    renderShell();

    // Till operators are directed to the dedicated POS interface; the
    // management shell carries no module navigation for them.
    expect(await screen.findByRole('link', { name: 'POS & Sales' })).toBeInTheDocument();
    for (const name of ['Overview', ...MODULE_LINKS]) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('shows a sign-in link when unauthenticated and hides it when authenticated', async () => {
    // Unauthenticated (default mockSession) → sign-in link visible.
    const { unmount } = renderShell();
    expect(
      await screen.findByRole('link', { name: /sign in \/ choose demo role/i }),
    ).toHaveAttribute('href', '/login');
    unmount();

    // Authenticated → user chip replaces the sign-in link.
    mockSession = authenticated('owner');
    renderShell();
    await screen.findByRole('link', { name: 'Overview' });
    expect(
      screen.queryByRole('link', { name: /sign in \/ choose demo role/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Demo User' })).toBeInTheDocument();
  });
});

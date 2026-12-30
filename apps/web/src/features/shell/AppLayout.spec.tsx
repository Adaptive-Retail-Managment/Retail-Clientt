import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
              <Route path="settings" element={<div>settings</div>} />
            </Route>
          </Routes>
        </WorkspaceProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

const MANAGEMENT_LINKS = [
  'Products & Inventory',
  'Sales',
  'Purchasing',
  'Employees',
  'Reports',
  'AI Insights',
  'Settings',
] as const;

afterEach(() => {
  cleanup();
  mockSession = { status: 'unauthenticated', user: null, memberships: [] };
});

describe('AppLayout navigation', () => {
  it('expands additional tools and keeps the current tool visible on direct entry', async () => {
    mockSession = authenticated('owner');
    const { unmount } = renderShell();
    await screen.findByRole('link', { name: 'Overview' });
    const more = screen.getByText('More tools').closest('details');
    expect(more).not.toHaveAttribute('open');
    fireEvent.click(screen.getByText('More tools'));
    expect(more).toHaveAttribute('open');
    unmount();

    renderShell('/app/settings');
    await screen.findByText('More tools');
    expect(screen.getByText('More tools').closest('details')).toHaveAttribute('open');
  });

  it('owner sees all management modules plus the POS entry', async () => {
    mockSession = authenticated('owner');
    renderShell();

    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    for (const name of MANAGEMENT_LINKS) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    // pos.access mirrors the backend owner bypass — POS entry is visible.
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
  });

  it('manager sees the Open POS entry (pos.access in assigned branches)', async () => {
    mockSession = authenticated('manager');
    renderShell();

    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
  });

  it('manager sees branch-operations modules only', async () => {
    mockSession = authenticated('manager');
    renderShell();

    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    // catalog.view + sales.view + purchasing.prepare + reports.branch
    // + inventory.physical → the unified Products & Inventory module.
    for (const name of ['Products & Inventory', 'Sales', 'Purchasing', 'Reports']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    // No employee, ownership, AI, or settings access.
    for (const name of ['Employees', 'AI Insights', 'Settings']) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
    // pos.access is part of the manager role — the till entry is visible.
    expect(screen.getByRole('link', { name: 'Open POS' })).toBeInTheDocument();
  });

  it('every inventory role sees the unified inventory destination', async () => {
    // inventory.manage (owner) and inventory.physical (manager) both
    // resolve to /app/products-inventory; cashier has pos.access only.
    for (const role of ['owner', 'manager'] as const) {
      mockSession = authenticated(role);
      const { unmount } = renderShell();
      await screen.findByRole('link', { name: 'Overview' });
      expect(screen.getByRole('link', { name: 'Products & Inventory' })).toBeInTheDocument();
      unmount();
    }

    mockSession = authenticated('cashier');
    const { unmount } = renderShell();
    await screen.findByRole('link', { name: 'Overview' });
    expect(screen.queryByRole('link', { name: 'Products & Inventory' })).not.toBeInTheDocument();
    unmount();
  });

  it('cashier sees only overview in the management shell plus POS entry', async () => {
    mockSession = authenticated('cashier');
    renderShell();

    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    for (const name of MANAGEMENT_LINKS) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Open POS' })).toBeInTheDocument();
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

  it('renders breadcrumbs for module routes', async () => {
    mockSession = authenticated('owner');
    renderShell('/app/products-inventory');

    const nav = await screen.findByRole('navigation', { name: 'Breadcrumbs' });
    expect(nav).toHaveTextContent('Overview');
    expect(nav).toHaveTextContent('Products & Inventory');
    expect(screen.getByText('products-inventory')).toBeInTheDocument();
  });
});

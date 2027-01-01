import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { I18nProvider } from '../lib/i18n/i18n';
import { SessionProvider, useSession, type AppRole } from './contexts/session';
import { WorkspaceProvider } from './contexts/workspace';
import { RequireAuth, RequireModuleAccess, RequirePermission } from './guards';
import { POS_PERMISSION } from '../features/shell/nav';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { DemoEntryPage } from '../features/demo-entry/DemoEntryPage';

/**
 * Route-guard contract tests. The harness mirrors the production wiring in
 * app/router.tsx: /app requires a session, module routes resolve permissions
 * from NAV_ITEMS via RequireModuleAccess, and /pos additionally requires
 * pos.access. Real providers are used so session persistence and workspace
 * resolution behave exactly as in the app.
 */

const DEMO_MEMBERSHIP = {
  businessId: 'biz-demo-grocery',
  branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
};

function seedSession(role: AppRole) {
  window.localStorage.setItem(
    'arp.demo.session.v1',
    JSON.stringify({
      user: { id: 'demo-user', displayName: 'Demo User', email: 'demo@x.example' },
      memberships: [{ ...DEMO_MEMBERSHIP, role }],
      signedInAt: new Date().toISOString(),
    }),
  );
}

function Probe() {
  const { signInDemo, signOut } = useSession();
  const navigate = useNavigate();
  return (
    <div>
      <button onClick={() => signInDemo('owner')}>probe-signin-owner</button>
      <button onClick={() => signInDemo('cashier')}>probe-signin-cashier</button>
      <button onClick={() => navigate('/app/products-inventory')}>
        probe-goto-products-inventory
      </button>
      <button onClick={signOut}>probe-signout</button>
    </div>
  );
}

/** Picks a demo role on the /demo gateway (the real demo sign-in surface). */
function enterDemoAs(roleHeading: string) {
  const heading = screen.getByRole('heading', { name: roleHeading });
  const card = heading.closest('.landing-card') as HTMLElement;
  fireEvent.click(within(card).getByRole('button'));
}

function ShellStub() {
  return (
    <div>
      shell
      <Outlet />
    </div>
  );
}

function tree(entry: string) {
  return (
    <MemoryRouter initialEntries={[entry]}>
      <I18nProvider>
        <SessionProvider>
          <WorkspaceProvider>
            <Probe />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/demo" element={<DemoEntryPage />} />
              <Route
                path="/app"
                element={
                  <RequireAuth>
                    <ShellStub />
                  </RequireAuth>
                }
              >
                <Route
                  element={
                    <RequireModuleAccess>
                      <Outlet />
                    </RequireModuleAccess>
                  }
                >
                  <Route index element={<div>dashboard-stub</div>} />
                  <Route path="products-inventory" element={<div>products-inventory-stub</div>} />
                  <Route path="products-inventory/catalogue" element={<div>products-stub</div>} />
                  <Route
                    path="products-inventory/catalogue/new"
                    element={<div>product-form-stub</div>}
                  />
                  <Route path="products-inventory/stock" element={<div>stock-stub</div>} />
                  <Route
                    path="products-inventory/stocktakes"
                    element={<div>stocktakes-stub</div>}
                  />
                  <Route path="products-inventory/receiving" element={<div>receiving-stub</div>} />
                  <Route path="stock" element={<div>stock-stub</div>} />
                  <Route path="sales" element={<div>sales-stub</div>} />
                  <Route path="purchasing" element={<div>purchasing-stub</div>} />
                  <Route path="purchasing/orders/new" element={<div>po-form-stub</div>} />
                  <Route path="reports" element={<div>reports-stub</div>} />
                  <Route path="settings" element={<div>settings-stub</div>} />
                  <Route path="notifications" element={<div>notifications-stub</div>} />
                </Route>
              </Route>
              <Route
                path="/pos"
                element={
                  <RequireAuth>
                    <RequirePermission permission={POS_PERMISSION}>
                      <div>pos-stub</div>
                    </RequirePermission>
                  </RequireAuth>
                }
              />
              <Route path="/onboarding" element={<div>onboarding-stub</div>} />
            </Routes>
          </WorkspaceProvider>
        </SessionProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('RequireAuth', () => {
  it('redirects an unauthenticated deep link to /login→/demo and restores the destination after sign-in', async () => {
    render(tree('/app/products-inventory'));

    // /login forwards to the demo gateway in demo mode; protected content hidden.
    expect(await screen.findByText('Explore the demo')).toBeInTheDocument();
    expect(screen.queryByText('products-inventory-stub')).not.toBeInTheDocument();

    // Choosing a demo role returns to the originally requested page.
    act(() => enterDemoAs('Owner (Business Owner)'));
    expect(await screen.findByText('products-inventory-stub')).toBeInTheDocument();
  });

  it('redirects unauthenticated /pos access to the demo gateway', async () => {
    render(tree('/pos'));
    expect(await screen.findByText('Explore the demo')).toBeInTheDocument();
    expect(screen.queryByText('pos-stub')).not.toBeInTheDocument();
  });

  it('keeps /onboarding reachable without a session', async () => {
    render(tree('/onboarding'));
    expect(await screen.findByText('onboarding-stub')).toBeInTheDocument();
  });

  it('clears the session on sign-out and returns to /login', async () => {
    seedSession('owner');
    render(tree('/app'));
    expect(await screen.findByText('dashboard-stub')).toBeInTheDocument();

    act(() => screen.getByText('probe-signout').click());
    expect(await screen.findByText('Explore the demo')).toBeInTheDocument();
    expect(screen.queryByText('dashboard-stub')).not.toBeInTheDocument();
  });
});

describe('RequireModuleAccess — role enforcement on direct routes', () => {
  it('owner reaches catalog, inventory, purchasing, reports and settings', async () => {
    seedSession('owner');
    for (const [entry, stub] of [
      ['/app/products-inventory/catalogue', 'products-stub'],
      ['/app/products-inventory/catalogue/new', 'product-form-stub'],
      ['/app/products-inventory/stocktakes', 'stocktakes-stub'],
      ['/app/purchasing/orders/new', 'po-form-stub'],
      ['/app/reports', 'reports-stub'],
      ['/app/settings', 'settings-stub'],
    ] as const) {
      cleanup();
      render(tree(entry));
      expect(await screen.findByText(stub)).toBeInTheDocument();
    }
  });

  it('cashier is denied every management module but keeps dashboard and POS', async () => {
    seedSession('cashier');
    cleanup();
    render(tree('/app/products-inventory'));
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('products-inventory-stub')).not.toBeInTheDocument();

    cleanup();
    render(tree('/app'));
    expect(await screen.findByText('dashboard-stub')).toBeInTheDocument();

    cleanup();
    render(tree('/pos'));
    expect(await screen.findByText('pos-stub')).toBeInTheDocument();
  });

  it('cashier cannot reach POS-adjacent management data via nested routes', async () => {
    seedSession('cashier');
    render(tree('/app/products-inventory/stocktakes'));
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('stocktakes-stub')).not.toBeInTheDocument();
  });

  it('owner reaches /pos (pos.access mirrors the backend owner bypass)', async () => {
    seedSession('owner');
    render(tree('/pos'));
    expect(await screen.findByText('pos-stub')).toBeInTheDocument();
  });

  it('manager reaches /pos (pos.access covers assigned branches)', async () => {
    seedSession('manager');
    render(tree('/pos'));
    expect(await screen.findByText('pos-stub')).toBeInTheDocument();
  });

  it('manager keeps branch operations and branch reports', async () => {
    seedSession('manager');
    cleanup();
    render(tree('/app/products-inventory/stock'));
    expect(await screen.findByText('stock-stub')).toBeInTheDocument();

    // Stock Receiving keeps its stricter gate (inventory.manage/records)
    // even though it is no longer a sidebar destination.
    cleanup();
    render(tree('/app/products-inventory/receiving'));
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('receiving-stub')).not.toBeInTheDocument();

    cleanup();
    render(tree('/app/reports'));
    expect(await screen.findByText('reports-stub')).toBeInTheDocument();

    // /app/settings resolves to the open dashboard nav entry — the layout
    // itself gates owner-only tabs (business, branches, POS, subscription).
    cleanup();
    render(tree('/app/settings'));
    expect(await screen.findByText('settings-stub')).toBeInTheDocument();
  });

  it('every demo role can open POS — owner, manager and cashier all hold pos.access', async () => {
    for (const role of ['owner', 'manager', 'cashier'] as const) {
      seedSession(role);
      const { unmount } = render(tree('/pos'));
      expect(await screen.findByText('pos-stub')).toBeInTheDocument();
      unmount();
      window.localStorage.clear();
    }
  });

  it('denied page offers a safe route back to the dashboard', async () => {
    seedSession('cashier');
    render(tree('/app/reports'));
    const back = await screen.findByRole('link', { name: 'Back to dashboard' });
    expect(back).toHaveAttribute('href', '/app');
  });
});

describe('guard localization', () => {
  it('renders the access-denied screen in Amharic when locale is am', async () => {
    window.localStorage.setItem('arp.locale', 'am');
    seedSession('cashier');
    render(tree('/app/reports'));
    expect(await screen.findByText('መዳረሻ ተከልክሏል')).toBeInTheDocument();
    expect(screen.queryByText('Access denied')).not.toBeInTheDocument();
  });
});

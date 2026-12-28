import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { SessionProvider, useSession, type AppRole } from '../../../app/contexts/session';
import { WorkspaceProvider } from '../../../app/contexts/workspace';
import { MockBusinessContextService } from '../api/mock-business-context.service';
import { MockDashboardService } from '../api/mock-dashboard.service';
import type { DashboardService, DashboardSummary } from '../api/dashboard.service';
import type { BusinessProfile } from '../api/business-context.service';
import { DashboardPage } from './DashboardPage';
import { BusinessContextSwitcher } from '../../shell/components/BusinessContextSwitcher';

const MAIN = 'br-demo-grocery-main';
const BOLE = 'br-demo-grocery-bole';

/** Signs the demo user in with the given role once the session resolves. */
function SignIn({ role }: { role: AppRole }) {
  const { session, signInDemo } = useSession();
  useEffect(() => {
    if (session.status !== 'authenticated') signInDemo(role);
  }, [session.status, signInDemo, role]);
  return null;
}

function renderPage({
  role = 'owner',
  dashboard = new MockDashboardService({ delayMs: 5 }),
  businessContext = new MockBusinessContextService({ delayMs: 5 }),
  withSwitcher = false,
}: {
  role?: AppRole;
  dashboard?: DashboardService;
  businessContext?: MockBusinessContextService;
  withSwitcher?: boolean;
} = {}) {
  return render(
    <MemoryRouter>
      <I18nProvider>
        <SessionProvider>
          <WorkspaceProvider>
            <SignIn role={role} />
            {withSwitcher ? <BusinessContextSwitcher /> : null}
            <DashboardPage businessContext={businessContext} dashboard={dashboard} />
          </WorkspaceProvider>
        </SessionProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

async function waitForDashboard() {
  await screen.findByRole('heading', { name: 'Demo Grocery Store' }, { timeout: 3000 });
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('DashboardPage — workspace context', () => {
  it('renders the active workspace business, branch, industry and date', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByRole('heading', { name: 'Demo Grocery Store' })).toBeInTheDocument();
    expect(screen.getAllByText('Grocery & Food').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Main Branch').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Demo data').length).toBeGreaterThan(0);
  });

  it('fails closed with an honest prompt when there is no workspace', async () => {
    render(
      <MemoryRouter>
        <I18nProvider>
          <SessionProvider>
            <WorkspaceProvider>
              <DashboardPage
                businessContext={new MockBusinessContextService()}
                dashboard={new MockDashboardService()}
              />
            </WorkspaceProvider>
          </SessionProvider>
        </I18nProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('No business selected')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter demo' })).toHaveAttribute('href', '/demo');
  });

  it('switches business through the shared workspace switcher', async () => {
    renderPage({ withSwitcher: true });
    await waitForDashboard();

    const businessSelect = screen.getByLabelText('Business');
    fireEvent.change(businessSelect, { target: { value: 'biz-demo-pharmacy' } });
    await screen.findByRole('heading', { name: 'Demo Pharmacy' }, { timeout: 3000 });
    expect(screen.getAllByText('Central Branch').length).toBeGreaterThan(0);
  });

  it('scopes metrics to the active branch, not the default branch', async () => {
    const seen: string[] = [];
    const spy: DashboardService = {
      getSummary: async (profile: BusinessProfile) => {
        seen.push(profile.branchId);
        return new MockDashboardService().getSummary(profile);
      },
      getSalesSeries: (p, d) => new MockDashboardService().getSalesSeries(p, d),
      getRecentActivity: (p) => new MockDashboardService().getRecentActivity(p),
      getModules: () => new MockDashboardService().getModules(),
    };
    renderPage({ withSwitcher: true, dashboard: spy });
    await waitForDashboard();
    expect(seen.at(-1)).toBe(MAIN);

    // Grocery has two branches — the topbar switcher exposes the branch select.
    const branchSelect = await screen.findByLabelText('Branch');
    fireEvent.change(branchSelect, { target: { value: BOLE } });
    await waitFor(() => expect(seen.at(-1)).toBe(BOLE));
  });
});

describe('DashboardPage — role-aware content', () => {
  it('expands the full list of business tools on demand', async () => {
    renderPage();
    await waitForDashboard();
    const summary = screen.getByText('All business tools');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');
    expect(screen.getByRole('link', { name: /Sales . POS/ })).toHaveAttribute('href', '/pos');
  });

  it('shows owner shortcuts and keeps manager shortcuts focused on branch work', async () => {
    const owner = renderPage();
    await waitForDashboard();
    expect(screen.getByRole('link', { name: 'Add product' })).toHaveAttribute(
      'href',
      '/app/products/new',
    );
    expect(screen.getByRole('link', { name: 'Expenses' })).toHaveAttribute('href', '/app/expenses');
    owner.unmount();

    renderPage({ role: 'manager' });
    await waitForDashboard();
    expect(screen.queryByRole('link', { name: 'Add product' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Expenses' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
  });

  it('owner sees real module links including the POS entry', async () => {
    renderPage();
    await waitForDashboard();

    for (const name of ['Products', 'Inventory', 'Purchasing', 'Suppliers', 'Reports']) {
      expect(screen.getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    // 'Sales' and 'Sales / POS' both start with "Sales" — disambiguate.
    expect(screen.getByRole('link', { name: /^Sales(?! \/)/ })).toBeInTheDocument();
    // Employees is an honest "coming soon" — no employee service exists.
    expect(screen.getAllByText('Coming soon').length).toBeGreaterThan(0);
    // Owner holds pos.access (backend owner bypass) — POS module is visible.
    expect(screen.getByRole('link', { name: /^Sales \/ POS/ })).toHaveAttribute('href', '/pos');
  });

  it('renders the pending purchase-order KPI from service data', async () => {
    renderPage();
    await waitForDashboard();
    expect(screen.getByText('Orders to approve')).toBeInTheDocument();
  });

  it('manager sees branch ops links and role-appropriate modules', async () => {
    renderPage({ role: 'manager' });
    await waitForDashboard();

    expect(screen.getByText('Branch operations')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Receiving/ })).toHaveAttribute(
      'href',
      '/app/inventory/receiving',
    );
    // Manager has purchasing.prepare → purchasing visible, but no PO
    // approval controls exist on the dashboard.
    expect(screen.getByRole('link', { name: /^Purchasing/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Business settings/ })).not.toBeInTheDocument();
  });

  it('owner sees the setup checklist and business-settings module', async () => {
    renderPage();
    await waitForDashboard();

    await waitFor(
      () =>
        expect(
          screen.getByRole('region', { name: 'Get your business set up' }),
        ).toBeInTheDocument(),
      { timeout: 30000 },
    );
    expect(screen.getByRole('link', { name: /^Inventory/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Business settings/ })).toBeInTheDocument();
  });

  it('manager does not see the setup checklist or business settings', async () => {
    renderPage({ role: 'manager' });
    await waitForDashboard();

    expect(
      screen.queryByRole('region', { name: 'Get your business set up' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Business settings/ })).not.toBeInTheDocument();
    // pos.access is part of the manager role — the POS module is visible.
    expect(screen.getByRole('link', { name: /^Sales \/ POS/ })).toBeInTheDocument();
  });

  it('cashier gets the POS-focused landing only', async () => {
    renderPage({ role: 'cashier' });
    await screen.findByText('Ready to sell?');
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
    expect(screen.queryByText("Today's sales")).not.toBeInTheDocument();
    expect(screen.queryByText('Platform modules')).not.toBeInTheDocument();
  });

  it('surfaces real attention items from the notifications service', async () => {
    renderPage();
    await waitForDashboard();
    // Seeded demo data contains low-stock conditions → real feed items.
    expect(await screen.findByText('Needs attention', {}, { timeout: 12000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View all notifications' })).toHaveAttribute(
      'href',
      '/app/notifications',
    );
  }, 20000);
});

describe('DashboardPage — states', () => {
  it('renders all summary cards', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByText("Today's sales")).toBeInTheDocument();
    expect(screen.getByText('Transactions')).toBeInTheDocument();
    expect(screen.getAllByText('Inventory').length).toBeGreaterThan(0);
    expect(screen.getByText('Low stock')).toBeInTheDocument();
    expect(screen.getByText(/ETB [\d,]+\.\d{2}/)).toBeInTheDocument();
  });

  it('renders the sales chart, recent activity, and module grid', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByRole('img', { name: 'Daily sales' })).toBeInTheDocument();
    expect(screen.getByText('Business profile configured')).toBeInTheDocument();
    expect(screen.getByText('Default branch configured')).toBeInTheDocument();
    expect(screen.getByText('Product setup awaiting completion')).toBeInTheDocument();
  });

  it('shows a loading state while data is fetched', async () => {
    renderPage({ dashboard: new MockDashboardService({ delayMs: 80 }) });
    expect(screen.getByRole('status')).toBeInTheDocument();
    await waitForDashboard();
  });

  it('shows an error state with retry when all services fail', async () => {
    renderPage({ dashboard: new MockDashboardService({ delayMs: 1, failNext: 999 }) });

    expect(
      await screen.findByText('Dashboard unavailable', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows empty states for sections with no data', async () => {
    const empty: DashboardService = {
      getSummary: async (): Promise<DashboardSummary> => ({
        todaySales: 0,
        transactionsToday: 0,
        inventory: { totalSkus: 0, inStock: 0, lowStock: 0, outOfStock: 0 },
        lowStockItems: [],
        pendingPurchaseOrders: null,
      }),
      getSalesSeries: async () => [],
      getRecentActivity: async () => [],
      getModules: async () => [],
    };
    renderPage({ dashboard: empty });
    await waitForDashboard();

    expect(screen.getByText('Nothing to show yet')).toBeInTheDocument();
    expect(screen.getByText('No sales data for this period yet.')).toBeInTheDocument();
    expect(screen.getByText('No recent activity to show.')).toBeInTheDocument();
    // pendingPurchaseOrders: null → the card is absent, not zero.
    expect(screen.queryByText('Orders to approve')).not.toBeInTheDocument();
  });

  it('renders in Amharic', async () => {
    // The language switcher lives in the app topbar — the persisted locale
    // is what I18nProvider reads on mount.
    window.localStorage.setItem('arp.locale', 'am');
    renderPage();
    await waitForDashboard();

    expect(await screen.findByText('እንኳን ደህና መጡ')).toBeInTheDocument();
    expect(screen.getByText('የዛሬ ሽያጭ')).toBeInTheDocument();
    expect(screen.getByText('የቅርብ ጊዜ እንቅስቃሴዎች')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
  });
});

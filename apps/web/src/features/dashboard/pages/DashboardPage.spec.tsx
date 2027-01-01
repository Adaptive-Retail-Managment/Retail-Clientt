import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { SessionProvider, useSession, type AppRole } from '../../../app/contexts/session';
import { WorkspaceProvider } from '../../../app/contexts/workspace';
import { MockBusinessContextService } from '../api/mock-business-context.service';
import { MockDashboardService } from '../api/mock-dashboard.service';
import type { DashboardService, DashboardSummary, RecentSale } from '../api/dashboard.service';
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
    const inner = new MockDashboardService();
    const spy: DashboardService = {
      getSummary: async (profile: BusinessProfile) => {
        seen.push(profile.branchId);
        return inner.getSummary(profile);
      },
      getRecentSales: (p) => inner.getRecentSales(p),
      getSalesSeries: (p, d) => inner.getSalesSeries(p, d),
      getRecentActivity: (p) => inner.getRecentActivity(p),
      getModules: () => inner.getModules(),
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

describe('DashboardPage — overview structure', () => {
  it('renders exactly four summary cards', async () => {
    renderPage();
    await waitForDashboard();

    const cards = document.querySelectorAll('.summary-card');
    expect(cards).toHaveLength(4);
    expect(screen.getAllByText(/ETB [\d,]+\.\d{2}/).length).toBeGreaterThan(0);
  });

  it('opens the today-sales viewer in place and closes back to the overview', async () => {
    renderPage();
    await waitForDashboard();

    fireEvent.click(screen.getByRole('button', { name: /Today's sales/ }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: "Today's sales" }),
    ).toBeInTheDocument();
    // Follow-up action leads to the real sales history module.
    expect(
      within(dialog).getByRole('link', { name: 'Open sales history' }),
    ).toHaveAttribute('href', '/app/sales');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // Overview is untouched — same heading, no navigation occurred.
    expect(screen.getByRole('heading', { name: 'Demo Grocery Store' })).toBeInTheDocument();
  });

  it('opens the catalogue viewer from the total-products card', async () => {
    renderPage();
    await waitForDashboard();

    fireEvent.click(screen.getByRole('button', { name: /Total products/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Total products')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Open catalogue' }),
    ).toHaveAttribute('href', '/app/products-inventory/catalogue');
    // Product rows deep-link into the existing catalogue detail pages.
    await waitFor(() =>
      expect(within(dialog).getAllByRole('link').length).toBeGreaterThan(1),
    );
  });

  it('opens the low-stock viewer with a receive-stock follow-up', async () => {
    renderPage();
    await waitForDashboard();

    fireEvent.click(screen.getByRole('button', { name: /Low stock/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Low stock')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Receive Stock' }),
    ).toHaveAttribute('href', '/app/products-inventory/receiving');
  });

  it('opens the out-of-stock viewer', async () => {
    renderPage();
    await waitForDashboard();

    fireEvent.click(screen.getByRole('button', { name: /Out of stock/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Out of stock')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Receive Stock' }),
    ).toBeInTheDocument();
  });

  it('does not render charts, quick actions, module grids or activity feeds', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.queryByRole('img', { name: 'Daily sales' })).not.toBeInTheDocument();
    expect(screen.queryByText('Quick actions')).not.toBeInTheDocument();
    expect(screen.queryByText('All business tools')).not.toBeInTheDocument();
    expect(screen.queryByText('Recent activity')).not.toBeInTheDocument();
    expect(screen.queryByText('Sales overview')).not.toBeInTheDocument();
  });

  it('opens the recent-sales viewer from the section title', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByText('Recent sales')).toBeInTheDocument();
    expect(screen.getAllByText(/^RCP-\d+$/).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'View all sales' })).toHaveAttribute(
      'href',
      '/app/sales',
    );
    // Each receipt links to the sale detail inside the POS sales area.
    const receipt = screen.getAllByText(/^RCP-\d+$/)[0]!;
    expect(receipt.closest('a')).toHaveAttribute('href', expect.stringContaining('/app/sales/'));

    fireEvent.click(screen.getByRole('button', { name: 'Recent sales' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText(/^RCP-\d+$/).length).toBeGreaterThan(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows attention alerts that deep-link to filtered viewers', async () => {
    renderPage();
    await waitForDashboard();

    // Seeded demo data always has low-stock products for grocery.
    expect(await screen.findByText('Needs attention')).toBeInTheDocument();
    const openLinks = screen.getAllByRole('link', { name: 'Open' });
    const hrefs = openLinks.map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/app/products-inventory?status=low_stock');
  });

  it('opens the attention viewer listing the same alerts', async () => {
    renderPage();
    await waitForDashboard();

    fireEvent.click(await screen.findByRole('button', { name: 'Needs attention' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Needs attention')).toBeInTheDocument();
    expect(
      within(dialog).getAllByRole('link', { name: 'Open' }).length,
    ).toBeGreaterThan(0);
  });

  it('shows the expiry alert only for pharmacy', async () => {
    renderPage({ withSwitcher: true });
    await waitForDashboard();
    expect(screen.queryByText(/expiring soon/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Business'), {
      target: { value: 'biz-demo-pharmacy' },
    });
    await screen.findByRole('heading', { name: 'Demo Pharmacy' }, { timeout: 3000 });
    expect(await screen.findByText(/expiring soon/)).toBeInTheDocument();
    const expiryLink = screen
      .getAllByRole('link', { name: 'Open' })
      .find((a) => a.getAttribute('href') === '/app/products-inventory/expiry');
    expect(expiryLink).toBeDefined();
  });
});

describe('DashboardPage — role-aware content', () => {
  it('cashier gets the POS-focused landing only', async () => {
    renderPage({ role: 'cashier' });
    await screen.findByText('Ready to sell?');
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
    expect(screen.queryByText("Today's sales")).not.toBeInTheDocument();
    expect(screen.queryByText('Recent sales')).not.toBeInTheDocument();
  });

  it('manager sees the same four cards scoped to the branch', async () => {
    renderPage({ role: 'manager' });
    await waitForDashboard();
    expect(document.querySelectorAll('.summary-card')).toHaveLength(4);
    expect(screen.getByText('Recent sales')).toBeInTheDocument();
  });
});

describe('DashboardPage — states', () => {
  it('shows a stable skeleton on first load, then the dashboard', async () => {
    renderPage({ dashboard: new MockDashboardService({ delayMs: 80 }) });
    const busy = document.querySelector('main[aria-busy="true"]');
    expect(busy).not.toBeNull();
    // Skeleton preserves the card grid geometry while loading.
    expect(busy!.querySelectorAll('.summary-card')).toHaveLength(4);
    await waitForDashboard();
    expect(document.querySelector('main[aria-busy="true"]')).toBeNull();
  });

  it('keeps existing content visible while a branch switch reloads', async () => {
    renderPage({ withSwitcher: true });
    await waitForDashboard();
    const heading = screen.getByRole('heading', { name: 'Demo Grocery Store' });

    fireEvent.change(await screen.findByLabelText('Branch'), {
      target: { value: BOLE },
    });
    // The header must not unmount — no full-page skeleton flash.
    expect(screen.getByRole('heading', { name: 'Demo Grocery Store' })).toBe(heading);
    await waitFor(() =>
      expect(screen.getAllByText('Bole Branch').length).toBeGreaterThan(0),
    );
  });

  it('shows an error state with retry when all services fail', async () => {
    renderPage({ dashboard: new MockDashboardService({ delayMs: 1, failNext: 999 }) });

    expect(
      await screen.findByText('Dashboard unavailable', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows an honest empty state when there are no sales', async () => {
    const empty: DashboardService = {
      getSummary: async (): Promise<DashboardSummary> => ({
        todaySales: 0,
        transactionsToday: 0,
        inventory: { totalSkus: 0, inStock: 0, lowStock: 0, outOfStock: 0 },
        lowStockItems: [],
        pendingPurchaseOrders: null,
        expiringSoonItems: null,
      }),
      getRecentSales: async (): Promise<RecentSale[]> => [],
      getSalesSeries: async () => [],
      getRecentActivity: async () => [],
      getModules: async () => [],
    };
    renderPage({ dashboard: empty });
    await waitForDashboard();

    expect(screen.getByText('No sales recorded yet.')).toBeInTheDocument();
    // Zero counts are real data — the attention section stays hidden.
    expect(screen.queryByText('Needs attention')).not.toBeInTheDocument();
  });

  it('shows an inline error with retry when only recent sales fail', async () => {
    const partial: DashboardService = {
      getSummary: (p) => new MockDashboardService().getSummary(p),
      getRecentSales: async () => {
        throw new Error('sales down');
      },
      getSalesSeries: (p, d) => new MockDashboardService().getSalesSeries(p, d),
      getRecentActivity: (p) => new MockDashboardService().getRecentActivity(p),
      getModules: () => new MockDashboardService().getModules(),
    };
    renderPage({ dashboard: partial });
    await waitForDashboard();

    // Cards still render — only the sales section reports the failure.
    expect(screen.getByText("Today's sales")).toBeInTheDocument();
    expect(screen.getByText('Could not load recent sales.')).toBeInTheDocument();
  });

  it('renders in Amharic', async () => {
    window.localStorage.setItem('arp.locale', 'am');
    renderPage();
    await waitForDashboard();

    expect(await screen.findByText('እንኳን ደህና መጡ')).toBeInTheDocument();
    expect(screen.getByText('የዛሬ ሽያጭ')).toBeInTheDocument();
    expect(screen.getByText('የቅርብ ጊዜ ሽያጭዎች')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
  });
});

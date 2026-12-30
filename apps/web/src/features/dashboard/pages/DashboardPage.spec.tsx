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
import type { DashboardService } from '../api/dashboard.service';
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
  it('renders the welcome header with business name and localized date', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByRole('heading', { name: 'Demo Grocery Store' })).toBeInTheDocument();
    expect(screen.getByText(/Welcome back/)).toBeInTheDocument();
    // Localized long date (weekday, month, day, year) under the active locale.
    expect(document.querySelector('time.dashboard-header__date')).not.toBeNull();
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

describe('DashboardPage — summary cards', () => {
  it('renders exactly the four summary cards with real values', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByText("Today's sales")).toBeInTheDocument();
    expect(screen.getByText('Transactions')).toBeInTheDocument();
    expect(screen.getAllByText('Inventory').length).toBeGreaterThan(0);
    expect(screen.getByText('Low stock')).toBeInTheDocument();
    expect(screen.getByText(/ETB [\d,]+\.\d{2}/)).toBeInTheDocument();
    // The retired fifth KPI card must not come back.
    expect(screen.queryByText('Orders to approve')).not.toBeInTheDocument();
  });

  it('shows skeleton placeholders inside the cards while loading', async () => {
    const { container } = renderPage({ dashboard: new MockDashboardService({ delayMs: 80 }) });
    const grid = container.querySelector('.summary-grid');
    expect(grid).toHaveAttribute('aria-busy', 'true');
    expect(grid?.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
    await waitForDashboard();
    expect(container.querySelector('.summary-grid')).not.toHaveAttribute('aria-busy');
  });
});

describe('DashboardPage — quick actions', () => {
  it('owner sees all four quick-action cards with labeled buttons', async () => {
    renderPage();
    await waitForDashboard();

    for (const name of ['Add product', 'Open POS', 'Stock adjustments & counts', 'Expenses']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getByText('Add a product to your catalog')).toBeInTheDocument();
    expect(screen.getByText('Open the point of sale')).toBeInTheDocument();
  });

  it('manager sees only the actions their role allows', async () => {
    renderPage({ role: 'manager' });
    await waitForDashboard();

    expect(screen.queryByRole('link', { name: 'Add product' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Expenses' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
    expect(screen.getByRole('link', { name: 'Stock adjustments & counts' })).toHaveAttribute(
      'href',
      '/app/inventory/adjustments',
    );
  });
});

describe('DashboardPage — needs attention & finance', () => {
  it('surfaces real attention items from the notifications service', async () => {
    renderPage();
    await waitForDashboard();
    // Seeded demo data contains low-stock conditions → real feed items.
    // The section shell renders immediately; the feed resolves async.
    expect(
      await screen.findByRole('link', { name: 'View all notifications' }, { timeout: 12000 }),
    ).toHaveAttribute('href', '/app/notifications');
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
  }, 20000);

  it('owner sees the financial overview card for the current month', async () => {
    renderPage();
    await waitForDashboard();

    expect(screen.getByRole('heading', { name: 'Financial overview' })).toBeInTheDocument();
    expect(screen.getByText('Month to date')).toBeInTheDocument();
  });
});

describe('DashboardPage — states', () => {
  it('shows an error state with retry when the dashboard service fails', async () => {
    renderPage({ dashboard: new MockDashboardService({ delayMs: 1, failNext: 999 }) });

    expect(
      await screen.findByText('Dashboard unavailable', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('cashier gets the POS-focused landing only', async () => {
    renderPage({ role: 'cashier' });
    await screen.findByText('Ready to sell?');
    expect(screen.getByRole('link', { name: 'Open POS' })).toHaveAttribute('href', '/pos');
    expect(screen.queryByText("Today's sales")).not.toBeInTheDocument();
  });

  it('renders in Amharic', async () => {
    // The language switcher lives in the app topbar — the persisted locale
    // is what I18nProvider reads on mount.
    window.localStorage.setItem('arp.locale', 'am');
    renderPage();
    await waitForDashboard();

    expect(await screen.findByText(/እንኳን ደህና መጡ/)).toBeInTheDocument();
    expect(screen.getByText('የዛሬ ሽያጭ')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');
  });
});

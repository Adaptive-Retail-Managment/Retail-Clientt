import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import { getDemoDatabase, DemoDatabase } from '../../../lib/demo/idb';
import { getOfflineStore, OfflineQueue } from '../../../lib/offline';
import { ROLE_PERMISSIONS, type SessionState } from '../../../app/contexts/session';
import { DemoCatalogService } from '../../catalog/api/demo-catalog.service';
import {
  DemoInventoryService,
  type InventoryActor,
} from '../../inventory/api/demo-inventory.service';
import { DemoSalesService, type SalesActor } from '../api/demo-sales.service';
import { SalesLayout } from './SalesLayout';
import { SalesHistoryPage } from './SalesHistoryPage';
import { RegisterSettingsPage } from './RegisterSettingsPage';
import { SalesAnalyticsPage } from './SalesAnalyticsPage';
import { SaleDetailPage } from './SaleDetailPage';

const GROCERY = 'biz-demo-grocery';
const MAIN = 'br-demo-grocery-main';
const BOLE = 'br-demo-grocery-bole';

const BRANCHES: Record<string, { branchId: string; branchName: string }[]> = {
  [GROCERY]: [
    { branchId: MAIN, branchName: 'Main Branch' },
    { branchId: BOLE, branchName: 'Bole Branch' },
  ],
  'biz-demo-pharmacy': [{ branchId: 'br-demo-pharmacy-main', branchName: 'Central Branch' }],
  'biz-demo-fashion': [
    { branchId: 'br-demo-fashion-main', branchName: 'Bole Branch' },
    { branchId: 'br-demo-fashion-merkato', branchName: 'Merkato Branch' },
  ],
  'biz-demo-cosmetics': [
    { branchId: 'br-demo-cosmetics-main', branchName: 'Mexico Branch' },
    { branchId: 'br-demo-cosmetics-bole', branchName: 'Bole Branch' },
  ],
};

const OWNER: SalesActor & InventoryActor = {
  userId: 'u-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const CASHIER_SERVICE_ACTOR: SalesActor = {
  userId: 'demo-cashier',
  displayName: 'Demo Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [MAIN, BOLE],
};

let mockSession: SessionState = { status: 'unauthenticated', user: null, memberships: [] };

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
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

let db: DemoDatabase;

function sessionFor(role: 'manager' | 'cashier'): SessionState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Demo User' },
    memberships: [{ businessId: GROCERY, role, branchIds: [MAIN, BOLE] }],
  };
}

function SetWorkspace() {
  const { setActiveBusiness, setActiveBranch } = useWorkspace();
  useEffect(() => {
    setActiveBusiness(GROCERY);
    setActiveBranch(MAIN);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Mounts the real /app/sales route tree: layout sections + sale detail. */
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <Routes>
              <Route path="/app/sales" element={<SalesLayout />}>
                <Route index element={<SalesHistoryPage />} />
                <Route path="registers" element={<RegisterSettingsPage />} />
                <Route path="analytics" element={<SalesAnalyticsPage />} />
              </Route>
              <Route path="/app/sales/:saleId" element={<SaleDetailPage />} />
            </Routes>
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true });
}

/** Enqueue an oversize offline sale through the shared queue, then sync → rejection + exception. */
async function seedRejectedException() {
  const svc = new DemoSalesService(db, CASHIER_SERVICE_ACTOR, new OfflineQueue(getOfflineStore()));
  setOnline(false);
  try {
    await svc.checkout(GROCERY, {
      branchId: MAIN,
      lines: [{ productId: 'prod-g-rice-5', qty: 99999 }],
      payment: { method: 'card' },
      clientTransactionId: 'ctx-page-spec-exc',
    });
  } finally {
    setOnline(true);
  }
  await svc.syncPending();
}

beforeAll(async () => {
  db = getDemoDatabase();
  const catalog = new DemoCatalogService(db, async (b) => BRANCHES[b] ?? []);
  await catalog.resetDemoData();
  const inventory = new DemoInventoryService(db, OWNER);
  await inventory.listBalances(GROCERY); // trigger inventory seed
  const sales = new DemoSalesService(db, OWNER, new OfflineQueue(getOfflineStore()));
  await sales.resetDemoData();
  await seedRejectedException();
});

afterEach(() => {
  cleanup();
  mockSession = { status: 'unauthenticated', user: null, memberships: [] };
});

afterAll(() => {
  setOnline(true);
});

describe('Sales module', () => {
  it('lists seeded sales history for the active business', async () => {
    mockSession = sessionFor('manager');
    renderAt('/app/sales');

    expect(await screen.findAllByText(/RCP-G-/)).not.toHaveLength(0);
    // Pharmacy receipts never leak into the grocery business view.
    expect(screen.queryByText('RCP-P-0001')).not.toBeInTheDocument();
  });

  it('search filters the sales history', async () => {
    mockSession = sessionFor('manager');
    renderAt('/app/sales');
    await screen.findAllByText(/RCP-G-/);

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: 'RCP-P-0001' },
    });
    expect(await screen.findByText('No sales match the current filters.')).toBeInTheDocument();
  });

  it('register settings section shows session history with expected cash', async () => {
    mockSession = sessionFor('manager');
    renderAt('/app/sales/registers');

    expect(await screen.findAllByText('Register 1')).not.toHaveLength(0);
    expect(screen.getAllByText('Open').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Closed').length).toBeGreaterThan(0);
  });

  it('cashier sees exceptions but cannot resolve them', async () => {
    mockSession = sessionFor('cashier');
    renderAt('/app/sales/analytics');

    fireEvent.click(screen.getByRole('tab', { name: 'Exceptions' }));
    expect(await screen.findByText(/Insufficient stock/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument();
  });

  it('manager resolves an exception as written off', async () => {
    mockSession = sessionFor('manager');
    renderAt('/app/sales/analytics');
    await screen.findAllByRole('tab', { name: 'Exceptions' });

    fireEvent.click(screen.getByRole('tab', { name: 'Exceptions' }));
    const resolveBtn = await screen.findByRole('button', { name: 'Resolve' });
    fireEvent.click(resolveBtn);

    expect(await screen.findByText('Resolve exception')).toBeInTheDocument();
    // Row button + dialog confirm share the label — click the dialog's (last).
    const resolveButtons = screen.getAllByRole('button', { name: 'Resolve' });
    fireEvent.click(resolveButtons[resolveButtons.length - 1]!);

    await waitFor(() => {
      expect(screen.getAllByText('Resolved').length).toBeGreaterThan(0);
    });
  });

  it('sync status filter surfaces rejected offline transactions', async () => {
    mockSession = sessionFor('manager');
    renderAt('/app/sales');
    await screen.findAllByText(/RCP-G-/);

    const syncSelect = screen.getByLabelText(/Sync status/);

    fireEvent.change(syncSelect, { target: { value: 'pending_sync' } });
    expect(
      await screen.findByText('No sales match the current filters.'),
    ).toBeInTheDocument();

    // The seeded rejected offline sale (ctx-page-spec-exc) appears as a
    // pending-style row — it was never committed as a Sale record.
    fireEvent.change(syncSelect, { target: { value: 'rejected' } });
    expect(await screen.findByText(/PENDING-/)).toBeInTheDocument();
    expect(screen.getAllByText('Rejected').length).toBeGreaterThan(0);
  });
});

describe('SaleDetailPage', () => {
  it('shows the receipt and offers return processing to physical roles', async () => {
    mockSession = sessionFor('manager');
    renderAt('/app/sales/sale-demo-g-001');

    expect((await screen.findAllByText('RCP-G-0001')).length).toBeGreaterThan(0);
    expect(screen.getByText('Receipt no.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Process return' })).toBeInTheDocument();
  });
});

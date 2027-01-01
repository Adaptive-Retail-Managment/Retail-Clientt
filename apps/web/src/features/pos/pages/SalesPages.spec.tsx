import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import { SalesPage } from './SalesPage';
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

function renderAt(path: string, element: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <Routes>
              <Route path="/pos" element={element} />
              <Route path="/pos/:saleId" element={element} />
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

describe('SalesPage', () => {
  it('displays unified sales workspace with stats and action cards', async () => {
    mockSession = sessionFor('manager');
    renderAt('/pos', <SalesPage />);

    expect(await screen.findByText('Sales')).toBeInTheDocument();
    expect(await screen.findByText('Total Sales')).toBeInTheDocument();
    expect(await screen.findByText('Active Registers')).toBeInTheDocument();
    expect((await screen.findAllByText('Sales History')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Register Sessions')).length).toBeGreaterThan(0);
  });

  it('displays sales history section', async () => {
    mockSession = sessionFor('manager');
    renderAt('/pos', <SalesPage />);

    expect(await screen.findByText('Sales')).toBeInTheDocument();
    // Sales should be listed
    expect(await screen.findAllByText(/RCP-G-/)).not.toHaveLength(0);
  });

  it('filters sales history', async () => {
    mockSession = sessionFor('manager');
    renderAt('/pos', <SalesPage />);

    const searchInput = await screen.findByLabelText('Search');
    fireEvent.change(searchInput, { target: { value: 'RCP-P-0001' } });
    // Should show empty state after filtering
    expect(await screen.findByText('No sales match the current filters.')).toBeInTheDocument();
  });

  it('displays register sessions section', async () => {
    mockSession = sessionFor('manager');
    renderAt('/pos', <SalesPage />);

    expect((await screen.findAllByText('Register Sessions')).length).toBeGreaterThan(0);
    expect(await screen.findAllByText('Register 1')).not.toHaveLength(0);
  });

  it('cashier sees pending and exceptions sections', async () => {
    mockSession = sessionFor('cashier');
    renderAt('/pos', <SalesPage />);

    expect((await screen.findAllByText('Pending Sync')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Reconciliation Exceptions')).length).toBeGreaterThan(0);
  });
});

describe('SaleDetailPage', () => {
  it('shows the receipt and offers return processing to physical roles', async () => {
    mockSession = sessionFor('manager');
    renderAt('/pos/sale-demo-g-001', <SaleDetailPage />);

    expect((await screen.findAllByText('RCP-G-0001')).length).toBeGreaterThan(0);
    expect(screen.getByText('Receipt no.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Process return' })).toBeInTheDocument();
  });
});

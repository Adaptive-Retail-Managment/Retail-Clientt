import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import { DemoDatabase } from '../../../lib/demo/idb';
import { ROLE_PERMISSIONS, type SessionState } from '../../../app/contexts/session';
import { DemoInventoryService, type InventoryActor } from '../api/demo-inventory.service';
import { DemoCatalogService } from '../../catalog/api/demo-catalog.service';
import type { InventoryService } from '../api/inventory.service';
import { StockPage } from './StockPage';
import { InventoryOverviewPage } from './InventoryOverviewPage';
import { StocktakesPage } from './StocktakesPage';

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

const OWNER_ACTOR: InventoryActor = {
  userId: 'u-owner',
  displayName: 'Demo Owner',
  permissions: ROLE_PERMISSIONS.owner,
  branchIds: [],
};
const ADMIN_ACTOR: InventoryActor = {
  userId: 'u-admin',
  displayName: 'Demo Admin',
  permissions: ROLE_PERMISSIONS.business_admin,
  branchIds: [],
};

let dbCounter = 0;
let db: DemoDatabase;
let service: InventoryService;

function authenticated(role: 'owner' | 'business_admin' | 'manager' | 'cashier'): SessionState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Demo User' },
    memberships: [
      {
        businessId: 'biz-demo-grocery',
        role,
        branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
      },
    ],
  };
}

function SetWorkspace() {
  const { setActiveBusiness, setActiveBranch } = useWorkspace();
  useEffect(() => {
    setActiveBusiness('biz-demo-grocery');
    setActiveBranch('br-demo-grocery-main');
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
              <Route path={path} element={element} />
            </Routes>
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

const BRANCHES: Record<string, { branchId: string; branchName: string }[]> = {
  'biz-demo-grocery': [
    { branchId: 'br-demo-grocery-main', branchName: 'Main Branch' },
    { branchId: 'br-demo-grocery-bole', branchName: 'Bole Branch' },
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

async function setup(role: 'owner' | 'business_admin' | 'manager', actor: InventoryActor) {
  mockSession = authenticated(role);
  db = new DemoDatabase(undefined, `arp-inv-page-${++dbCounter}`);
  // Catalog products must exist in the same DB for product lookups on mutations.
  const catalog = new DemoCatalogService(db, async (b) => BRANCHES[b] ?? []);
  await catalog.resetDemoData();
  service = new DemoInventoryService(db, actor);
}

afterEach(() => {
  cleanup();
  mockSession = { status: 'unauthenticated', user: null, memberships: [] };
});

async function searchStock(term: string) {
  fireEvent.change(await screen.findByLabelText('Search'), { target: { value: term } });
}

describe('Inventory pages', () => {
  it('stock page lists seeded balances and shows adjust for owner', async () => {
    await setup('owner', OWNER_ACTOR);
    renderAt('/app/inventory/stock', <StockPage service={service} />);

    await searchStock('rice');
    // One balance row per branch.
    expect((await screen.findAllByText('Long Grain Rice 5kg')).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Adjust' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Stock overview')).toBeInTheDocument();
  });

  it('hides adjust actions for business_admin (digital-only role)', async () => {
    await setup('business_admin', ADMIN_ACTOR);
    renderAt('/app/inventory/stock', <StockPage service={service} />);

    await searchStock('rice');
    expect((await screen.findAllByText('Long Grain Rice 5kg')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Adjust' })).not.toBeInTheDocument();
  });

  it('filters stock by search text', async () => {
    await setup('owner', OWNER_ACTOR);
    renderAt('/app/inventory/stock', <StockPage service={service} />);

    await searchStock('teff');
    await waitFor(() => {
      expect(screen.queryByText('Long Grain Rice 5kg')).not.toBeInTheDocument();
    });
    expect((await screen.findAllByText(/Teff/)).length).toBeGreaterThan(0);
  });

  it('adjusts stock through the dialog and updates the balance', async () => {
    await setup('owner', OWNER_ACTOR);
    renderAt('/app/inventory/stock', <StockPage service={service} />);
    await searchStock('rice');
    await screen.findAllByText('Long Grain Rice 5kg');

    // Open the adjust dialog on the first rice row.
    const riceRow = screen.getAllByText('Long Grain Rice 5kg')[0]!.closest('tr')!;
    fireEvent.click(riceRow.querySelector('button')!);

    expect(await screen.findByText('Adjust stock')).toBeInTheDocument();
    const qtyInput = screen.getByPlaceholderText('e.g. -3 or 10');
    fireEvent.change(qtyInput, { target: { value: '-2' } });
    // Reason defaults to data correction — confirm.
    const dialog = screen.getByRole('dialog');
    const confirm = Array.from(dialog.querySelectorAll('button')).find(
      (b) => b.textContent === 'Apply adjustment',
    );
    fireEvent.click(confirm!);

    await waitFor(() => {
      expect(screen.queryByText('Adjust stock')).not.toBeInTheDocument();
    });

    // Verify via the service that the movement + balance were written.
    const bal = await service.getBalance(
      'biz-demo-grocery',
      'br-demo-grocery-main',
      'prod-g-rice-5',
    );
    const movements = await service.listMovements('biz-demo-grocery', {
      productId: 'prod-g-rice-5',
      type: 'adjustment',
    });
    expect(movements.items.length).toBeGreaterThan(0);
    expect(movements.items[0]!.qtyDelta).toBe(-2);
    expect(bal).toBeTruthy();
  });

  it('overview renders summary cards from real data', async () => {
    await setup('owner', OWNER_ACTOR);
    renderAt('/app/inventory', <InventoryOverviewPage />);

    expect(await screen.findByText('Inventory overview')).toBeInTheDocument();
    expect(await screen.findByText('Stock items')).toBeInTheDocument();
    expect(screen.getAllByText('Pending work').length).toBeGreaterThan(0);
    // Seeded workflows → pending counts are non-zero somewhere on the page.
    expect(await screen.findByText('Recent stock movements')).toBeInTheDocument();
  });

  it('stocktakes page lists seeded stocktakes with status badges', async () => {
    await setup('owner', OWNER_ACTOR);
    renderAt('/app/inventory/stocktakes', <StocktakesPage service={service} />);

    expect(await screen.findByText('Stocktakes')).toBeInTheDocument();
    expect(await screen.findByText('st-demo-grocery-dairy')).toBeInTheDocument();
    expect(await screen.findByText('st-demo-grocery-oct')).toBeInTheDocument();
    // Tenant isolation: the pharmacy stocktake must not leak into grocery view.
    expect(screen.queryByText('st-demo-pharmacy-full')).not.toBeInTheDocument();
    expect(screen.getAllByText('In progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);
  });
});

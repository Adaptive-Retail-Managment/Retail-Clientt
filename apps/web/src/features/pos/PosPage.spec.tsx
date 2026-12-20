import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../lib/i18n/i18n';
import { SessionProvider, ROLE_PERMISSIONS, type SessionState } from '../../app/contexts/session';
import { WorkspaceProvider } from '../../app/contexts/workspace';
import { ToastProvider } from '../../components/ui';
import { DemoDatabase } from '../../lib/demo/idb';
import { IdbTransactionStore, OfflineQueue } from '../../lib/offline';
import { DemoCatalogService } from '../catalog/api/demo-catalog.service';
import { DemoInventoryService } from '../inventory/api/demo-inventory.service';
import { defaultBusinessContextService } from '../dashboard/api/mock-business-context.service';
import type { BusinessContextService } from '../dashboard/api/business-context.service';
import { DemoSalesService, type SalesActor } from './api/demo-sales.service';
import type { SalesService } from './api/sales.service';
import { PosPage } from './PosPage';
import { getBusinessContextService } from '../../lib/service-factories';

vi.mock('../../lib/service-factories', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/service-factories')>();
  return { ...actual, getBusinessContextService: vi.fn() };
});

const mockContextService = vi.mocked(getBusinessContextService);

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

const CASHIER: SalesActor = {
  userId: 'demo-cashier',
  displayName: 'Demo Cashier',
  permissions: ROLE_PERMISSIONS.cashier,
  branchIds: [MAIN, BOLE],
};

let mockSession: SessionState = {
  status: 'unauthenticated',
  user: null,
  memberships: [],
};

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

let counter = 0;
let service: SalesService;

async function setup(actor: SalesActor = CASHIER) {
  mockSession = {
    status: 'authenticated',
    user: { id: 'demo-cashier', displayName: 'Demo Cashier' },
    memberships: [
      {
        businessId: GROCERY,
        role: 'cashier',
        branchIds: [MAIN, BOLE],
      },
    ],
  };

  const db = new DemoDatabase(undefined, `arp-pos-page-${++counter}`);

  const catalog = new DemoCatalogService(db, async (businessId) => {
    return BRANCHES[businessId] ?? [];
  });

  await catalog.resetDemoData();

  // Trigger inventory seeding (owner-scoped read is enough).
  const ownerInv = new DemoInventoryService(db, {
    userId: 'o',
    displayName: 'Owner',
    permissions: ROLE_PERMISSIONS.owner,
    branchIds: [],
  });

  await ownerInv.listBalances(GROCERY);

  const queue = new OfflineQueue(new IdbTransactionStore(undefined, `arp-pos-q-${counter}`));

  service = new DemoSalesService(db, actor, queue);

  // Default: POS resolves business/branch profiles through the same
  // mode-aware factory the dashboard uses — demo registry in demo mode.
  mockContextService.mockReturnValue(defaultBusinessContextService);
}

function renderPos() {
  return render(
    <MemoryRouter>
      <I18nProvider>
        <ToastProvider>
          <SessionProvider>
            <WorkspaceProvider>
              <PosPage service={service} />
            </WorkspaceProvider>
          </SessionProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

/** Wait for the async business profiles, then pick grocery + main branch. */
async function selectGroceryContext() {
  const businessSelect = await screen.findByLabelText('Select business');

  await waitFor(() => {
    expect(
      within(businessSelect).getByRole('option', {
        name: 'Demo Grocery Store',
      }),
    ).toBeTruthy();
  });

  fireEvent.change(businessSelect, {
    target: { value: GROCERY },
  });

  const branchSelect = await screen.findByLabelText('Select branch');

  await waitFor(() => {
    expect(
      within(branchSelect).getByRole('option', {
        name: 'Main Branch',
      }),
    ).toBeTruthy();
  });

  fireEvent.change(branchSelect, {
    target: { value: MAIN },
  });
}

afterEach(() => {
  cleanup();
  mockContextService.mockReset();

  mockSession = {
    status: 'unauthenticated',
    user: null,
    memberships: [],
  };
});

describe('PosPage', () => {
  it('prompts for business/branch context before selling', async () => {
    await setup();
    // No session membership → workspace stays empty → POS must gate on
    // explicit context selection rather than auto-resolving one.
    mockSession = { status: 'unauthenticated', user: null, memberships: [] };
    renderPos();

    expect(
      await screen.findByText('Choose a business and branch to start selling.'),
    ).toBeInTheDocument();
  });

  it('lists real catalog products with stock once context is set', async () => {
    await setup();
    renderPos();
    await selectGroceryContext();

    expect(
      await screen.findByRole('button', {
        name: /Long Grain Rice 5kg/,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', {
        name: /Teff \(ዳጉሳ\) 1kg/,
      }),
    ).toBeInTheDocument();

    // Seeded open register session → no register gate.
    expect(screen.queryByText('Open a register to start selling')).not.toBeInTheDocument();
  });

  it('adds items, computes totals and completes a cash checkout', async () => {
    await setup();
    renderPos();
    await selectGroceryContext();

    await screen.findByRole('button', {
      name: /Long Grain Rice 5kg/,
    });

    const cart = screen.getByRole('complementary', {
      name: 'Cart',
    });

    // Rice 320 ×1 → subtotal 320, tax 48, total 368.
    fireEvent.click(
      screen.getByRole('button', {
        name: /Long Grain Rice 5kg/,
      }),
    );

    expect(within(cart).getByText('ETB 368.00')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: /Charge ETB 368\.00/,
      }),
    );

    // Cash checkout dialog — tender exact amount.
    expect(await screen.findByText('Checkout')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Cash received from customer'), {
      target: { value: '400' },
    });

    fireEvent.click(
      screen.getByRole('button', {
        name: /Confirm ETB 368\.00/,
      }),
    );

    // Receipt appears.
    expect(await screen.findByText('Receipt no.')).toBeInTheDocument();

    expect(screen.getByText(/RCP-G-/)).toBeTruthy();

    expect(screen.getByText('ETB 32.00')).toBeInTheDocument(); // change

    // Sale persisted with stock deduction.
    const page = await service.listSales(GROCERY, {
      branchId: MAIN,
    });

    const latest = page.items.find(
      (sale) =>
        sale.syncStatus === 'synced' &&
        sale.items.some((item) => item.productId === 'prod-g-rice-5') &&
        sale.payment.changeGiven === 32,
    );

    expect(latest).toBeTruthy();
    expect(latest!.payment.method).toBe('cash');
    expect(latest!.payment.changeGiven).toBe(32);
  });

  it('rejects insufficient cash payment without charging', async () => {
    await setup();
    renderPos();
    await selectGroceryContext();

    await screen.findByRole('button', {
      name: /Long Grain Rice 5kg/,
    });

    fireEvent.click(
      screen.getByRole('button', {
        name: /Long Grain Rice 5kg/,
      }),
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: /Charge ETB 368\.00/,
      }),
    );

    await screen.findByText('Checkout');

    fireEvent.change(screen.getByPlaceholderText('Cash received from customer'), {
      target: { value: '100' },
    });

    expect(await screen.findByText('Amount tendered is less than the total.')).toBeInTheDocument();

    expect(
      screen.getByRole('button', {
        name: /Confirm ETB 368\.00/,
      }),
    ).toBeDisabled();
  });

  it('filters products by search', async () => {
    await setup();
    renderPos();
    await selectGroceryContext();

    await screen.findByRole('button', {
      name: /Long Grain Rice 5kg/,
    });

    fireEvent.change(screen.getByLabelText('Search products or SKU…'), {
      target: { value: 'teff' },
    });

    await waitFor(() => {
      expect(
        screen.queryByRole('button', {
          name: /Long Grain Rice 5kg/,
        }),
      ).not.toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', {
        name: /Teff \(ዳጉሳ\) 1kg/,
      }),
    ).toBeInTheDocument();
  });

  it('loads business/branch options via the mode-aware context service (API profiles)', async () => {
    await setup();

    // API-mode style profiles: real business/branch ids that do NOT exist in
    // the demo registry — proves POS never reads demo profiles in api mode.
    const apiProfiles: BusinessContextService = {
      listProfiles: async () => [
        {
          businessId: 'biz-api-1',
          businessName: 'API Biz One',
          industry: 'grocery',
          branchId: 'br-api-1',
          branchName: 'Main',
          branches: [
            { branchId: 'br-api-1', branchName: 'Main' },
            { branchId: 'br-api-2', branchName: 'Annex' },
          ],
          isDemo: false,
        },
      ],
      getContext: async (businessId: string) => {
        const p = (await apiProfiles.listProfiles()).find((x) => x.businessId === businessId);
        if (!p) throw new Error('unknown');
        return p;
      },
    };
    mockContextService.mockReturnValue(apiProfiles);

    mockSession = {
      status: 'authenticated',
      user: { id: 'u-api', displayName: 'API Owner' },
      memberships: [
        { businessId: 'biz-api-1', role: 'owner', branchIds: ['br-api-1', 'br-api-2'] },
      ],
    };

    renderPos();

    const businessSelect = await screen.findByLabelText('Select business');
    await waitFor(() => {
      expect(within(businessSelect).getByRole('option', { name: 'API Biz One' })).toBeTruthy();
    });
    // The demo registry must not leak into api mode.
    expect(
      within(businessSelect).queryByRole('option', { name: 'Demo Grocery Store' }),
    ).not.toBeInTheDocument();

    const branchSelect = screen.getByLabelText('Select branch');
    await waitFor(() => {
      expect(within(branchSelect).getByRole('option', { name: 'Annex' })).toBeTruthy();
    });
    // Workspace auto-resolved the first membership branch.
    expect(branchSelect).toHaveValue('br-api-1');
    expect(mockContextService).toHaveBeenCalled();
  });

  it('switching business on POS updates branch options and active branch', async () => {
    const actor: SalesActor = {
      ...CASHIER,
      branchIds: [MAIN, BOLE, 'br-demo-pharmacy-main'],
    };
    await setup(actor);

    mockSession = {
      status: 'authenticated',
      user: { id: 'demo-cashier', displayName: 'Demo Cashier' },
      memberships: [
        { businessId: GROCERY, role: 'cashier', branchIds: [MAIN, BOLE] },
        {
          businessId: 'biz-demo-pharmacy',
          role: 'cashier',
          branchIds: ['br-demo-pharmacy-main'],
        },
      ],
    };

    renderPos();

    const businessSelect = await screen.findByLabelText('Select business');
    await waitFor(() => {
      expect(within(businessSelect).getByRole('option', { name: 'Demo Pharmacy' })).toBeTruthy();
    });

    fireEvent.change(businessSelect, { target: { value: 'biz-demo-pharmacy' } });

    const branchSelect = screen.getByLabelText('Select branch');
    // Branch options now come from the pharmacy profile only.
    await waitFor(() => {
      expect(within(branchSelect).getByRole('option', { name: 'Central Branch' })).toBeTruthy();
    });
    expect(
      within(branchSelect).queryByRole('option', { name: 'Main Branch' }),
    ).not.toBeInTheDocument();
    // Switching business must not dead-end on a null branch — the first
    // active branch of the new business is selected automatically.
    await waitFor(() => {
      expect(branchSelect).toHaveValue('br-demo-pharmacy-main');
    });
  });
});

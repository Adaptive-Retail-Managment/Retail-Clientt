import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import type { SessionState } from '../../../app/contexts/session';
import { PurchasingLayout } from './PurchasingLayout';
import { PurchasingOverviewPage } from './PurchasingOverviewPage';
import { PurchaseOrdersPage } from './PurchaseOrdersPage';
import { PurchaseOrderDetailPage } from './PurchaseOrderDetailPage';
import { SuppliersPage } from './SuppliersPage';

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

function authenticated(role: 'owner' | 'business_admin' | 'manager' | 'cashier'): SessionState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Demo User' },
    memberships: [{ businessId: 'biz-demo-grocery', role, branchIds: ['br-demo-grocery-main'] }],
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

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <Routes>
              <Route path="/app/purchasing" element={<PurchasingLayout />}>
                <Route index element={<PurchasingOverviewPage />} />
                <Route path="orders" element={<PurchaseOrdersPage />} />
                <Route path="orders/:orderId" element={<PurchaseOrderDetailPage />} />
                <Route path="suppliers" element={<SuppliersPage />} />
              </Route>
            </Routes>
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('Purchasing pages', () => {
  it('overview shows live summary cards and recent activity', async () => {
    mockSession = authenticated('owner');
    renderAt('/app/purchasing');
    expect(await screen.findByText('Active suppliers')).toBeInTheDocument();
    expect(screen.getByText('Pending approval')).toBeInTheDocument();
    expect(screen.getByText('Outstanding units')).toBeInTheDocument();
  });

  it('orders list shows seeded purchase orders', async () => {
    mockSession = authenticated('owner');
    renderAt('/app/purchasing/orders');
    expect(await screen.findByText('PO-0001')).toBeInTheDocument();
    expect(screen.getAllByText('Addis Ababa Grain Suppliers').length).toBeGreaterThan(0);
  });

  it('order detail shows lifecycle actions for a draft (owner)', async () => {
    mockSession = authenticated('owner');
    renderAt('/app/purchasing/orders/po-g-0002');
    expect(await screen.findByText('PO-0002')).toBeInTheDocument();
    expect(screen.getByText('Submit for approval')).toBeInTheDocument();
    expect(screen.getByText('Edit draft')).toBeInTheDocument();
  });

  it('order detail hides approval from manager', async () => {
    mockSession = authenticated('manager');
    renderAt('/app/purchasing/orders/po-g-0003');
    expect(await screen.findByText('PO-0003')).toBeInTheDocument();
    expect(screen.queryByText('Approve')).not.toBeInTheDocument();
  });

  it('suppliers directory lists seeded suppliers', async () => {
    mockSession = authenticated('owner');
    renderAt('/app/purchasing/suppliers');
    expect(await screen.findByText('Addis Ababa Grain Suppliers')).toBeInTheDocument();
    expect(screen.getByText('Gulle Fresh Produce PLC')).toBeInTheDocument();
  });

  it('cashier sees no purchasing data (service rejects)', async () => {
    mockSession = authenticated('cashier');
    renderAt('/app/purchasing/orders');
    // Service fails closed — page shows its error/empty state, not data.
    await screen.findByText('PO-0001', {}, { timeout: 3000 }).catch(() => {});
    expect(screen.queryByText('PO-0001')).not.toBeInTheDocument();
  });
});

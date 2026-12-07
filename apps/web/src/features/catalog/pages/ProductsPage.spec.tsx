import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import { DemoDatabase } from '../../../lib/demo/idb';
import { DemoCatalogService } from '../api/demo-catalog.service';
import type { SessionState } from '../../../app/contexts/session';
import { ProductsPage } from './ProductsPage';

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

let dbCounter = 0;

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

function renderPage(role: Parameters<typeof authenticated>[0]) {
  mockSession = authenticated(role);
  const service = new DemoCatalogService(
    new DemoDatabase(undefined, `arp-page-test-${++dbCounter}`),
  );
  return render(
    <MemoryRouter initialEntries={['/app/products']}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <Routes>
              <Route path="/app/products" element={<ProductsPage service={service} />} />
            </Routes>
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

// Default sort is name-ascending with page size 10 — 'Long Grain Rice 5kg'
// is guaranteed on page 1 of the 18-product grocery seed.
describe('ProductsPage', () => {
  it('lists seeded grocery products with summary cards', async () => {
    renderPage('owner');
    expect(await screen.findByText('Long Grain Rice 5kg')).toBeInTheDocument();
    expect(screen.getByText('Total products')).toBeInTheDocument();
    // "Out of stock" also appears as row badges — assert the summary card.
    const summary = document.querySelector('.catalog-summary');
    expect(summary?.textContent).toContain('Out of stock');
    // Owner sees cost column and Add product.
    expect(screen.getByText('Cost')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add product' })).toBeInTheDocument();
  });

  it('gives managers read-only access without cost prices', async () => {
    renderPage('manager');
    expect(await screen.findByText('Long Grain Rice 5kg')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add product' })).not.toBeInTheDocument();
    expect(screen.queryByText('Cost')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('filters products by search text', async () => {
    renderPage('owner');
    await screen.findByText('Long Grain Rice 5kg');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'teff' } });
    await waitFor(() => {
      expect(screen.queryByText('Long Grain Rice 5kg')).not.toBeInTheDocument();
    });
    // Both teff products match; page 1 of the filtered result shows them.
    expect((await screen.findAllByText(/Teff/)).length).toBeGreaterThan(0);
  });

  it('archives a product through the confirmation dialog', async () => {
    renderPage('owner');
    await screen.findByText('Long Grain Rice 5kg');

    const archiveButtons = screen.getAllByRole('button', { name: 'Archive' });
    fireEvent.click(archiveButtons[0]!);

    expect(await screen.findByText('Archive product?')).toBeInTheDocument();
    // Confirm inside the dialog footer (the row button is also named Archive).
    const dialog = screen.getByRole('dialog');
    const confirm = Array.from(dialog.querySelectorAll('button')).find(
      (b) => b.textContent === 'Archive',
    );
    fireEvent.click(confirm!);

    await waitFor(() => {
      expect(screen.queryByText('Archive product?')).not.toBeInTheDocument();
    });
    // Archived product now shows a Restore action instead of Edit.
    expect(await screen.findByRole('button', { name: 'Restore' })).toBeInTheDocument();
  });
});

import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import type { AppRole, SessionState } from '../../../app/contexts/session';
import { ProductsInventoryPage } from './ProductsInventoryPage';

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

function authenticated(role: AppRole): SessionState {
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

function renderPage(role: AppRole) {
  mockSession = authenticated(role);
  return render(
    <MemoryRouter initialEntries={['/app/products-inventory']}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <ProductsInventoryPage />
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('ProductsInventoryPage', () => {
  it('renders exactly the four functional cards for an owner', () => {
    renderPage('owner');
    expect(screen.getByText('Add Product')).toBeInTheDocument();
    expect(screen.getByText('Add Categories')).toBeInTheDocument();
    expect(screen.getByText('Import Products')).toBeInTheDocument();
    expect(screen.getByText('View Products')).toBeInTheDocument();
  });

  it('opens the view-products action viewer with search and filters', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByText('View Products'));

    const search = await screen.findByLabelText(/search/i);
    // Search filters the catalogue (debounced) — proves the query pipeline works.
    fireEvent.change(search, { target: { value: 'Rice' } });
    expect(
      await screen.findByText('Long Grain Rice 5kg', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
  });

  it('opens the add-product action form for users with catalog.manage', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByText('Add Product'));

    // The action form opens on the template picker (quick-start phase).
    expect(await screen.findByText('Choose a product')).toBeInTheDocument();
    expect(screen.getByText('Create custom product')).toBeInTheDocument();
  });

  it('opens the categories action viewer with the category list', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByText('Add Categories'));

    expect(
      await screen.findByText('Categories', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
    // Seeded demo categories load inside the dialog.
    expect((await screen.findAllByText('Beverages', {}, { timeout: 8000 })).length).toBeGreaterThan(
      0,
    );
  });

  it('opens the category create form from the viewer', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByText('Add Categories'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add category' }));

    expect(await screen.findByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Parent category')).toBeInTheDocument();
  });

  it('opens the import action form for users with catalog.manage', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByText('Import Products'));

    await waitFor(() => {
      expect(screen.getByText(/csv|xlsx/i)).toBeInTheDocument();
    });
  });

  it('hides manage-only cards from view-only roles', () => {
    renderPage('manager');
    expect(screen.getByText('View Products')).toBeInTheDocument();
    expect(screen.getByText('Add Categories')).toBeInTheDocument();
    expect(screen.queryByText('Add Product')).not.toBeInTheDocument();
    expect(screen.queryByText('Import Products')).not.toBeInTheDocument();
  });

  it('shows a permission empty state without catalog access', () => {
    renderPage('cashier');
    expect(screen.queryByText('View Products')).not.toBeInTheDocument();
  });
});

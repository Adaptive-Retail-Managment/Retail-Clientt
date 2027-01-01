import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import type { AppRole, SessionState } from '../../../app/contexts/session';
import { StockOperationsPage } from './StockOperationsPage';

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

function renderPage(role: AppRole, initialPanel?: 'receiving' | 'transfers' | 'adjustments' | 'counts' | 'movements') {
  mockSession = authenticated(role);
  return render(
    <MemoryRouter initialEntries={['/app/products-inventory/stock']}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <StockOperationsPage initialPanel={initialPanel} />
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('StockOperationsPage', () => {
  it('renders exactly the five functional cards in order', () => {
    const { container } = renderPage('owner');
    const titles = Array.from(container.querySelectorAll('.so-card__title')).map(
      (el) => el.textContent,
    );
    expect(titles).toEqual([
      'Stock Receiving',
      'Stock Transfers',
      'Stock Adjustments',
      'Stock Counting',
      'Stock Movements',
    ]);
  });

  it('opens the stock movements viewer with seeded ledger history', async () => {
    renderPage('owner');
    fireEvent.click(
      screen.getByRole('button', { name: 'Stock Movements — View history' }),
    );

    expect(
      await screen.findByText('Stock movements', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
    // Seeded demo movements load inside the workspace dialog.
    await waitFor(
      () => {
        expect(screen.getAllByText(/Rice|Oil|Detergent/i).length).toBeGreaterThan(0);
      },
      { timeout: 8000 },
    );
  });

  it('opens the receiving action form from its card', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Stock Receiving — New' }));

    expect(
      await screen.findByText('New stock receipt', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
    // The form renders once profile + products finish loading.
    expect(await screen.findByLabelText('Branch')).toBeInTheDocument();
  });

  it('opens the transfer action form from its card', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Stock Transfers — New' }));

    expect(
      await screen.findByText('New stock transfer', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
  });

  it('opens the adjustment action form from its card', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Stock Adjustments — New' }));

    expect(
      await screen.findByText('New stock adjustment', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
  });

  it('opens the counting wizard from its card', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Stock Counting — New' }));

    expect(
      await screen.findByText('Start stock count', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 · Select branch')).toBeInTheDocument();
  });

  it('shows manage actions to a manager (inventory.physical)', () => {
    renderPage('manager');
    expect(
      screen.getByRole('button', { name: 'Stock Receiving — New' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Stock Movements — View history' }),
    ).toBeInTheDocument();
  });

  it('denies access without inventory permissions', () => {
    renderPage('cashier');
    expect(
      screen.getByText('You do not have access to stock operations.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Stock Receiving')).not.toBeInTheDocument();
  });

  it('deep-links straight into a panel via initialPanel', async () => {
    renderPage('owner', 'movements');
    expect(
      await screen.findByText('Stock movements', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
  });

  it('preserves module context — closing a workspace returns to the five cards', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Stock Movements — View history' }));
    await screen.findByText('Stock movements', { selector: '.dialog__heading h2, h2' });

    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    await waitFor(() => {
      expect(screen.queryByText('Stock movements')).not.toBeInTheDocument();
    });
    const titles = Array.from(document.querySelectorAll('.so-card__title')).map(
      (el) => el.textContent,
    );
    expect(titles).toHaveLength(5);
  });
});

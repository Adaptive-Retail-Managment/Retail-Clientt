import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import type { AppRole, SessionState } from '../../../app/contexts/session';
import { MoneyManagementPage } from './MoneyManagementPage';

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
    <MemoryRouter initialEntries={['/app/expenses']}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <MoneyManagementPage />
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('MoneyManagementPage', () => {
  it('renders exactly the four functional cards in order', () => {
    const { container } = renderPage('owner');
    const titles = Array.from(container.querySelectorAll('.mm-card__title')).map(
      (el) => el.textContent,
    );
    expect(titles).toEqual([
      'Expenses',
      'Supplier Payments',
      'Cash Management',
      'Financial Records',
    ]);
  });

  it('opens the expenses history viewer from its card', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Expenses — View' }));
    expect(
      await screen.findByText('Expenses', { selector: '.dialog__heading h2, h2' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Recorded total')).toBeInTheDocument();
  });

  it('records an expense through the action form', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Expenses — New' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Title/), {
      target: { value: 'Shop rent' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), {
      target: { value: '5000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New expense' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Shop rent')).toBeInTheDocument();
  });

  it('records an expense with the OTHER payment method', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Expenses — New' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Title/), {
      target: { value: 'Misc supplies' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), {
      target: { value: '250' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Payment method/), {
      target: { value: 'OTHER' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New expense' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Misc supplies')).toBeInTheDocument();
    expect(screen.getAllByText('Other').length).toBeGreaterThan(0);
  });

  it('uploads and views an expense receipt file', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const createUrl = vi.fn(() => 'blob:mock');
    const revokeUrl = vi.fn();
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;

    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Expenses — New' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Title/), {
      target: { value: 'Fuel' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), {
      target: { value: '800' },
    });
    const fileInput = document.querySelector<HTMLInputElement>('#expense-receipt-file');
    expect(fileInput).not.toBeNull();
    const receipt = new File([new Uint8Array([137, 80, 78, 71])], 'receipt.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput!, { target: { files: [receipt] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New expense' })).not.toBeInTheDocument();
    });

    // Open the record detail and view the stored receipt.
    fireEvent.click(await screen.findByRole('button', { name: /Fuel/ }));
    const detail = await screen.findByRole('dialog', { name: 'Fuel' });
    fireEvent.click(
      await within(detail).findByRole('button', { name: /View receipt: receipt\.png/ }),
    );
    await waitFor(() => {
      expect(createUrl).toHaveBeenCalled();
      expect(openSpy).toHaveBeenCalledWith('blob:mock', '_blank', 'noopener');
    });
    openSpy.mockRestore();
  });

  it('rejects an invalid receipt file type before saving', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Expenses — New' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Title/), {
      target: { value: 'Bad receipt' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), {
      target: { value: '100' },
    });
    const doc = new File(['x'], 'notes.txt', { type: 'text/plain' });
    const input = document.querySelector<HTMLInputElement>('#expense-receipt-file');
    expect(input).not.toBeNull();
    fireEvent.change(input!, { target: { files: [doc] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(/JPEG, PNG, WebP or PDF/)).toBeInTheDocument();
    // Form stays open — nothing was recorded.
    expect(screen.getByRole('dialog', { name: 'New expense' })).toBeInTheDocument();
  });

  it('cash management shows in/out/net totals and records entries', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Cash Management — New' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Amount/), {
      target: { value: '1000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Record cash entry' }),
      ).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Net movement')).toBeInTheDocument();
    expect(screen.getAllByText('Cash in').length).toBeGreaterThan(0);
  });

  it('supplier payments records an owed amount and shows balances', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Supplier Payments — New' }));
    const dialog = await screen.findByRole('dialog');
    // Create a supplier via the nested dialog.
    fireEvent.click(within(dialog).getByRole('button', { name: 'New supplier' }));
    const supplierDialog = await screen.findByRole('dialog', { name: 'New supplier' });
    fireEvent.change(within(supplierDialog).getByLabelText(/Supplier name/), {
      target: { value: 'Addis Supplier' },
    });
    fireEvent.click(within(supplierDialog).getByLabelText(/Grocery/));
    fireEvent.click(within(supplierDialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New supplier' })).not.toBeInTheDocument();
    });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), {
      target: { value: '2000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Record supplier entry' }),
      ).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Total outstanding')).toBeInTheDocument();
    expect(await screen.findAllByText('Addis Supplier')).not.toHaveLength(0);
  });

  it('financial records viewer is read-only', async () => {
    renderPage('owner');
    fireEvent.click(screen.getByRole('button', { name: 'Financial Records — View' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New' })).not.toBeInTheDocument();
  });

  it('manager without expenses.manage sees permission state in expense panels', async () => {
    renderPage('manager');
    // Manager lacks expenses.manage → no New buttons on write cards.
    expect(screen.queryByRole('button', { name: 'Expenses — New' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cash Management — New' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expenses — View' }));
    expect(await screen.findByText('No access')).toBeInTheDocument();
  });

  it('cashier sees no access to the module', () => {
    renderPage('cashier');
    expect(screen.getByText('No access')).toBeInTheDocument();
    expect(screen.queryByText('Expenses')).not.toBeInTheDocument();
  });
});

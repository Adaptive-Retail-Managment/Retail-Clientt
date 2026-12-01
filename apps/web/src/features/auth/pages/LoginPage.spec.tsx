import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { LoginPage } from './LoginPage';
import type { AppRole } from '../../../app/contexts/session';

const signInDemo = vi.fn();

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: { status: 'unauthenticated', user: null, memberships: [] },
      refreshSession: async () => {},
      signOut: () => {},
      signInDemo,
    }),
  };
});

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <I18nProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app" element={<div>management workspace</div>} />
          <Route path="/pos" element={<div>pos workspace</div>} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  signInDemo.mockClear();
});

describe('LoginPage demo roles', () => {
  it.each([
    ['Owner', 'owner', 'management workspace'],
    ['Business Admin', 'business_admin', 'management workspace'],
    ['Manager', 'manager', 'management workspace'],
    ['Cashier', 'cashier', 'pos workspace'],
  ])('selecting %s calls signInDemo and navigates correctly', async (label, role, destination) => {
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: label }));

    expect(signInDemo).toHaveBeenCalledWith(role as AppRole);
    expect(await screen.findByText(destination)).toBeInTheDocument();
  });
});

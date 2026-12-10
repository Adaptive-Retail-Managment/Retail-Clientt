import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../lib/i18n/i18n';
import { SessionProvider } from '../../app/contexts/session';
import { DemoEntryPage } from './DemoEntryPage';
import type { AppRole } from '../../app/contexts/session';

const signInDemo = vi.fn();

vi.mock('../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/contexts/session')>();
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

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/demo']}>
      <I18nProvider>
        <SessionProvider>
          <Routes>
            <Route path="/demo" element={<DemoEntryPage />} />
            <Route path="/app" element={<div>management workspace</div>} />
            <Route path="/pos" element={<div>pos workspace</div>} />
          </Routes>
        </SessionProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function enterAs(roleLabel: string) {
  const heading = screen.getByRole('heading', { name: roleLabel });
  const card = heading.closest('.landing-card')!;
  fireEvent.click(within(card as HTMLElement).getByRole('button'));
}

afterEach(() => {
  cleanup();
  signInDemo.mockClear();
});

describe('DemoEntryPage', () => {
  it('explains the simulated environment honestly', () => {
    renderPage();
    expect(screen.getByText('Explore the demo')).toBeInTheDocument();
    expect(screen.getByText(/demo data is stored locally/i)).toBeInTheDocument();
    expect(screen.getByText(/no real payment/i)).toBeInTheDocument();
  });

  it('offers all four demo roles', () => {
    renderPage();
    for (const label of ['Owner', 'Business Admin', 'Manager', 'Cashier']) {
      expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    }
  });

  it.each([
    ['Owner', 'owner', 'management workspace'],
    ['Business Admin', 'business_admin', 'management workspace'],
    ['Manager', 'manager', 'management workspace'],
    ['Cashier', 'cashier', 'pos workspace'],
  ])('entering as %s signs in and navigates', async (label, role, destination) => {
    renderPage();
    enterAs(label);
    expect(signInDemo).toHaveBeenCalledWith(role as AppRole);
    expect(await screen.findByText(destination)).toBeInTheDocument();
  });

  it('links to onboarding and the sign-in page', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Create a new business' })).toHaveAttribute(
      'href',
      '/onboarding',
    );
    expect(screen.getAllByRole('link', { name: 'Sign in page' })[0]).toHaveAttribute(
      'href',
      '/login',
    );
  });
});

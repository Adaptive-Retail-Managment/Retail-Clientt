import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../lib/i18n/i18n';
import { SessionProvider } from '../../app/contexts/session';
import { DemoEntryPage } from './DemoEntryPage';
import type { AppRole } from '../../app/contexts/session';
import { resetServiceModeForTests, SERVICE_MODE_STORAGE_KEY } from '../../lib/service-mode';

const signInDemo = vi.fn();
const enterDemoModeMock = vi.hoisted(() => vi.fn());

vi.mock('../../lib/service-mode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/service-mode')>();
  return { ...actual, enterDemoMode: enterDemoModeMock };
});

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
            <Route path="/platform" element={<div>platform console</div>} />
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
  enterDemoModeMock.mockClear();
  window.localStorage.removeItem(SERVICE_MODE_STORAGE_KEY);
  resetServiceModeForTests();
  vi.unstubAllEnvs();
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
    for (const label of ['Owner (Business Owner)', 'Manager', 'Cashier', 'Platform Owner']) {
      expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    }
  });

  it.each([
    ['Owner (Business Owner)', 'owner', 'management workspace'],
    ['Manager', 'manager', 'management workspace'],
    ['Cashier', 'cashier', 'pos workspace'],
  ])('entering as %s signs in and navigates', async (label, role, destination) => {
    renderPage();
    enterAs(label);
    expect(signInDemo).toHaveBeenCalledWith(role as AppRole);
    expect(await screen.findByText(destination)).toBeInTheDocument();
  });

  it('platform owner signs in with the platform flag and lands on /platform', async () => {
    renderPage();
    enterAs('Platform Owner');
    expect(signInDemo).toHaveBeenCalledWith('owner', { platformOwner: true });
    expect(await screen.findByText('platform console')).toBeInTheDocument();
  });

  it('links to business registration and the sign-in page', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Create a new business' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getAllByRole('link', { name: 'Sign in page' })[0]).toHaveAttribute(
      'href',
      '/login',
    );
  });
});

describe('DemoEntryPage — Real Platform (api) mode', () => {
  function useApiMode() {
    resetServiceModeForTests();
    window.localStorage.setItem(SERVICE_MODE_STORAGE_KEY, 'api');
  }

  it('shows the Demo Mode invitation instead of the role picker', () => {
    useApiMode();
    renderPage();
    expect(screen.getByRole('heading', { name: 'Demo Mode' })).toBeInTheDocument();
    expect(screen.queryByText('Choose a demo role')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Owner (Business Owner)' }),
    ).not.toBeInTheDocument();
    expect(signInDemo).not.toHaveBeenCalled();
  });

  it('Try Demo Mode calls enterDemoMode and never signs in', () => {
    useApiMode();
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Try Demo Mode' }));
    expect(enterDemoModeMock).toHaveBeenCalledTimes(1);
    expect(signInDemo).not.toHaveBeenCalled();
  });

  it('pinned api mode explains the lock and offers no switch button', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    renderPage();
    expect(screen.getByText(/locked to the Real Platform by configuration/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try Demo Mode' })).not.toBeInTheDocument();
    expect(screen.queryByText('Choose a demo role')).not.toBeInTheDocument();
  });

  it('pinned demo mode keeps the role picker', () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    renderPage();
    expect(screen.getByText('Choose a demo role')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Owner (Business Owner)' })).toBeInTheDocument();
  });
});

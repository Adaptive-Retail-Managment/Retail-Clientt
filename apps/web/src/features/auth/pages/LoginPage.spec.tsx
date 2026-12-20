import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { LoginPage } from './LoginPage';
import { resetServiceModeForTests } from '../../../lib/service-mode';

const mocks = vi.hoisted(() => ({
  signInDemo: vi.fn(),
  signInApi: vi.fn(async () => {}),
  exitDemoMode: vi.fn(),
}));
const { signInDemo, signInApi, exitDemoMode } = mocks;

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: { status: 'unauthenticated', user: null, memberships: [] },
      refreshSession: async () => {},
      signOut: () => {},
      signInDemo: mocks.signInDemo,
      signInApi: mocks.signInApi,
    }),
  };
});

vi.mock('../../../lib/service-mode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/service-mode')>();
  return { ...actual, exitDemoMode: mocks.exitDemoMode };
});

function renderLogin(entry = '/login') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <I18nProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<div>register page</div>} />
          <Route path="/app" element={<div>management workspace</div>} />
          <Route path="/pos" element={<div>pos workspace</div>} />
          <Route path="/demo" element={<div>demo gateway</div>} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  // Unpinned: test env defaults to demo mode with switching allowed.
  resetServiceModeForTests();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetServiceModeForTests();
  signInDemo.mockClear();
  signInApi.mockClear();
  exitDemoMode.mockClear();
});

describe('LoginPage demo mode', () => {
  it('redirects to the demo gateway — demo roles live on /demo, not /login', async () => {
    renderLogin();

    expect(await screen.findByText('demo gateway')).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(signInDemo).not.toHaveBeenCalled();
    expect(signInApi).not.toHaveBeenCalled();
  });

  it('still redirects when demo mode is pinned by deployment config', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    renderLogin();

    expect(await screen.findByText('demo gateway')).toBeInTheDocument();
    expect(signInDemo).not.toHaveBeenCalled();
  });
});

describe('LoginPage api mode', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
  });

  it('renders the real sign-in form, register link, and no demo picker', () => {
    renderLogin();

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create your account/i })).toHaveAttribute(
      'href',
      '/register',
    );
    // No stale placeholder and no demo role buttons.
    expect(screen.queryByText(/not available yet/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Owner (Business Owner)' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /real platform/i })).not.toBeInTheDocument();
  });

  it('submits credentials through signInApi and navigates to the workspace', async () => {
    renderLogin();

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'o@x.example' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(signInApi).toHaveBeenCalledWith('o@x.example', 'secret');
    expect(await screen.findByText('management workspace')).toBeInTheDocument();
    expect(signInDemo).not.toHaveBeenCalled();
  });
});

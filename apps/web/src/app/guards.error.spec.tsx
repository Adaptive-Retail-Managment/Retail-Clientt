import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../lib/i18n/i18n';
import { RequireAuth } from './guards';

const refreshSession = vi.hoisted(() => vi.fn(async () => {}));
const sessionState = vi.hoisted(() => ({
  current: {
    status: 'error' as 'loading' | 'unauthenticated' | 'authenticated' | 'error',
    user: null,
    memberships: [],
    error: 'network' as const,
  },
}));

vi.mock('./contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: sessionState.current,
      refreshSession,
      signOut: () => {},
      signInDemo: () => {},
      signInApi: async () => {},
      adoptApiSession: async () => {},
      registerMembershipForNewBusiness: () => {},
    }),
  };
});

function renderGuard() {
  return render(
    <MemoryRouter initialEntries={['/app']}>
      <I18nProvider>
        <Routes>
          <Route
            path="/app"
            element={
              <RequireAuth>
                <div>protected-content</div>
              </RequireAuth>
            }
          />
          <Route path="/login" element={<div>login-page</div>} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  refreshSession.mockClear();
});

describe('RequireAuth — api restore error', () => {
  it('shows a retryable error instead of redirecting to login', async () => {
    sessionState.current = {
      status: 'error',
      user: null,
      memberships: [],
      error: 'network',
    };
    renderGuard();

    expect(await screen.findByText(/could not reach the server/i)).toBeInTheDocument();
    expect(screen.queryByText('login-page')).not.toBeInTheDocument();
    expect(screen.queryByText('protected-content')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });
});

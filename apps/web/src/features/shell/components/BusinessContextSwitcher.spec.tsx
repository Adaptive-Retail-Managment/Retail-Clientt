import 'fake-indexeddb/auto';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusinessContextSwitcher } from './BusinessContextSwitcher';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { resetServiceModeForTests } from '../../../lib/service-mode';

const memberships = vi.hoisted(() => ({
  current: [
    { businessId: 'biz-1', role: 'owner' as const, branchIds: ['br-1', 'br-2'] },
    { businessId: 'biz-2', role: 'manager' as const, branchIds: ['br-3'] },
  ],
}));

const workspace = vi.hoisted(() => ({
  current: { activeBusinessId: 'biz-1' as string | null, activeBranchId: 'br-1' as string | null },
}));

const setActiveBusiness = vi.hoisted(() => vi.fn());
const setActiveBranch = vi.hoisted(() => vi.fn());
const apiGetBusinessContext = vi.hoisted(() => vi.fn());

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: { status: 'authenticated', user: null, memberships: memberships.current },
      refreshSession: async () => {},
      signOut: () => {},
      signInDemo: () => {},
      signInApi: async () => {},
      adoptApiSession: async () => {},
      registerMembershipForNewBusiness: () => {},
    }),
  };
});

vi.mock('../../../app/contexts/workspace', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/workspace')>();
  return {
    ...actual,
    useWorkspace: () => ({
      workspace: workspace.current,
      setActiveBusiness,
      setActiveBranch,
    }),
  };
});

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiGetBusinessContext };
});

function apiContext(businessId: string) {
  const names: Record<string, string> = { 'biz-1': 'Real Biz One', 'biz-2': 'Real Biz Two' };
  const branches: Record<string, { id: string; name: string; isActive: boolean }[]> = {
    'biz-1': [
      { id: 'br-1', name: 'Main', isActive: true },
      { id: 'br-2', name: 'Second', isActive: true },
      { id: 'br-old', name: 'Closed', isActive: false },
    ],
    'biz-2': [{ id: 'br-3', name: 'Only', isActive: true }],
  };
  return {
    business: { id: businessId, name: names[businessId] ?? businessId },
    membership: { id: 'm', roleCode: 'OWNER', roleName: 'Owner', isOwner: true, status: 'ACTIVE' },
    branches: branches[businessId] ?? [],
    permissions: [],
  };
}

function renderSwitcher() {
  return render(
    <MemoryRouter>
      <I18nProvider>
        <BusinessContextSwitcher />
      </I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetServiceModeForTests();
  apiGetBusinessContext.mockReset();
  setActiveBusiness.mockClear();
  setActiveBranch.mockClear();
});

describe('BusinessContextSwitcher — api mode', () => {
  it('builds options from real memberships and business context', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    apiGetBusinessContext.mockImplementation(async (id: string) => apiContext(id));

    renderSwitcher();

    const select = (await screen.findByLabelText(/business/i)) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));
    expect([...select.options].map((o) => o.textContent)).toEqual(['Real Biz One', 'Real Biz Two']);
    // Inactive branches are filtered out of the branch selector.
    const branchSelect = screen.getByLabelText(/branch/i) as HTMLSelectElement;
    expect([...branchSelect.options].map((o) => o.textContent)).toEqual(['Main', 'Second']);
    expect(apiGetBusinessContext).toHaveBeenCalledWith('biz-1');
    expect(apiGetBusinessContext).toHaveBeenCalledWith('biz-2');
  });

  it('selecting a business updates the workspace with its first branch', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    apiGetBusinessContext.mockImplementation(async (id: string) => apiContext(id));

    renderSwitcher();
    const select = (await screen.findByLabelText(/business/i)) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));

    act(() => {
      select.value = 'biz-2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(setActiveBusiness).toHaveBeenCalledWith('biz-2');
    expect(setActiveBranch).toHaveBeenCalledWith('br-3');
  });

  it('skips memberships whose context fails to load', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
    resetServiceModeForTests();
    apiGetBusinessContext.mockImplementation(async (id: string) => {
      if (id === 'biz-2') throw new Error('forbidden');
      return apiContext(id);
    });

    renderSwitcher();

    const select = (await screen.findByLabelText(/business/i)) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(1));
    expect(select.options[0]?.textContent).toBe('Real Biz One');
  });
});

describe('BusinessContextSwitcher — demo mode regression', () => {
  it('still lists demo profiles filtered by memberships', async () => {
    memberships.current = [{ businessId: 'biz-demo-grocery', role: 'owner', branchIds: [] }];
    workspace.current = {
      activeBusinessId: 'biz-demo-grocery',
      activeBranchId: 'br-demo-grocery-main',
    };
    apiGetBusinessContext.mockReset();

    renderSwitcher();

    const select = (await screen.findByLabelText(/business/i)) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBeGreaterThan(0));
    expect([...select.options].map((o) => o.textContent)).toContain('Demo Grocery Store');
    // Demo mode must never call the real API.
    expect(apiGetBusinessContext).not.toHaveBeenCalled();
  });
});

import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { SessionProvider, type AppRole } from '../../../app/contexts/session';
import { WorkspaceProvider } from '../../../app/contexts/workspace';
import { Sidebar } from './Sidebar';

/**
 * Sidebar POS-visibility contract: the "Open POS" entry must mirror the
 * backend authorization model — owner, manager and cashier all hold
 * pos.access in the final role structure, so every demo role sees it.
 */

const DEMO_MEMBERSHIP = {
  businessId: 'biz-demo-grocery',
  branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
};

function seedSession(role: AppRole) {
  window.localStorage.setItem(
    'arp.demo.session.v1',
    JSON.stringify({
      user: { id: 'demo-user', displayName: 'Demo User', email: 'demo@x.example' },
      memberships: [{ ...DEMO_MEMBERSHIP, role }],
      signedInAt: new Date().toISOString(),
    }),
  );
}

function renderSidebar() {
  return render(
    <MemoryRouter initialEntries={['/app']}>
      <I18nProvider>
        <SessionProvider>
          <WorkspaceProvider>
            <Sidebar open={false} />
          </WorkspaceProvider>
        </SessionProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Sidebar POS visibility', () => {
  it.each(['owner', 'manager', 'cashier'] as const)('%s sees the Open POS entry', async (role) => {
    seedSession(role);
    renderSidebar();

    const posLink = await screen.findByRole('link', { name: /open pos/i });
    expect(posLink).toHaveAttribute('href', '/pos');
  });
});

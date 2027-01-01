import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { SessionProvider, type AppRole } from '../../../app/contexts/session';
import { WorkspaceProvider } from '../../../app/contexts/workspace';
import { Sidebar } from './Sidebar';

/**
 * Sidebar contract: exactly six management modules in a fixed order, POS &
 * Sales pinned at the bottom, collapsible icon rail with tooltips, and
 * role-filtered visibility mirroring ROLE_PERMISSIONS.
 */

const DEMO_MEMBERSHIP = {
  businessId: 'biz-demo-grocery',
  branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
};

const MODULE_LABELS = [
  'Overview',
  'Products & Inventory',
  'Stock Operations',
  'Money Management',
  'People & Branch Management',
  'Reports & Intelligence',
] as const;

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

describe('Sidebar module structure', () => {
  it('owner sees exactly six modules in order with POS & Sales pinned last', () => {
    seedSession('owner');
    const { container } = renderSidebar();

    const aside = container.querySelector('.app-sidebar') as HTMLElement;
    const links = within(aside).getAllByRole('link');
    const names = links.map((l) => l.textContent);

    expect(names).toEqual([...MODULE_LABELS, 'POS & Sales']);
    expect(links[links.length - 1]).toHaveAttribute('href', '/pos');
    expect(links[0]).toHaveAttribute('href', '/app');
    expect(links[1]).toHaveAttribute('href', '/app/products-inventory');
    expect(links[2]).toHaveAttribute('href', '/app/products-inventory/stock');
    expect(links[3]).toHaveAttribute('href', '/app/expenses');
    expect(links[4]).toHaveAttribute('href', '/app/branches');
    expect(links[5]).toHaveAttribute('href', '/app/reports');
  });

  it('manager sees authorized modules plus POS & Sales only', () => {
    seedSession('manager');
    renderSidebar();

    for (const name of [
      'Overview',
      'Products & Inventory',
      'Stock Operations',
      'Reports & Intelligence',
      'POS & Sales',
    ]) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('link', { name: 'Money Management' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'People & Branch Management' }),
    ).not.toBeInTheDocument();
  });

  it('cashier sees only the pinned POS & Sales entry', () => {
    seedSession('cashier');
    renderSidebar();

    expect(screen.getByRole('link', { name: 'POS & Sales' })).toHaveAttribute('href', '/pos');
    for (const name of ['Overview', ...MODULE_LABELS.slice(1)]) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });
});

describe('Sidebar collapse behavior', () => {
  it('collapses to an icon rail and expands again', () => {
    seedSession('owner');
    const { container } = renderSidebar();

    const aside = container.querySelector('.app-sidebar') as HTMLElement;
    expect(aside.className).not.toContain('app-sidebar--collapsed');

    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(aside.className).toContain('app-sidebar--collapsed');

    // Collapsed icons expose the full module name as a tooltip.
    const posLink = screen.getByRole('link', { name: 'POS & Sales' });
    expect(posLink).toHaveAttribute('title', 'POS & Sales');

    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(aside.className).not.toContain('app-sidebar--collapsed');
    expect(posLink).not.toHaveAttribute('title');
  });
});

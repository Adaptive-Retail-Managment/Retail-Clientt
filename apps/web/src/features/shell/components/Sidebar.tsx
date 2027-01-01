import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ArrowLeftRight,
  Wallet,
  Users,
  BarChart3,
  MonitorPlay,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { BrandMark } from '../../../components/BrandMark';
import { useTranslation } from '../../../lib/i18n/i18n';
import { ROLE_PERMISSIONS, useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { NAV_ITEMS, type NavItem } from '../nav';

const COLLAPSED_STORAGE_KEY = 'arp.sidebar.collapsed';

function canSee(item: NavItem, permissions: readonly string[]): boolean {
  if (item.anyOf) return item.anyOf.some((p) => permissions.includes(p));
  if (item.permission) return permissions.includes(item.permission);
  return true;
}

/**
 * Sidebar active-state matching: the module with the longest route prefix
 * wins, so /app/products-inventory/stock highlights Stock Operations while
 * /app/products-inventory/catalogue highlights Products & Inventory. The
 * dashboard (/app) only matches its exact path.
 */
function pathMatches(pathname: string, to: string): boolean {
  if (to === '/app') return pathname === '/app' || pathname === '/app/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

const ICON_PROPS = {
  width: 20,
  height: 20,
  strokeWidth: 1.5,
  'aria-hidden': true,
} as const;

/** Lucide icons for the six modules plus the pinned POS & Sales entry. */
const NAV_ICONS: Record<string, ReactNode> = {
  '/app': <LayoutDashboard {...ICON_PROPS} />,
  '/app/products-inventory': <Package {...ICON_PROPS} />,
  '/app/products-inventory/stock': <ArrowLeftRight {...ICON_PROPS} />,
  '/app/expenses': <Wallet {...ICON_PROPS} />,
  '/app/branches': <Users {...ICON_PROPS} />,
  '/app/reports': <BarChart3 {...ICON_PROPS} />,
  '/pos': <MonitorPlay {...ICON_PROPS} />,
};

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Modern Manage sidebar: six management modules, POS & Sales pinned at the
 * bottom, collapsible to an icon rail on desktop and a slide-out drawer on
 * mobile. Visibility is filtered by the active membership's role
 * permissions; server-side authorization remains authoritative.
 */
export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      const next = !v;
      try {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Storage unavailable — collapse still works for this session.
      }
      return next;
    });
  };

  // Resolve the caller's role for the active business
  const membership = workspace.activeBusinessId
    ? session.memberships.find((m) => m.businessId === workspace.activeBusinessId)
    : session.memberships[0];
  const permissions = membership ? getPermissions(membership.role) : [];
  const visibleItems = NAV_ITEMS.filter((item) => canSee(item, permissions));
  // Cashiers are till operators: they get the dedicated POS interface, so the
  // management shell shows no module navigation — only the pinned POS entry.
  const mainItems =
    membership?.role === 'cashier' ? [] : visibleItems.filter((item) => !item.pinnedBottom);
  const pinnedItems = visibleItems.filter((item) => item.pinnedBottom);

  // Single active module: longest matching route prefix among visible items.
  const activeTo = visibleItems
    .filter((item) => pathMatches(pathname, item.to))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;

  const renderItem = (item: NavItem) => {
    const label = t(item.labelKey);
    const active = item.to === activeTo;
    return (
      <li key={item.to}>
        <Link
          to={item.to}
          className={`app-sidebar__link${active ? ' app-sidebar__link--active' : ''}`}
          aria-current={active ? 'page' : undefined}
          onClick={onNavigate}
          title={collapsed ? label : undefined}
        >
          <span className="app-sidebar__icon">
            {NAV_ICONS[item.to] ?? <LayoutDashboard {...ICON_PROPS} />}
          </span>
          <span className="app-sidebar__label">{label}</span>
        </Link>
      </li>
    );
  };

  return (
    <aside
      className={`app-sidebar${open ? ' app-sidebar--open' : ''}${collapsed ? ' app-sidebar--collapsed' : ''}`}
      aria-label={t('shell.navLabel')}
      data-tour="sidebar-nav"
    >
      <div className="app-sidebar__brand">
        <span className="app-sidebar__logo" aria-hidden="true">
          <BrandMark />
        </span>
        <div className="app-sidebar__brand-text">
          <strong>{t('app.name')}</strong>
          <small>{t('app.tagline')}</small>
        </div>
        <button
          type="button"
          className="app-sidebar__collapse"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('shell.nav.expand') : t('shell.nav.collapse')}
          title={collapsed ? t('shell.nav.expand') : t('shell.nav.collapse')}
        >
          {collapsed ? <PanelLeftOpen {...ICON_PROPS} /> : <PanelLeftClose {...ICON_PROPS} />}
        </button>
      </div>

      <nav className="app-sidebar__nav">
        <ul>{mainItems.map(renderItem)}</ul>
      </nav>

      <div className="app-sidebar__footer">
        <ul>{pinnedItems.map(renderItem)}</ul>
      </div>
    </aside>
  );
}

function getPermissions(role: keyof typeof ROLE_PERMISSIONS): readonly string[] {
  return ROLE_PERMISSIONS[role];
}

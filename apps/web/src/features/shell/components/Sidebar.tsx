import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BrandMark } from '../../../components/BrandMark';
import { useTranslation } from '../../../lib/i18n/i18n';
import { ROLE_PERMISSIONS, useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { MODULE_NAV, NAV_ITEMS, moduleMatchesPath, POS_PERMISSION, POS_ROUTE } from '../nav';
import { useHelp } from '../../help/help-context';

function canSee(
  item: (typeof NAV_ITEMS)[number] | (typeof MODULE_NAV)[number],
  permissions: readonly string[],
): boolean {
  if (item.anyOf) return item.anyOf.some((p) => permissions.includes(p));
  if (item.permission) return permissions.includes(item.permission);
  return true;
}

const ICON_PROPS = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

/** Decorative line icons keyed by nav route — purely presentational. */
const NAV_ICONS: Record<string, ReactNode> = {
  '/app': (
    <svg {...ICON_PROPS}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  '/app/products': (
    <svg {...ICON_PROPS}>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
      <circle cx="7.5" cy="7.5" r="1.2" />
    </svg>
  ),
  '/app/inventory': (
    <svg {...ICON_PROPS}>
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
      <path d="M3 8l9 5 9-5" />
      <path d="M12 13v8" />
    </svg>
  ),
  '/app/sales': (
    <svg {...ICON_PROPS}>
      <path d="M3 3v18h18" />
      <path d="m7 14 4-4 3 3 5-6" />
    </svg>
  ),
  '/app/purchasing': (
    <svg {...ICON_PROPS}>
      <circle cx="9" cy="20" r="1.6" />
      <circle cx="18" cy="20" r="1.6" />
      <path d="M2 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 7H6" />
    </svg>
  ),
  '/app/people': (
    <svg {...ICON_PROPS}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.9" />
      <path d="M16 3.1a4 4 0 0 1 0 7.8" />
    </svg>
  ),
  '/app/employees': (
    <svg {...ICON_PROPS}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.9" />
      <path d="M16 3.1a4 4 0 0 1 0 7.8" />
    </svg>
  ),
  '/app/reports': (
    <svg {...ICON_PROPS}>
      <path d="M3 3v18h18" />
      <path d="M7 15v3M12 10v8M17 6v12" />
    </svg>
  ),
  '/app/ai-insights': (
    <svg {...ICON_PROPS}>
      <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3Z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
    </svg>
  ),
  '/app/settings': (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.93a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9c.26.6.85 1.03 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
    </svg>
  ),
  '/app/subscription': (
    <svg {...ICON_PROPS}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  ),
  '/app/notifications': (
    <svg {...ICON_PROPS}>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  ),
};

const POS_ICON = (
  <svg {...ICON_PROPS}>
    <rect x="3" y="4" width="18" height="14" rx="2" />
    <path d="M8 21h8M12 18v3" />
  </svg>
);

/** Dark evergreen sidebar with permission-filtered management navigation. */
export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { openHelpCenter } = useHelp();
  const { pathname } = useLocation();
  // Resolve the caller's role for the active business. Before a business is
  // selected (or while the context switcher loads), fall back to the first
  // membership so navigation isn't empty — real multi-business membership
  // resolution lands with the auth contract.
  const membership = workspace.activeBusinessId
    ? session.memberships.find((m) => m.businessId === workspace.activeBusinessId)
    : session.memberships[0];
  const permissions = membership ? getPermissions(membership.role) : [];
  const canPos = permissions.includes(POS_PERMISSION);
  const modules = MODULE_NAV.filter((item) => canSee(item, permissions));
  const visibleItems = NAV_ITEMS.filter((item) => canSee(item, permissions));
  // Routes absorbed into a module never appear as separate entries; what
  // remains (settings, subscription, notifications, businesses) stays
  // reachable under "More tools".
  const secondaryItems = visibleItems.filter(
    (item) =>
      item.to !== '/app' &&
      !modules.some(
        (m) => m.to === item.to || moduleMatchesPath(m, item.to),
      ),
  );

  return (
    <aside
      className={`app-sidebar${open ? ' app-sidebar--open' : ''}`}
      aria-label={t('shell.navLabel')}
      data-tour="sidebar-nav"
    >
      <div className="app-sidebar__brand">
        <span className="app-sidebar__logo" aria-hidden="true">
          <BrandMark />
        </span>
        <div>
          <strong>{t('app.name')}</strong>
          <small>{t('app.tagline')}</small>
        </div>
      </div>

      <nav className="app-sidebar__nav">
        <ul>
          {modules.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={`app-sidebar__link${
                  moduleMatchesPath(item, pathname) ? ' app-sidebar__link--active' : ''
                }`}
                onClick={onNavigate}
              >
                <span className="app-sidebar__icon">{NAV_ICONS[item.to]}</span>
                {t(item.labelKey)}
              </NavLink>
            </li>
          ))}
          {secondaryItems.length > 0 ? (
            <li>
              <details
                key={pathname}
                className="app-sidebar__more"
                open={secondaryItems.some(
                  (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
                )}
              >
                <summary>{t('nav.more')}</summary>
                <ul>
                  {secondaryItems.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        className={({ isActive }) =>
                          `app-sidebar__link${isActive ? ' app-sidebar__link--active' : ''}`
                        }
                        onClick={onNavigate}
                      >
                        <span className="app-sidebar__icon">{NAV_ICONS[item.to]}</span>
                        {t(item.labelKey)}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ) : null}
          <li>
            <button
              type="button"
              className="app-sidebar__link app-sidebar__link--help"
              onClick={() => {
                onNavigate?.();
                openHelpCenter();
              }}
            >
              <span className="app-sidebar__icon">
                <svg {...ICON_PROPS}>
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
                  <path d="M12 17h.01" />
                </svg>
              </span>
              {t('help.nav.helpCenter')}
            </button>
          </li>
        </ul>
      </nav>

      {canPos ? (
        <div className="app-sidebar__footer">
          <NavLink to={POS_ROUTE} className="app-sidebar__pos" onClick={onNavigate}>
            <span className="app-sidebar__icon">{POS_ICON}</span>
            {t('nav.pos')}
          </NavLink>
        </div>
      ) : null}
    </aside>
  );
}

function getPermissions(role: keyof typeof ROLE_PERMISSIONS): readonly string[] {
  return ROLE_PERMISSIONS[role];
}

import { NavLink } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { ROLE_PERMISSIONS, useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { NAV_ITEMS, POS_PERMISSION, POS_ROUTE } from '../nav';

function canSee(item: (typeof NAV_ITEMS)[number], permissions: readonly string[]): boolean {
  if (item.anyOf) return item.anyOf.some((p) => permissions.includes(p));
  if (item.permission) return permissions.includes(item.permission);
  return true;
}

/** Dark evergreen sidebar with permission-filtered management navigation. */
export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { session } = useSession();
  const { workspace } = useWorkspace();
  // Resolve the caller's role for the active business. Before a business is
  // selected (or while the context switcher loads), fall back to the first
  // membership so navigation isn't empty — real multi-business membership
  // resolution lands with the auth contract.
  const membership = workspace.activeBusinessId
    ? session.memberships.find((m) => m.businessId === workspace.activeBusinessId)
    : session.memberships[0];
  const permissions = membership ? getPermissions(membership.role) : [];
  const canPos = permissions.includes(POS_PERMISSION);

  return (
    <aside
      className={`app-sidebar${open ? ' app-sidebar--open' : ''}`}
      aria-label={t('shell.navLabel')}
    >
      <div className="app-sidebar__brand">
        <span className="app-sidebar__logo" aria-hidden="true">
          AR
        </span>
        <div>
          <strong>{t('app.name')}</strong>
          <small>{t('app.tagline')}</small>
        </div>
      </div>

      <nav className="app-sidebar__nav">
        <ul>
          {NAV_ITEMS.filter((item) => canSee(item, permissions)).map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/app'}
                className={({ isActive }) =>
                  `app-sidebar__link${isActive ? ' app-sidebar__link--active' : ''}`
                }
                onClick={onNavigate}
              >
                {t(item.labelKey)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {canPos ? (
        <div className="app-sidebar__footer">
          <NavLink to={POS_ROUTE} className="app-sidebar__pos" onClick={onNavigate}>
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

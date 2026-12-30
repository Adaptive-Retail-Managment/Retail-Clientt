import { Outlet, Link, useLocation } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession } from '../../../app/contexts/session';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import '../business-settings.css';
import '../settings-section.css';

interface SettingsSection {
  id: string;
  label: string;
  path: string;
  requiredPermission?: string;
  requiredRole?: 'owner' | 'manager' | 'cashier';
}

const SECTIONS: SettingsSection[] = [
  { id: 'profile', label: 'My Profile', path: 'profile' },
  { id: 'preferences', label: 'Preferences', path: 'preferences' },
  { id: 'security', label: 'Security', path: 'security' },
  { id: 'notifications', label: 'Notifications', path: 'notifications' },
  { id: 'business', label: 'Business Information', path: 'business', requiredRole: 'owner' },
  { id: 'branches', label: 'Branch Settings', path: 'branches' },
  { id: 'pos', label: 'POS Preferences', path: 'pos' },
  {
    id: 'subscription',
    label: 'Subscription & Billing',
    path: 'subscription',
    requiredRole: 'owner',
  },
];

export function BusinessSettingsLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  const { session } = useSession();
  const { can } = useActivePermissions();

  const currentPath = location.pathname.split('/').pop() || 'profile';
  const role = session.user?.platformRole === 'PLATFORM_OWNER' ? 'platform_owner' : null;

  // Filter sections based on role and permissions
  const visibleSections = SECTIONS.filter((section) => {
    // PLATFORM_OWNER should not see business settings
    if (role === 'platform_owner') return false;

    // Role-based filtering
    if (section.requiredRole && session.memberships.length > 0) {
      const membership = session.memberships[0];
      if (membership && section.requiredRole === 'owner' && membership.role !== 'owner')
        return false;
    }

    // Permission-based filtering
    if (section.requiredPermission && !can(section.requiredPermission)) return false;

    return true;
  });

  return (
    <div className="business-settings">
      <header className="page-header">
        <div>
          <h1>{t('settings.title')}</h1>
          <p className="page-header__sub">{t('settings.subtitle')}</p>
        </div>
      </header>

      <div className="business-settings__layout">
        <aside className="business-settings__sidebar">
          <nav className="business-settings__nav">
            {visibleSections.map((section) => (
              <Link
                key={section.id}
                to={section.path}
                className={`business-settings__nav-item${currentPath === section.path ? ' is-active' : ''}`}
              >
                {t(
                  `settings.nav.${section.id}` as
                    | 'settings.nav.profile'
                    | 'settings.nav.preferences'
                    | 'settings.nav.security'
                    | 'settings.nav.notifications'
                    | 'settings.nav.business'
                    | 'settings.nav.branches'
                    | 'settings.nav.pos'
                    | 'settings.nav.subscription',
                )}
              </Link>
            ))}
          </nav>
        </aside>

        <main className="business-settings__content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

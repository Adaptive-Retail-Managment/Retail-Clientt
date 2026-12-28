import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { BrandMark } from '../../../components/BrandMark';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useSession } from '../../../app/contexts/session';
import { HelpOverlays } from '../../help/components/HelpOverlays';
import { useHelp } from '../../help/help-context';
import '../../shell/shell.css';
import '../platform-admin.css';

interface PlatformNavItem {
  to: string;
  labelKey: TranslationKey;
  end?: boolean;
}

const PLATFORM_NAV: PlatformNavItem[] = [
  { to: '/platform', labelKey: 'platform.nav.overview', end: true },
  { to: '/platform/businesses', labelKey: 'platform.nav.businesses' },
  { to: '/platform/users', labelKey: 'platform.nav.users' },
  { to: '/platform/subscriptions', labelKey: 'platform.nav.subscriptions' },
  { to: '/platform/payments', labelKey: 'platform.nav.payments' },
  { to: '/platform/audit-logs', labelKey: 'platform.nav.audit' },
  { to: '/platform/settings', labelKey: 'platform.nav.settings' },
];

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

/** Decorative icons keyed by nav route — purely presentational. */
const NAV_ICONS: Record<string, React.ReactNode> = {
  '/platform': (
    <svg {...ICON_PROPS}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  '/platform/businesses': (
    <svg {...ICON_PROPS}>
      <path d="M3 21h18" />
      <path d="M5 21V7l7-4 7 4v14" />
      <path d="M9 21v-6h6v6" />
    </svg>
  ),
  '/platform/users': (
    <svg {...ICON_PROPS}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.9" />
      <path d="M16 3.1a4 4 0 0 1 0 7.8" />
    </svg>
  ),
  '/platform/subscriptions': (
    <svg {...ICON_PROPS}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  ),
  '/platform/payments': (
    <svg {...ICON_PROPS}>
      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  ),
  '/platform/audit-logs': (
    <svg {...ICON_PROPS}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M9 13h6M9 17h6" />
    </svg>
  ),
  '/platform/settings': (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
};

/**
 * Dedicated Platform Owner shell — separate navigation and chrome from the
 * business workspace (/app). Reached only via /platform/* routes guarded by
 * RequirePlatformOwner; every API call is still enforced server-side.
 */
export function PlatformLayout() {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const { openHelpCenter } = useHelp();
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="app-shell platform-shell">
      <aside
        className={`app-sidebar${navOpen ? ' app-sidebar--open' : ''}`}
        aria-label={t('platform.nav.label')}
      >
        <div className="app-sidebar__brand">
          <span className="app-sidebar__logo" aria-hidden="true">
            <BrandMark />
          </span>
          <div>
            <strong>{t('app.name')}</strong>
            <small>{t('platform.badge')}</small>
          </div>
        </div>
        <nav className="app-sidebar__nav">
          <ul>
            {PLATFORM_NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `app-sidebar__link${isActive ? ' app-sidebar__link--active' : ''}`
                  }
                  onClick={() => setNavOpen(false)}
                >
                  <span className="app-sidebar__icon">{NAV_ICONS[item.to]}</span>
                  {t(item.labelKey)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="app-sidebar__footer">
          {session.status === 'authenticated' && session.memberships.length > 0 ? (
            <Link to="/app" className="app-sidebar__pos" onClick={() => setNavOpen(false)}>
              <span className="app-sidebar__icon">
                <svg {...ICON_PROPS}>
                  <path d="M19 12H5M11 18l-6-6 6-6" />
                </svg>
              </span>
              {t('platform.backToApp')}
            </Link>
          ) : null}
        </div>
      </aside>
      {navOpen ? (
        <button
          type="button"
          className="app-shell__scrim"
          aria-label={t('shell.nav.close')}
          onClick={() => setNavOpen(false)}
        />
      ) : null}

      <div className="app-shell__main">
        <header className="app-topbar">
          <button
            type="button"
            className="app-topbar__menu"
            aria-expanded={navOpen}
            aria-label={t('shell.nav.toggle')}
            onClick={() => setNavOpen((v) => !v)}
          >
            <span aria-hidden="true">☰</span>
          </button>
          <span className="platform-topbar__tag">{t('platform.badge')}</span>
          <div className="app-topbar__tools">
            <button
              type="button"
              className="app-topbar__icon-btn help-trigger"
              aria-label={t('help.center.open')}
              title={t('help.center.open')}
              onClick={() => openHelpCenter()}
            >
              ?
            </button>
            <LanguageSwitcher />
            {session.status === 'authenticated' ? (
              <button type="button" className="app-topbar__user" onClick={signOut}>
                <span className="app-topbar__avatar" aria-hidden="true">
                  {(session.user?.displayName ?? '?').trim().charAt(0).toUpperCase()}
                </span>
                {session.user?.displayName ?? t('shell.user')}
              </button>
            ) : null}
          </div>
        </header>
        <main className="app-shell__content platform-content">
          <Outlet />
        </main>
      </div>
      <HelpOverlays />
    </div>
  );
}

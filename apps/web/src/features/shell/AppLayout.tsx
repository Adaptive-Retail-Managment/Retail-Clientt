import { useState } from 'react';
import { Link, Navigate, Outlet } from 'react-router-dom';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { ThemeToggle } from '../../components/ThemeToggle';
import { useTranslation } from '../../lib/i18n/i18n';
import { useSession } from '../../app/contexts/session';
import { getServiceMode } from '../../lib/service-mode';
import { Sidebar } from './components/Sidebar';
import { Breadcrumbs } from './components/Breadcrumbs';
import { BusinessContextSwitcher } from './components/BusinessContextSwitcher';
import { DemoExperienceSwitcher } from './components/DemoExperienceSwitcher';
import { PlanIndicator } from './components/PlanIndicator';
import { HelpOverlays } from '../help/components/HelpOverlays';
import { useHelp } from '../help/help-context';
import './shell.css';

/**
 * Management application shell: dark evergreen sidebar + light workspace
 * topbar + routed content. Used by all management-area routes (/app/*).
 * The POS workspace uses its own chrome (features/pos).
 */
export function AppLayout() {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const { openHelpCenter } = useHelp();
  const [navOpen, setNavOpen] = useState(false);

  // A PLATFORM_OWNER with no business memberships has no workspace context —
  // send them to the platform console instead of an empty business shell.
  // Owners who also hold memberships may still use /app deliberately.
  const platformOnly =
    getServiceMode() === 'api' &&
    session.status === 'authenticated' &&
    session.user?.platformRole === 'PLATFORM_OWNER' &&
    session.memberships.length === 0;
  if (platformOnly) return <Navigate to="/platform" replace />;

  return (
    <div className="app-shell">
      <Sidebar open={navOpen} onNavigate={() => setNavOpen(false)} />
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
          <Breadcrumbs />
          <div className="app-topbar__tools">
            {getServiceMode() === 'demo' ? (
              <>
                <span className="app-topbar__demo" title={t('shell.demo.title')}>
                  {t('shell.demo.badge')}
                </span>
                <DemoExperienceSwitcher />
              </>
            ) : null}
            <PlanIndicator />
            <BusinessContextSwitcher />
            <button
              type="button"
              className="app-topbar__icon-btn help-trigger"
              data-tour="topbar-help"
              aria-label={t('help.center.open')}
              title={t('help.center.open')}
              onClick={() => openHelpCenter()}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
                <path d="M12 17h.01" />
              </svg>
            </button>
            <Link
              to="/app/notifications"
              className="app-topbar__icon-btn"
              aria-label={t('nav.notifications')}
              title={t('nav.notifications')}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
            </Link>
            <ThemeToggle />
            <LanguageSwitcher />
            {session.status === 'authenticated' ? (
              <button type="button" className="app-topbar__user" onClick={signOut}>
                <span className="app-topbar__avatar" aria-hidden="true">
                  {(session.user?.displayName ?? '?').trim().charAt(0).toUpperCase()}
                </span>
                {session.user?.displayName ?? t('shell.user')}
              </button>
            ) : (
              <Link to="/login" className="app-topbar__user">
                {t('auth.signIn')}
              </Link>
            )}
          </div>
        </header>
        <main className="app-shell__content">
          <Outlet />
        </main>
      </div>
      <HelpOverlays />
    </div>
  );
}

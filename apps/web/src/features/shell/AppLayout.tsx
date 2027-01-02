import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { DemoEnvironmentBanner } from '../../components/DemoEnvironmentBanner';
import { useTranslation } from '../../lib/i18n/i18n';
import { useSession } from '../../app/contexts/session';
import { getServiceMode } from '../../lib/service-mode';
import { Sidebar } from './components/Sidebar';
import { BusinessContextSwitcher } from './components/BusinessContextSwitcher';
import { DemoModeDropdown } from './components/DemoModeDropdown';
import { PlanIndicator } from './components/PlanIndicator';
import { TopbarToolsDropdown } from './components/TopbarToolsDropdown';
import { HelpOverlays } from '../help/components/HelpOverlays';
import { useNotifications } from '../notifications/hooks/use-notifications';
import './shell.css';

/**
 * Management application shell: minimal sidebar + clean topbar + routed content.
 * Used by all management-area routes (/app/*). The POS workspace uses its own chrome.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const [navOpen, setNavOpen] = useState(false);
  const { unreadCount } = useNotifications();

  return (
    <div className="app-shell">
      <DemoEnvironmentBanner />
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
            <Menu width={20} height={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <div className="app-topbar__tools">
            {getServiceMode() === 'demo' ? <DemoModeDropdown /> : null}
            {getServiceMode() === 'demo-api' ? (
              <span
                className="app-topbar__demo app-topbar__demo--api"
                title={t('shell.demo.apiTitle')}
              >
                {t('shell.demo.apiBadge')}
              </span>
            ) : null}
            <PlanIndicator />
            <BusinessContextSwitcher />
            <Link
              to="/app/notifications"
              className="app-topbar__icon-btn"
              aria-label={
                unreadCount > 0
                  ? `${t('nav.notifications')} (${unreadCount} unread)`
                  : t('nav.notifications')
              }
              style={{ position: 'relative' }}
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
              {unreadCount > 0 ? (
                <span className="app-topbar__notif-badge" aria-hidden="true">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </Link>
            <TopbarToolsDropdown />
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

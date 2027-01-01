import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Bell, Menu } from 'lucide-react';
import { DemoEnvironmentBanner } from '../../components/DemoEnvironmentBanner';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { ThemeToggle } from '../../components/ThemeToggle';
import { useTranslation } from '../../lib/i18n/i18n';
import { getServiceMode } from '../../lib/service-mode';
import { Sidebar } from './components/Sidebar';
import { BusinessContextSwitcher } from './components/BusinessContextSwitcher';
import { DemoModeDropdown } from './components/DemoModeDropdown';
import { PlanIndicator } from './components/PlanIndicator';
import { UserAvatarMenu } from './components/UserAvatarMenu';
import { HelpOverlays } from '../help/components/HelpOverlays';
import './shell.css';

/**
 * Management application shell: minimal sidebar + clean topbar + routed content.
 * Used by all management-area routes (/app/*). The POS workspace uses its own chrome.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const [navOpen, setNavOpen] = useState(false);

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
              aria-label={t('nav.notifications')}
              title={t('nav.notifications')}
            >
              <Bell width={18} height={18} strokeWidth={1.75} aria-hidden="true" />
            </Link>
            <ThemeToggle />
            <LanguageSwitcher />
            <UserAvatarMenu />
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

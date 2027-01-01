import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  Building2,
  ChevronDown,
  CreditCard,
  LayoutGrid,
  Settings2,
  Users,
} from 'lucide-react';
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

interface PlatformNavModule {
  id: string;
  labelKey: TranslationKey;
  icon: typeof Activity;
  items: PlatformNavItem[];
}

/**
 * Exactly seven collapsible sidebar modules. Platform administration only —
 * no business-level modules (POS, Products, Inventory, Money Management).
 */
const PLATFORM_MODULES: PlatformNavModule[] = [
  {
    id: 'overview',
    labelKey: 'platform.nav.overview',
    icon: LayoutGrid,
    items: [{ to: '/platform', labelKey: 'platform.nav.overviewDash', end: true }],
  },
  {
    id: 'businesses',
    labelKey: 'platform.nav.businesses',
    icon: Building2,
    items: [{ to: '/platform/businesses', labelKey: 'platform.nav.businesses' }],
  },
  {
    id: 'users',
    labelKey: 'platform.nav.users',
    icon: Users,
    items: [{ to: '/platform/users', labelKey: 'platform.nav.users' }],
  },
  {
    id: 'subscriptions',
    labelKey: 'platform.nav.subscriptions',
    icon: CreditCard,
    items: [{ to: '/platform/subscriptions', labelKey: 'platform.nav.subscriptions' }],
  },
  {
    id: 'payments',
    labelKey: 'platform.nav.payments',
    icon: CreditCard,
    items: [{ to: '/platform/payments', labelKey: 'platform.nav.payments' }],
  },
  {
    id: 'activity',
    labelKey: 'platform.nav.activity',
    icon: Activity,
    items: [{ to: '/platform/activity', labelKey: 'platform.nav.activity' }],
  },
  {
    id: 'settings',
    labelKey: 'platform.nav.settings',
    icon: Settings2,
    items: [{ to: '/platform/settings', labelKey: 'platform.nav.settings' }],
  },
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

/**
 * Dedicated Platform Owner shell — seven collapsible modules and separate
 * chrome from the business workspace (/app). Reached only via /platform/*
 * routes guarded by RequirePlatformOwner; every API call is still enforced
 * server-side.
 */
export function PlatformLayout() {
  const { t } = useTranslation();
  const { session, signOut } = useSession();
  const { openHelpCenter } = useHelp();
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleModule = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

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
            {PLATFORM_MODULES.map((mod) => {
              const Icon = mod.icon;
              const isCollapsed = !!collapsed[mod.id];
              const moduleActive = mod.items.some((item) =>
                item.end ? item.to === '/platform' : false,
              );
              return (
                <li key={mod.id} className="pa-nav-module">
                  <button
                    type="button"
                    className={`app-sidebar__link pa-nav-module__toggle${moduleActive ? ' app-sidebar__link--active' : ''}`}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleModule(mod.id)}
                  >
                    <span className="app-sidebar__icon">
                      <Icon {...ICON_PROPS} />
                    </span>
                    <span className="pa-nav-module__label">{t(mod.labelKey)}</span>
                    <ChevronDown
                      size={16}
                      className={`pa-nav-module__chevron${isCollapsed ? ' pa-nav-module__chevron--collapsed' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {!isCollapsed ? (
                    <ul className="pa-nav-module__items">
                      {mod.items.map((item) => (
                        <li key={item.to}>
                          <NavLink
                            to={item.to}
                            end={item.end}
                            className={({ isActive }) =>
                              `app-sidebar__link pa-nav-module__link${isActive ? ' app-sidebar__link--active' : ''}`
                            }
                            onClick={() => setNavOpen(false)}
                          >
                            {t(item.labelKey)}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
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

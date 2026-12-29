import { useState, useRef, useEffect } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { ThemeToggle } from '../../../components/ThemeToggle';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import { useHelp } from '../../help/help-context';

/**
 * Compact dropdown for theme, language, and help settings.
 * Reduces topbar clutter by grouping these tools into a single button.
 */
export function TopbarToolsDropdown() {
  const { t } = useTranslation();
  const { openHelpCenter } = useHelp();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="topbar-tools-dropdown" ref={containerRef}>
      <button
        type="button"
        className="app-topbar__icon-btn"
        aria-label={t('shell.tools.settings')}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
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
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      {isOpen ? (
        <div className="topbar-tools-dropdown__menu">
          <div className="topbar-tools-dropdown__item">
            <ThemeToggle />
          </div>
          <div className="topbar-tools-dropdown__item">
            <LanguageSwitcher useFixedMenu />
          </div>
          <button
            type="button"
            className="topbar-tools-dropdown__item topbar-tools-dropdown__button"
            onClick={() => {
              openHelpCenter();
              setIsOpen(false);
            }}
          >
            {t('help.center.open')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

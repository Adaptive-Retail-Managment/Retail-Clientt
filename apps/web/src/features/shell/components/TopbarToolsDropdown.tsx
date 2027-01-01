import { useState, useRef, useEffect } from 'react';
import { HelpCircle, Settings } from 'lucide-react';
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

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="topbar-tools-dropdown" ref={containerRef}>
      <button
        type="button"
        className="app-topbar__icon-btn"
        aria-label={t('shell.tools.settings')}
        title={t('shell.tools.settings')}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
      >
        <Settings width={18} height={18} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {isOpen ? (
        <div className="topbar-tools-dropdown__menu">
          <div className="topbar-tools-dropdown__row">
            <span className="topbar-tools-dropdown__label">Theme</span>
            <ThemeToggle />
          </div>
          <div className="topbar-tools-dropdown__row">
            <span className="topbar-tools-dropdown__label">{t('language.label')}</span>
            <LanguageSwitcher useFixedMenu />
          </div>
          <div className="topbar-tools-dropdown__divider" />
          <button
            type="button"
            className="topbar-tools-dropdown__item topbar-tools-dropdown__button"
            onClick={() => {
              openHelpCenter();
              setIsOpen(false);
            }}
          >
            <HelpCircle width={16} height={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{t('help.center.open')}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

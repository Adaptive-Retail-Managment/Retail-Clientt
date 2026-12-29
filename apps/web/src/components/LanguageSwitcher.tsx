import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../lib/i18n/i18n';
import { LOCALES, LOCALE_META, type Locale } from '../lib/i18n/locales';

interface LanguageSwitcherProps {
  /** Use on dark headers/surfaces (e.g. landing navbar, demo navbar, auth promo). */
  onDark?: boolean;
  /** Use fixed positioning for menu (needed when nested in another dropdown). */
  useFixedMenu?: boolean;
}

/**
 * Compact language picker for nav bars. Shows a globe icon that opens a menu
 * with all six supported languages. Native names come from LOCALE_META so they
 * are never themselves translated.
 */
export function LanguageSwitcher({ onDark = false, useFixedMenu = false }: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Calculate menu position for fixed positioning
  useEffect(() => {
    if (!open || !useFixedMenu || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setMenuPosition({
      top: rect.bottom + 4,
      right: window.innerWidth - rect.right,
    });
  }, [open, useFixedMenu]);

  return (
    <div className="language-switcher language-switcher--menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`language-switcher__trigger${onDark ? ' language-switcher__trigger--on-dark' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('language.label')}
        title={t('language.label')}
        onClick={() => setOpen((o) => !o)}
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
          <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
      </button>
      {open ? (
        <ul
          className="language-switcher__menu"
          role="listbox"
          aria-label={t('language.label')}
          style={
            useFixedMenu && menuPosition
              ? {
                  position: 'fixed',
                  top: `${menuPosition.top}px`,
                  right: `${menuPosition.right}px`,
                }
              : undefined
          }
        >
          {LOCALES.map((code: Locale) => {
            const meta = LOCALE_META[code];
            const selected = code === locale;
            return (
              <li key={code} role="option" aria-selected={selected}>
                <button
                  type="button"
                  className={`language-switcher__item${selected ? ' is-active' : ''}`}
                  lang={meta.code}
                  onClick={() => {
                    setLocale(code);
                    setOpen(false);
                  }}
                >
                  <span className="language-switcher__native">{meta.nativeName}</span>
                  {meta.name !== meta.nativeName ? (
                    <span className="language-switcher__english">{meta.name}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

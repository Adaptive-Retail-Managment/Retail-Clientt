import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../lib/i18n/i18n';
import { LOCALES, LOCALE_META, type Locale } from '../lib/i18n/locales';

/**
 * Compact language picker for nav bars. Shows the active locale's native
 * name; opens a menu with all six supported languages. Native names come
 * from LOCALE_META so they are never themselves translated.
 */
export function LanguageSwitcher() {
  const { locale, setLocale, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = LOCALE_META[locale];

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

  return (
    <div className="language-switcher language-switcher--menu" ref={rootRef}>
      <button
        type="button"
        className="language-switcher__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('language.label')}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="language-switcher__current" lang={active.code}>
          {active.nativeName}
        </span>
        <span className="language-switcher__caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <ul className="language-switcher__menu" role="listbox" aria-label={t('language.label')}>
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

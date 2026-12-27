import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, onLocaleChange, useTranslation } from './i18n';
import { LOCALES, LOCALE_META, isLocale, localeFromTag } from './locales';
import { en } from './en';
import { am } from './am';
import type { TranslationKey } from './en';

const DICTS: Record<(typeof LOCALES)[number], Partial<Record<TranslationKey, string>>> = {
  en,
  am,
};

function Probe() {
  const { locale, setLocale, t, tp, applyUserLocale } = useTranslation();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="label">{t('app.name')}</span>
      <span data-testid="interp">{t('catalog.count', { shown: 3, total: 10 })}</span>
      <span data-testid="plural">{tp('catalog.count', 1, { shown: 1, total: 5 })}</span>
      <button type="button" onClick={() => setLocale('am')}>
        switch-am
      </button>
      <button type="button" onClick={() => applyUserLocale('user-1', 'am')}>
        apply-am
      </button>
      <button type="button" onClick={() => applyUserLocale(null)}>
        clear-user
      </button>
    </div>
  );
}

describe('I18nProvider', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('renders English by default and sets document language', () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId('locale').textContent).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('switches to Amharic and updates document lang/dir', () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByText('switch-am'));
    expect(screen.getByTestId('locale').textContent).toBe('am');
    expect(document.documentElement.lang).toBe('am');
    expect(document.documentElement.dir).toBe('ltr'); // Amharic is LTR
    expect(window.localStorage.getItem('arp.locale')).toBe('am');
  });

  it('registers exactly the shipped locales', () => {
    expect(LOCALES).toEqual(['en', 'am']);
    for (const l of LOCALES) {
      expect(LOCALE_META[l].nativeName.length).toBeGreaterThan(0);
      expect(isLocale(l)).toBe(true);
    }
    // Planned locales must NOT resolve until professionally translated.
    expect(isLocale('om')).toBe(false);
    expect(isLocale('so')).toBe(false);
    expect(isLocale('ti')).toBe(false);
    expect(isLocale('aa')).toBe(false);
    expect(isLocale('fr')).toBe(false);
  });

  it('maps browser language tags to supported locales', () => {
    expect(localeFromTag('en-US')).toBe('en');
    expect(localeFromTag('am_ET')).toBe('am');
    expect(localeFromTag('om-ET')).toBeNull(); // unsupported → English fallback
    expect(localeFromTag('fr-FR')).toBeNull();
    expect(localeFromTag(null)).toBeNull();
  });

  it('interpolates variables', () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId('interp').textContent).toContain('3');
    expect(screen.getByTestId('interp').textContent).toContain('10');
    expect(screen.getByTestId('plural').textContent.length).toBeGreaterThan(0);
  });

  it('applies a server-side user preference and persists per-user', () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByText('apply-am'));
    expect(screen.getByTestId('locale').textContent).toBe('am');
    expect(window.localStorage.getItem('arp.locale.user.user-1')).toBe('am');
    // Clearing the user keeps the device-level preference.
    fireEvent.click(screen.getByText('clear-user'));
    expect(screen.getByTestId('locale').textContent).toBe('am');
  });

  it('notifies onLocaleChange listeners only on explicit setLocale', () => {
    const listener = vi.fn();
    const off = onLocaleChange(listener);
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByText('switch-am'));
    expect(listener).toHaveBeenCalledWith('am');
    // Restoration path must not re-notify.
    listener.mockClear();
    fireEvent.click(screen.getByText('apply-am'));
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe('dictionary completeness', () => {
  const enKeys = Object.keys(en) as TranslationKey[];
  it.each(LOCALES.filter((l) => l !== 'en'))('%s covers every English key', (locale) => {
    const dict = DICTS[locale];
    const missing = enKeys.filter((k) => !(k in dict));
    expect(missing, `${locale} missing: ${missing.slice(0, 5).join(', ')}`).toEqual([]);
  });
});

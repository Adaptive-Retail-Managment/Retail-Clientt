import { useTranslation } from '../../../lib/i18n/i18n';
import { LOCALES, LOCALE_META } from '../../../lib/i18n/locales';

/**
 * Preferences step — only settings the demo actually supports. Today that is
 * the interface language (persisted by the i18n provider); anything more
 * would require backend settings that don't exist yet.
 */
export function PreferencesStep() {
  const { t, locale, setLocale } = useTranslation();

  return (
    <div className="onboarding-form">
      <h2>{t('onboarding.preferences.title')}</h2>
      <p className="lede">{t('onboarding.preferences.lede')}</p>

      <fieldset className="onboarding-language">
        <legend>{t('onboarding.preferences.language')}</legend>
        <p className="onboarding-language__hint">{t('onboarding.preferences.languageDesc')}</p>
        <div className="onboarding-language__options" role="radiogroup">
          {LOCALES.map((l) => (
            <label key={l} className="onboarding-language__option">
              <input
                type="radio"
                name="pref-language"
                value={l}
                checked={locale === l}
                onChange={() => setLocale(l)}
              />
              <span>{LOCALE_META[l].nativeName}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

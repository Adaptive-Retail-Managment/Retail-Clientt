import { useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Card, SelectField, useToast } from '../../../components/ui';
import { apiRequestOrThrow } from '../../../lib/api-client';
import { LOCALES, LOCALE_META } from '../../../lib/i18n/locales';
import { useTheme } from '../../../lib/theme/theme';
import '../settings-section.css';

export function PreferencesSettings() {
  const { t, locale, setLocale } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { push } = useToast();
  const [saving, setSaving] = useState(false);

  const handleLocaleChange = async (newLocale: 'en' | 'am') => {
    setSaving(true);
    try {
      await apiRequestOrThrow('/v1/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ locale: newLocale }),
      });
      setLocale(newLocale);
      push(t('settings.preferences.localeSaved'), 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('settings.preferences.saveError');
      push(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleThemeChange = (newTheme: 'light' | 'dark') => {
    setTheme(newTheme);
  };

  return (
    <div className="settings-section">
      <h2>{t('settings.preferences.title')}</h2>
      <p className="settings-section__sub">{t('settings.preferences.sub')}</p>

      <Card>
        <div className="settings-pref-group">
          <h3>{t('settings.language.title')}</h3>
          <p className="settings-pref-group__sub">{t('settings.language.sub')}</p>
          <div className="settings-langs" role="group" aria-label={t('language.label')}>
            {LOCALES.map((l) => (
              <button
                key={l}
                type="button"
                className={`settings-langs__option${locale === l ? ' is-active' : ''}`}
                aria-pressed={locale === l}
                onClick={() => void handleLocaleChange(l)}
                disabled={saving}
              >
                <span lang={l}>{LOCALE_META[l].nativeName}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="settings-pref-group" style={{ marginTop: '32px' }}>
          <h3>{t('settings.appearance.title')}</h3>
          <p className="settings-pref-group__sub">{t('settings.appearance.sub')}</p>
          <div className="settings-langs" role="group" aria-label={t('settings.appearance.theme')}>
            {(['light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`settings-langs__option${theme === mode ? ' is-active' : ''}`}
                aria-pressed={theme === mode}
                onClick={() => handleThemeChange(mode)}
              >
                {mode === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-pref-group" style={{ marginTop: '32px' }}>
          <h3>{t('settings.preferences.dateFormat')}</h3>
          <p className="settings-pref-group__sub">{t('settings.preferences.dateFormatSub')}</p>
          <SelectField
            label={t('settings.preferences.dateFormat')}
            value="YYYY-MM-DD"
            onChange={() => {}}
            disabled
            options={[
              { value: 'YYYY-MM-DD', label: '2025-01-15' },
              { value: 'DD/MM/YYYY', label: '15/01/2025' },
              { value: 'MM/DD/YYYY', label: '01/15/2025' },
            ]}
          />
          <p className="settings-note">{t('settings.preferences.dateFormatNote')}</p>
        </div>

        <div className="settings-pref-group" style={{ marginTop: '32px' }}>
          <h3>{t('settings.preferences.timeFormat')}</h3>
          <p className="settings-pref-group__sub">{t('settings.preferences.timeFormatSub')}</p>
          <SelectField
            label={t('settings.preferences.timeFormat')}
            value="12h"
            onChange={() => {}}
            disabled
            options={[
              { value: '12h', label: '12-hour (AM/PM)' },
              { value: '24h', label: '24-hour' },
            ]}
          />
          <p className="settings-note">{t('settings.preferences.timeFormatNote')}</p>
        </div>
      </Card>
    </div>
  );
}

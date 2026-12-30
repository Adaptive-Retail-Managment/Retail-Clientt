import { Card } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';

export function POSSettings() {
  const { t } = useTranslation();

  return (
    <div className="settings-section">
      <Card className="settings-section__card">
        <div className="settings-section__header">
          <h2>{t('settings.nav.pos')}</h2>
          <p className="settings-section__description">{t('settings.pos.description')}</p>
        </div>
        <div className="settings-section__empty">
          <p>{t('settings.pos.comingSoon')}</p>
        </div>
      </Card>
    </div>
  );
}

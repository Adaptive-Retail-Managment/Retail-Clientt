import { Card } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';

export function BranchSettings() {
  const { t } = useTranslation();

  return (
    <div className="settings-section">
      <Card className="settings-section__card">
        <div className="settings-section__header">
          <h2>{t('settings.nav.branches')}</h2>
          <p className="settings-section__description">{t('settings.branches.description')}</p>
        </div>
        <div className="settings-section__empty">
          <p>{t('settings.branches.comingSoon')}</p>
        </div>
      </Card>
    </div>
  );
}

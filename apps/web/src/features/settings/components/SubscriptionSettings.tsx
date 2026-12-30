import { Link } from 'react-router-dom';
import { Card, Button } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';

export function SubscriptionSettings() {
  const { t } = useTranslation();

  return (
    <div className="settings-section">
      <Card className="settings-section__card">
        <div className="settings-section__header">
          <h2>{t('settings.nav.subscription')}</h2>
          <p className="settings-section__description">{t('settings.subscription.description')}</p>
        </div>
        <div className="settings-section__body">
          <p className="settings-section__empty">{t('settings.subscription.note')}</p>
          <div className="settings-section__actions">
            <Link to="/app/subscription">
              <Button>{t('settings.subscription.managePlan')}</Button>
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}

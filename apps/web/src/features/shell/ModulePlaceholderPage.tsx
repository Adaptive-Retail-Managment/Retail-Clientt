
import { Link } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';
import type { TranslationKey } from '../../lib/i18n/en';
import { Badge, EmptyState } from '../../components/ui';

/**
 * Honest placeholder for management modules that don't have real pages yet.
 * Rendered inside the app shell so navigation never hits a dead route —
 * each module explains what is planned and links back to the overview.
 */
export function ModulePlaceholderPage({
  titleKey,
  descKey,
}: {
  titleKey: TranslationKey;
  descKey: TranslationKey;
}) {
  const { t } = useTranslation();

  return (
    <div className="module-placeholder">
      <div className="ui-card">
        <div className="module-placeholder__head">
          <EmptyState title={t(titleKey)} description={t(descKey)} />
          <Badge tone="warning">{t('placeholder.plannedBadge')}</Badge>
        </div>
        <p>
          <Link to="/app" className="btn btn--secondary">
            {t('placeholder.back')}
          </Link>
        </p>
      </div>
    </div>
  );
}

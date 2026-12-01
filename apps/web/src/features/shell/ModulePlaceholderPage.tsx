import { useTranslation } from '../../lib/i18n/i18n';
import type { TranslationKey } from '../../lib/i18n/en';
import { EmptyState } from '../../components/ui';

/**
 * Honest placeholder for management modules that don't have real pages yet.
 * Rendered inside the app shell so navigation never hits a dead route.
 */
export function ModulePlaceholderPage({ titleKey }: { titleKey: TranslationKey }) {
  const { t } = useTranslation();
  return (
    <div className="module-placeholder">
      <div className="ui-card">
        <EmptyState title={t(titleKey)} description={t('shell.modulePlanned')} />
      </div>
    </div>
  );
}

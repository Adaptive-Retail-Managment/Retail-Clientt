import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Badge, Button } from '../../../components/ui';
import { useSetupChecklist } from '../hooks/use-setup-checklist';
import '../dashboard.css';

interface SetupChecklistProps {
  businessId: string;
  hasBusiness: boolean;
  hasBranch: boolean;
}

/**
 * First-time setup checklist. Completion is derived live from the demo
 * services — dismissing only hides the card for this business.
 */
export function SetupChecklist({ businessId, hasBusiness, hasBranch }: SetupChecklistProps) {
  const { t } = useTranslation();
  const { status, items, doneCount, dismissed, dismiss } = useSetupChecklist(businessId, {
    hasBusiness,
    hasBranch,
  });

  if (status !== 'ready' || dismissed || items.length === 0) return null;

  const allDone = doneCount === items.length;

  return (
    <section className="ui-card setup-checklist" aria-label={t('checklist.title')}>
      <header className="setup-checklist__header">
        <div>
          <h2>{t('checklist.title')}</h2>
          <p className="setup-checklist__progress">
            {allDone
              ? t('checklist.allDone')
              : t('checklist.subtitle', { done: doneCount, total: items.length })}
          </p>
        </div>
        <Button variant="ghost" onClick={dismiss}>
          {t('checklist.dismiss')}
        </Button>
      </header>
      <ul className="setup-checklist__list">
        {items.map((item) => (
          <li key={item.id} className="setup-checklist__item" data-done={item.done || undefined}>
            <span className="setup-checklist__check" aria-hidden="true">
              {item.done ? '✓' : '○'}
            </span>
            <div className="setup-checklist__text">
              {item.done ? (
                <span className="setup-checklist__label">{t(item.labelKey)}</span>
              ) : (
                <Link to={item.href} className="setup-checklist__link">
                  {t(item.labelKey)}
                </Link>
              )}
              <span className="setup-checklist__hint">{t(item.hintKey)}</span>
            </div>
            {item.done ? <Badge tone="success">{t('landing.preview.available')}</Badge> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

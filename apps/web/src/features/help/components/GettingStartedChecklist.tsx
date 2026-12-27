import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Button } from '../../../components/ui';
import { useHelp } from '../help-context';
import { useGettingStarted } from '../hooks/use-getting-started';
import { getTourById } from '../content/tours';
import type { ChecklistItemId, TourId } from '../types';
import '../help.css';

interface GettingStartedChecklistProps {
  businessId: string;
  hasBusiness: boolean;
  hasBranch: boolean;
}

/**
 * Dashboard onboarding checklist. Every item reflects real backend/demo
 * service state (products, stock, suppliers, orders, sales, employees,
 * reports visits) — never tour watches. Pending items link to the screen
 * that completes them and offer the matching guided walkthrough; optional
 * items can be skipped; the whole card can be dismissed and reopened, and
 * restarted without erasing real progress.
 */
export function GettingStartedChecklist({
  businessId,
  hasBusiness,
  hasBranch,
}: GettingStartedChecklistProps) {
  const { t } = useTranslation();
  const { startTour, canSeeTour } = useHelp();
  const {
    status,
    items,
    doneCount,
    totalCount,
    allDone,
    dismissed,
    dismiss,
    reopen,
    restart,
    skipItem,
  } = useGettingStarted(businessId, { hasBusiness, hasBranch });

  if (status !== 'ready' || items.length === 0) return null;

  // Dismissed: a quiet reopen affordance instead of the full card.
  if (dismissed) {
    if (allDone) return null;
    return (
      <button
        type="button"
        className="gs-checklist__reopen"
        data-tour="getting-started-checklist"
        onClick={reopen}
      >
        {t('help.checklist.reopen', { done: doneCount, total: totalCount })}
      </button>
    );
  }

  const tourVisible = (tourId: TourId) => {
    const tour = getTourById(tourId);
    return tour ? canSeeTour(tour) : false;
  };

  return (
    <section
      className="ui-card gs-checklist"
      aria-label={t('help.checklist.title')}
      data-tour="getting-started-checklist"
    >
      <header className="gs-checklist__header">
        <div>
          <h2>{t('help.checklist.title')}</h2>
          <p className="gs-checklist__progress">
            {allDone
              ? t('help.checklist.allDone')
              : t('help.checklist.subtitle', { done: doneCount, total: totalCount })}
          </p>
        </div>
        <div className="gs-checklist__header-actions">
          <Button variant="ghost" onClick={restart} title={t('help.checklist.restart')}>
            {t('help.checklist.restart')}
          </Button>
          <Button variant="ghost" onClick={dismiss}>
            {t('help.checklist.dismiss')}
          </Button>
        </div>
      </header>
      <ul className="gs-checklist__list">
        {items.map((item) => {
          const done = item.status === 'done';
          const unavailable = item.status === 'unavailable';
          const showTour = !done && !unavailable && tourVisible(item.tourId);
          return (
            <li
              key={item.id}
              className="gs-checklist__item"
              data-done={done || undefined}
              data-unavailable={unavailable || undefined}
            >
              <span className="gs-checklist__check" aria-hidden="true">
                {done ? '✓' : '○'}
              </span>
              <div className="gs-checklist__text">
                {done || unavailable ? (
                  <span
                    className={`gs-checklist__label${unavailable ? ' gs-checklist__label--muted' : ''}`}
                  >
                    {t(item.labelKey as TranslationKey)}
                  </span>
                ) : (
                  <Link to={item.href} className="gs-checklist__link">
                    {t(item.labelKey as TranslationKey)}
                  </Link>
                )}
                <span className="gs-checklist__hint">
                  {unavailable && item.noteKey
                    ? t(item.noteKey as TranslationKey)
                    : t(item.hintKey as TranslationKey)}
                </span>
              </div>
              {done ? <Badge tone="success">{t('help.checklist.doneBadge')}</Badge> : null}
              {unavailable ? (
                <Badge tone="warning">{t('help.checklist.lockedBadge')}</Badge>
              ) : null}
              {!done && !unavailable ? (
                <div className="gs-checklist__actions">
                  {showTour ? (
                    <Button variant="ghost" onClick={() => startTour(item.tourId)}>
                      {t('help.checklist.takeTour')}
                    </Button>
                  ) : null}
                  {item.optional ? (
                    <Button
                      variant="ghost"
                      onClick={() => skipItem(item.id as ChecklistItemId)}
                    >
                      {t('help.checklist.skipOptional')}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

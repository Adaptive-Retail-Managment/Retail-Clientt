import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Badge } from '../../../components/ui';

interface SummaryCardProps {
  icon: ReactNode;
  labelKey: TranslationKey;
  value: string;
  hint?: string;
  loading?: boolean;
  /** When set, the whole card becomes a client-side navigation link. */
  to?: string;
  /** When set, the whole card opens an in-place viewer instead of navigating. */
  onOpen?: () => void;
}

export function SummaryCard({ icon, labelKey, value, hint, loading, to, onOpen }: SummaryCardProps) {
  const { t } = useTranslation();
  const body = (
    <>
      <div className="summary-card__icon" aria-hidden="true">
        {icon}
      </div>
      <div className="summary-card__body">
        <p className="summary-card__label">{t(labelKey)}</p>
        <p className="summary-card__value">{loading ? '—' : value}</p>
        {hint ? <p className="summary-card__hint">{hint}</p> : null}
      </div>
    </>
  );
  if (onOpen) {
    return (
      <button
        type="button"
        className="ui-card summary-card summary-card--link summary-card--button"
        onClick={onOpen}
      >
        {body}
      </button>
    );
  }
  if (to) {
    return (
      <Link to={to} className="ui-card summary-card summary-card--link">
        {body}
      </Link>
    );
  }
  return (
    <article className="ui-card summary-card" aria-busy={loading || undefined}>
      {body}
    </article>
  );
}

interface SectionCardProps {
  titleKey: TranslationKey;
  badgeKey?: TranslationKey;
  /** Optional header action rendered on the right of the section title. */
  action?: ReactNode;
  /** When set, the section title opens an in-place viewer. */
  onOpenTitle?: () => void;
  children: ReactNode;
}

/** Shared section wrapper with optional "demo data" badge. */
export function DashboardSection({
  titleKey,
  badgeKey,
  action,
  onOpenTitle,
  children,
}: SectionCardProps) {
  const { t } = useTranslation();
  return (
    <section className="ui-card dashboard-section">
      <header className="dashboard-section__header">
        <h2>
          {onOpenTitle ? (
            <button
              type="button"
              className="dashboard-section__title-btn"
              onClick={onOpenTitle}
            >
              {t(titleKey)}
            </button>
          ) : (
            t(titleKey)
          )}
        </h2>
        <div className="dashboard-section__actions">
          {badgeKey ? <Badge tone="warning">{t(badgeKey)}</Badge> : null}
          {action}
        </div>
      </header>
      {children}
    </section>
  );
}

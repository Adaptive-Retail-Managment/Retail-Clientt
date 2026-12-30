import { Link } from 'react-router-dom';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useTranslation } from '../../../lib/i18n/i18n';

export type QuickActionIcon = 'product' | 'pos' | 'stock' | 'expense';

export interface QuickAction {
  to: string;
  labelKey: TranslationKey;
  descKey: TranslationKey;
  icon: QuickActionIcon;
}

function ActionIcon({ kind }: { kind: QuickActionIcon }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (kind) {
    case 'product':
      return (
        <svg {...common}>
          <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
          <path d="M3 8l9 5 9-5" />
          <path d="M12 13v8" />
        </svg>
      );
    case 'pos':
      return (
        <svg {...common}>
          <rect x="2" y="4" width="20" height="14" rx="2" />
          <path d="M2 10h20" />
          <path d="M6 14h4" />
        </svg>
      );
    case 'stock':
      return (
        <svg {...common}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <path d="M3.3 7l8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      );
    case 'expense':
      return (
        <svg {...common}>
          <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1z" />
          <path d="M8 7h8M8 11h8M8 15h5" />
        </svg>
      );
  }
}

interface QuickActionsProps {
  actions: readonly QuickAction[];
}

/**
 * Compact quick-action cards for the Overview — each card names the action,
 * explains it briefly and carries its own labeled button linking to the
 * existing route/workflow. Only permission-filtered actions reach this
 * component; there is no disabled/misleading placeholder.
 */
export function QuickActions({ actions }: QuickActionsProps) {
  const { t } = useTranslation();
  if (actions.length === 0) return null;
  return (
    <div className="quick-actions-grid">
      {actions.map((action) => (
        <article key={action.to} className="quick-action-card ui-card">
          <div className="quick-action-card__icon" aria-hidden="true">
            <ActionIcon kind={action.icon} />
          </div>
          <h3 className="quick-action-card__title">{t(action.labelKey)}</h3>
          <p className="quick-action-card__desc">{t(action.descKey)}</p>
          <Link to={action.to} className="btn btn--secondary quick-action-card__btn">
            {t(action.labelKey)}
          </Link>
        </article>
      ))}
    </div>
  );
}

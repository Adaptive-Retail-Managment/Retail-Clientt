import { useTranslation } from '../lib/i18n/i18n';
import { getServiceMode } from '../lib/service-mode';
import './DemoEnvironmentBanner.css';

/**
 * Demo environment banner.
 *
 * Displays a banner at the top of the application when in demo-api mode
 * to clearly indicate that the user is exploring the public demo environment.
 */
export function DemoEnvironmentBanner() {
  const { t } = useTranslation();
  const mode = getServiceMode();

  if (mode !== 'demo-api') return null;

  return (
    <div className="demo-env-banner" role="banner" aria-label="Demo Environment">
      <div className="demo-env-banner__inner">
        <span className="demo-env-banner__icon" aria-hidden="true">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
        </span>
        <span className="demo-env-banner__text">{t('demo.apiBanner')}</span>
        <span className="demo-env-banner__badge">Public Demo</span>
      </div>
    </div>
  );
}

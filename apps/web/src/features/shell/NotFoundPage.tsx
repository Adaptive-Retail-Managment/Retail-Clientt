import { Link } from 'react-router-dom';
import { useTranslation } from '../../lib/i18n/i18n';

/**
 * Catch-all for unmatched URLs. React Router throws an internal 404
 * ErrorResponse to the default boundary when no route matches — this page
 * keeps unknown paths (stale bookmarks, renamed modules) on a branded,
 * recoverable screen instead.
 */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <main className="status-page">
      <section className="card">
        <h1>{t('nav.notFound.title')}</h1>
        <p className="lede">{t('nav.notFound.body')}</p>
        <p>
          <Link to="/app" className="btn btn--primary">
            {t('guard.denied.back')}
          </Link>
        </p>
      </section>
    </main>
  );
}

import { useEffect, useState } from 'react';
import { useTranslation } from '../lib/i18n/i18n';
import { fetchDesktopRelease, type DesktopRelease } from '../lib/desktop-release';
import './desktop-download.css';

type LoadState = 'loading' | 'ready' | 'unavailable';

/**
 * Honest desktop-download surface. Reads the public release manifest and
 * only renders a working download button when a real HTTPS installer URL is
 * published. Otherwise it states plainly that the Windows build is not yet
 * available — no fake links.
 */
export function DesktopDownload({ variant }: { variant: 'section' | 'card' }) {
  const { t } = useTranslation();
  const [release, setRelease] = useState<DesktopRelease | null>(null);
  const [state, setState] = useState<LoadState>('loading');

  useEffect(() => {
    let cancelled = false;
    void fetchDesktopRelease().then((r) => {
      if (cancelled) return;
      setRelease(r);
      setState(r ? 'ready' : 'unavailable');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const downloadable = state === 'ready' && release?.available === true && release.downloadUrl;

  const body = (
    <>
      <div className="desktop-download__head">
        <span className="desktop-download__icon" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="12" rx="2" />
            <path d="M8 20h8M12 16v4" />
            <path d="M12 9v4M10 11l2 2 2-2" />
          </svg>
        </span>
        <div>
          <h3>{t('desktop.download.title')}</h3>
          <p className="desktop-download__sub">
            {t('desktop.download.subtitle')}
            {state === 'ready' && release ? ` · v${release.version}` : ''}
          </p>
        </div>
      </div>

      <dl className="desktop-download__meta">
        <div>
          <dt>{t('desktop.download.requirements')}</dt>
          <dd>{release?.minOs ?? t('desktop.download.requirements.value')}</dd>
        </div>
        <div>
          <dt>{t('desktop.download.updates')}</dt>
          <dd>{t('desktop.download.updates.value')}</dd>
        </div>
      </dl>

      {downloadable ? (
        <a
          className="btn btn--primary desktop-download__btn"
          href={release!.downloadUrl!}
          download={release!.fileName ?? true}
        >
          {t('desktop.download.button')}
        </a>
      ) : (
        <p className="desktop-download__note" role="status">
          {state === 'loading' ? t('desktop.download.checking') : t('desktop.download.unavailable')}
        </p>
      )}

      <p className="desktop-download__hint">{t('desktop.download.hint')}</p>
    </>
  );

  if (variant === 'card') {
    return <div className="desktop-download desktop-download--card">{body}</div>;
  }

  return (
    <section id="download" className="landing-section">
      <div className="landing-section__inner desktop-download desktop-download--section">
        {body}
      </div>
    </section>
  );
}

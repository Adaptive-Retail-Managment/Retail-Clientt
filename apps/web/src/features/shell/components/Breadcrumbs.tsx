import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { MODULE_NAV, NAV_ITEMS, moduleMatchesPath } from '../nav';

/** Breadcrumb trail derived from the current path + nav labels. */
export function Breadcrumbs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  const segments = pathname.split('/').filter(Boolean);
  if (segments[0] !== 'app') return null;

  const labelFor = (segment: string): TranslationKey => {
    const path = `/app/${segment}`;
    const module = MODULE_NAV.find((m) => moduleMatchesPath(m, path));
    if (module) return module.labelKey;
    const item = NAV_ITEMS.find((n) => n.to === path);
    return item?.labelKey ?? 'nav.overview';
  };

  const crumbs: { label: string; to?: string }[] = [{ label: t('nav.overview'), to: '/app' }];
  for (const seg of segments.slice(1)) {
    crumbs.push({ label: t(labelFor(seg)) });
  }

  return (
    <nav className="breadcrumbs" aria-label={t('shell.breadcrumbs')}>
      {crumbs.map((crumb, i) => (
        <span key={i} className="breadcrumbs__item">
          {i > 0 ? (
            <span className="breadcrumbs__sep" aria-hidden="true">
              /
            </span>
          ) : null}
          {crumb.to && i < crumbs.length - 1 ? (
            <Link to={crumb.to}>{crumb.label}</Link>
          ) : (
            <span aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{crumb.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

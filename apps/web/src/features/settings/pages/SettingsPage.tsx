import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { LOCALES, LOCALE_META } from '../../../lib/i18n/locales';
import { useTheme } from '../../../lib/theme/theme';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Card, Spinner } from '../../../components/ui';
import { DesktopDownload } from '../../../components/DesktopDownload';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession, type AppRole } from '../../../app/contexts/session';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import { getServiceMode } from '../../../lib/service-mode';
import '../settings.css';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Settings — only genuinely functional settings live here:
 *  - Language preference (persisted via i18n provider).
 *  - Active business/branch identity (read from the context service).
 *  - Links to where each setting is actually managed.
 * Anything not backed by a real service is labelled "not configurable yet"
 * instead of showing fake controls.
 */
export function SettingsPage() {
  const { t, locale, setLocale } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  const { can } = useActivePermissions();
  const role =
    session.memberships.find((m) => m.businessId === workspace.activeBusinessId)?.role ?? null;
  const roleLabelKey: Record<AppRole, TranslationKey> = {
    owner: 'settings.account.roleOwner',
    manager: 'settings.account.roleManager',
    cashier: 'settings.account.roleCashier',
  };
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [status, setStatus] = useState<LoadState>('loading');

  const businessId = workspace.activeBusinessId;

  useEffect(() => {
    if (!businessId) {
      setStatus('ready');
      setProfile(null);
      return;
    }
    let cancelled = false;
    setStatus('loading');
    getBusinessContextService()
      .getContext(businessId)
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const industryKey = profile
    ? (`onboarding.industry.${profile.industry}.name` as TranslationKey)
    : null;

  return (
    <main className="settings-page">
      <header className="page-header" data-tour="settings-header">
        <div>
          <h1>{t('settings.title')}</h1>
          <p className="page-header__sub">{t('settings.subtitle')}</p>
        </div>
      </header>

      <div className="settings-grid">
        <Card className="settings-card">
          <h2>{t('settings.language.title')}</h2>
          <p className="settings-card__sub">{t('settings.language.sub')}</p>
          <div className="settings-langs" role="group" aria-label={t('language.label')}>
            {LOCALES.map((l) => (
              <button
                key={l}
                type="button"
                className={`settings-langs__option${locale === l ? ' is-active' : ''}`}
                aria-pressed={locale === l}
                onClick={() => setLocale(l)}
              >
                <span lang={l}>{LOCALE_META[l].nativeName}</span>
              </button>
            ))}
          </div>
        </Card>

        <Card className="settings-card">
          <h2>{t('settings.appearance.title')}</h2>
          <p className="settings-card__sub">{t('settings.appearance.sub')}</p>
          <div className="settings-langs" role="group" aria-label={t('settings.appearance.theme')}>
            {(['light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`settings-langs__option${theme === mode ? ' is-active' : ''}`}
                aria-pressed={theme === mode}
                onClick={() => setTheme(mode)}
              >
                {mode === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
        </Card>

        <Card className="settings-card" data-tour="settings-workspace">
          <h2>{t('settings.workspace.title')}</h2>
          <p className="settings-card__sub">{t('settings.workspace.sub')}</p>
          {status === 'loading' ? (
            <Spinner label={t('settings.loading')} />
          ) : status === 'error' || !profile ? (
            <p className="settings-note">{t('settings.workspace.unavailable')}</p>
          ) : (
            <dl className="settings-facts">
              <div>
                <dt>{t('settings.workspace.business')}</dt>
                <dd>{profile.businessName}</dd>
              </div>
              <div>
                <dt>{t('settings.workspace.industry')}</dt>
                <dd>{industryKey ? t(industryKey) : profile.industry}</dd>
              </div>
              <div>
                <dt>{t('settings.workspace.branches')}</dt>
                <dd>{profile.branches.map((b) => b.branchName).join('، ')}</dd>
              </div>
              {profile.contactPhone || profile.contactEmail ? (
                <div>
                  <dt>{t('settings.workspace.contact')}</dt>
                  <dd>
                    {[profile.contactPhone, profile.contactEmail].filter(Boolean).join(' · ')}
                  </dd>
                </div>
              ) : null}
            </dl>
          )}
          <p className="settings-note">{t('settings.workspace.note')}</p>
          {can('business.settings') || can('business.settings.digital') ? (
            <Link to="/onboarding" className="settings-link">
              {t('settings.workspace.reconfigure')}
            </Link>
          ) : null}
        </Card>

        <Card className="settings-card">
          <h2>{t('settings.account.title')}</h2>
          <p className="settings-card__sub">{t('settings.account.sub')}</p>
          <dl className="settings-facts">
            <div>
              <dt>{t('settings.account.role')}</dt>
              <dd>{role ? t(roleLabelKey[role]) : '—'}</dd>
            </div>
            <div>
              <dt>{t('settings.account.mode')}</dt>
              <dd>
                <Badge tone={getServiceMode() === 'demo' ? 'warning' : 'info'}>
                  {t(
                    getServiceMode() === 'demo'
                      ? 'settings.account.demoMode'
                      : 'settings.account.apiMode',
                  )}
                </Badge>
              </dd>
            </div>
          </dl>
          <p className="settings-note">{t('settings.account.note')}</p>
        </Card>

        <Card className="settings-card">
          <DesktopDownload variant="card" />
        </Card>

        <Card className="settings-card">
          <h2>{t('settings.unavailable.title')}</h2>
          <p className="settings-card__sub">{t('settings.unavailable.sub')}</p>
          <ul className="settings-unavailable">
            <li>{t('settings.unavailable.business')}</li>
            <li>{t('settings.unavailable.billing')}</li>
            <li>{t('settings.unavailable.users')}</li>
            <li>{t('settings.unavailable.tax')}</li>
          </ul>
          <p className="settings-note">{t('settings.unavailable.note')}</p>
        </Card>
      </div>
    </main>
  );
}

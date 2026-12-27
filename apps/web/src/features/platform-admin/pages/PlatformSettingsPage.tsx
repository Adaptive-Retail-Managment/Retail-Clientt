import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import {
  apiPlatformSettings,
  apiPlatformUpdateSetting,
  type PlatformSetting,
} from '../api/platform-admin.service';
import '../platform-admin.css';

/** Settings whose keys the backend whitelist allows editing. */
const EDITABLE_KEYS = new Set([
  'platform.business_creation_enabled',
  'platform.max_businesses_per_owner',
  'platform.default_trial_days',
]);

function SettingEditor({ setting, onSaved }: { setting: PlatformSetting; onSaved: () => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState<string>(
    setting.value === null || setting.value === undefined ? '' : String(setting.value),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBool = typeof setting.value === 'boolean';
  const isNullableNumber = setting.key === 'platform.max_businesses_per_owner';

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let parsed: unknown = value;
      if (isBool) parsed = value === 'true';
      else if (isNullableNumber && value.trim() === '') parsed = null;
      else if (!isBool) {
        const n = Number(value);
        parsed = Number.isNaN(n) ? value : n;
      }
      await apiPlatformUpdateSetting(setting.key, parsed);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="platform-setting-row">
      {isBool ? (
        <select
          className="field__input field__select"
          aria-label={setting.key}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={busy}
        >
          <option value="true">{t('platform.common.yes')}</option>
          <option value="false">{t('platform.common.no')}</option>
        </select>
      ) : (
        <input
          className="field__input"
          aria-label={setting.key}
          type={isNullableNumber ? 'number' : 'text'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={busy}
        />
      )}
      <Button variant="secondary" loading={busy} onClick={() => void save()} disabled={busy}>
        {busy ? t('platform.common.working') : t('platform.common.save')}
      </Button>
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Platform-wide settings — only keys backed by real functionality are shown
 * editable; everything else is read-only. Business-level settings are managed
 * separately under /app/settings and are untouched here.
 */
export function PlatformSettingsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<PlatformSetting[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [savedKey, setSavedKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      setRows(await apiPlatformSettings());
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSaved = (key: string) => {
    setSavedKey(key);
    void load();
    window.setTimeout(() => setSavedKey(null), 3000);
  };

  if (state === 'loading') {
    return (
      <main className="platform-content" aria-busy="true">
        <Spinner />
      </main>
    );
  }
  if (state === 'error') {
    return (
      <main className="platform-content">
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      </main>
    );
  }
  if (rows.length === 0) {
    return (
      <main className="platform-content">
        <EmptyState title={t('platform.settings.empty')} />
      </main>
    );
  }

  return (
    <main className="platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.settings.title')}</h1>
          <p className="page-header__sub">{t('platform.settings.subtitle')}</p>
        </div>
      </header>

      <section className="ui-card platform-section">
        <Table>
          <THead>
            <TR>
              <TH>{t('platform.settings.col.key')}</TH>
              <TH>{t('platform.settings.col.value')}</TH>
              <TH>{t('platform.settings.col.description')}</TH>
              <TH>{t('platform.settings.col.updated')}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((s) => (
              <TR key={s.id}>
                <TD>
                  <code>{s.key}</code>
                </TD>
                <TD>
                  {EDITABLE_KEYS.has(s.key) ? (
                    <SettingEditor setting={s} onSaved={() => onSaved(s.key)} />
                  ) : (
                    <Badge tone="neutral">{JSON.stringify(s.value)}</Badge>
                  )}
                  {savedKey === s.key ? (
                    <Badge tone="success">{t('platform.common.saved')}</Badge>
                  ) : null}
                </TD>
                <TD className="platform-muted">{s.description ?? '—'}</TD>
                <TD>{new Date(s.updatedAt).toLocaleString()}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </section>
    </main>
  );
}

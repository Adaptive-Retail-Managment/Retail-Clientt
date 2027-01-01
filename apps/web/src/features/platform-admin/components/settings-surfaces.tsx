import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Form,
  FormSection,
  Table,
  TBody,
  TD,
  THead,
  TH,
  TR,
  TextField,
} from '../../../components/ui';
import { ApiHttpError } from '../../../lib/api-client';
import { formatDateTime } from '../../../lib/format';
import {
  apiPlatformHealth,
  apiPlatformIntegrations,
  apiPlatformSettings,
  apiPlatformUpdateSetting,
  type PlatformHealth,
  type PlatformIntegrations,
  type PlatformSetting,
} from '../api/platform-admin.service';
import {
  FormDialog,
  PaDetailGrid,
  PaDetailItem,
  PaFormActions,
  PaFormGrid,
  ViewerDialog,
  statusTone,
} from './platform-ui';
import '../platform-admin.css';

type LoadState = 'loading' | 'ready' | 'error';

/** Action Form + Viewer: platform-wide settings (list + validated update). */
export function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [settings, setSettings] = useState<PlatformSetting[]>([]);
  const [editing, setEditing] = useState<PlatformSetting | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState('loading');
    setEditing(null);
    apiPlatformSettings()
      .then((data) => {
        if (cancelled) return;
        setSettings(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [open, nonce]);

  const openEdit = (s: PlatformSetting) => {
    setEditing(s);
    setValue(typeof s.value === 'string' ? s.value : JSON.stringify(s.value));
    setError(null);
  };

  const parseValue = (raw: string): unknown => {
    const trimmed = raw.trim();
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    if (trimmed !== '' && !Number.isNaN(Number(trimmed)) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      await apiPlatformUpdateSetting(editing.key, parseValue(value));
      setEditing(null);
      setNonce((n) => n + 1);
    } catch (err) {
      setError(err instanceof ApiHttpError ? err.message : t('platform.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ViewerDialog
        open={open && !editing}
        onClose={onClose}
        title={t('platform.set.card.config')}
        description={t('platform.set.configDesc')}
        state={state}
        empty={state === 'ready' && settings.length === 0}
        emptyTitle={t('platform.settings.empty')}
        onRefresh={() => setNonce((n) => n + 1)}
      >
        <div className="ui-card pa-scroll-table">
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.settings.col.key')}</TH>
                <TH>{t('platform.settings.col.value')}</TH>
                <TH>{t('platform.settings.col.description')}</TH>
                <TH>{t('platform.settings.col.updated')}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {settings.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <strong>{s.key}</strong>
                  </TD>
                  <TD>
                    <code>{typeof s.value === 'string' ? s.value : JSON.stringify(s.value)}</code>
                  </TD>
                  <TD>{s.description ?? '—'}</TD>
                  <TD>{formatDateTime(s.updatedAt)}</TD>
                  <TD>
                    <Button variant="secondary" className="btn--sm" onClick={() => openEdit(s)}>
                      {t('platform.common.manage')}
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </ViewerDialog>

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.key ?? ''}
        description={editing?.description ?? undefined}
      >
        {editing ? (
          <Form onSubmit={submit}>
            <FormSection title={t('platform.set.editSection')}>
              <PaFormGrid>
                <PaDetailItem label={t('platform.settings.col.key')}>{editing.key}</PaDetailItem>
                <PaDetailItem label={t('platform.settings.col.updated')}>
                  {formatDateTime(editing.updatedAt)}
                </PaDetailItem>
              </PaFormGrid>
              <TextField
                label={t('platform.settings.col.value')}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
              />
              <p className="platform-muted">{t('platform.set.valueHint')}</p>
              {error ? (
                <Alert tone="danger" title={t('platform.error.title')}>
                  {error}
                </Alert>
              ) : null}
            </FormSection>
            <PaFormActions>
              <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>
                {t('platform.common.cancel')}
              </Button>
              <Button type="submit" loading={busy} disabled={busy || value.trim() === ''}>
                {t('platform.common.save')}
              </Button>
            </PaFormActions>
          </Form>
        ) : null}
      </FormDialog>
    </>
  );
}

/** Action Viewer: integration status — Chapa + OpenAI configuration (no secrets). */
export function IntegrationsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [data, setData] = useState<PlatformIntegrations | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState('loading');
    apiPlatformIntegrations()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [open, nonce]);

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      title={t('platform.set.card.integrations')}
      description={t('platform.set.integrationsDesc')}
      state={state}
      onRefresh={() => setNonce((n) => n + 1)}
    >
      {data ? (
        <div className="pa-detail-layout">
          <section className="ui-card pa-detail-section">
            <h3>
              Chapa{' '}
              <Badge tone={data.chapa.configured ? 'success' : 'warning'}>
                {data.chapa.configured
                  ? t('platform.set.configured')
                  : t('platform.set.notConfigured')}
              </Badge>
            </h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.set.provider')}>{data.chapa.provider}</PaDetailItem>
              <PaDetailItem label={t('platform.set.baseUrl')}>
                {data.chapa.baseUrl ?? '—'}
              </PaDetailItem>
            </PaDetailGrid>
          </section>
          <section className="ui-card pa-detail-section">
            <h3>
              OpenAI{' '}
              <Badge tone={data.openai.configured ? 'success' : 'warning'}>
                {data.openai.configured
                  ? t('platform.set.configured')
                  : t('platform.set.notConfigured')}
              </Badge>
            </h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.set.model')}>
                {data.openai.model ?? '—'}
              </PaDetailItem>
            </PaDetailGrid>
          </section>
        </div>
      ) : null}
    </ViewerDialog>
  );
}

/** Action Viewer: platform administration — system health & operational indicators. */
export function AdministrationViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>('loading');
  const [health, setHealth] = useState<PlatformHealth | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState('loading');
    apiPlatformHealth()
      .then((d) => {
        if (cancelled) return;
        setHealth(d);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [open, nonce]);

  const uptime = health ? Math.floor(health.uptimeSeconds / 3600) : 0;

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      title={t('platform.set.card.admin')}
      description={t('platform.set.adminDesc')}
      state={state}
      onRefresh={() => setNonce((n) => n + 1)}
    >
      {health ? (
        <div className="pa-detail-layout">
          <section className="ui-card pa-detail-section">
            <h3>
              {t('platform.set.serviceHealth')}{' '}
              <Badge tone={statusTone(health.status === 'ok' ? 'SUCCESS' : health.status)}>
                {health.status}
              </Badge>
            </h3>
            <PaDetailGrid>
              <PaDetailItem label={t('platform.set.service')}>{health.service}</PaDetailItem>
              <PaDetailItem label={t('platform.set.version')}>{health.version}</PaDetailItem>
              <PaDetailItem label={t('platform.set.uptime')}>
                {t('platform.set.hours', { count: uptime })}
              </PaDetailItem>
              <PaDetailItem label={t('platform.set.checkedAt')}>
                {formatDateTime(health.timestamp)}
              </PaDetailItem>
            </PaDetailGrid>
          </section>
          <section className="ui-card pa-detail-section">
            <h3>{t('platform.set.checks')}</h3>
            <PaDetailGrid>
              {Object.entries(health.checks ?? {}).map(([name, check]) => (
                <PaDetailItem key={name} label={name}>
                  <Badge tone={statusTone((check as { status?: string }).status ?? 'UNKNOWN')}>
                    {(check as { status?: string }).status ?? 'UNKNOWN'}
                  </Badge>
                </PaDetailItem>
              ))}
            </PaDetailGrid>
          </section>
        </div>
      ) : null}
    </ViewerDialog>
  );
}

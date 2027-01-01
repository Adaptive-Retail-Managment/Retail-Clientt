import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Badge,
  Button,
  SelectField,
  Table,
  TBody,
  TD,
  THead,
  TH,
  TR,
  TextField,
} from '../../../components/ui';
import { formatDateTime } from '../../../lib/format';
import {
  apiPlatformAuditLogs,
  apiPlatformEvents,
  type Paged,
  type PlatformAuditEvent,
  type PlatformEventQuery,
} from '../api/platform-admin.service';
import { PaPager, ViewerDialog, statusTone } from './platform-ui';
import '../platform-admin.css';

const PAGE_SIZE = 20;

type LoadState = 'loading' | 'ready' | 'error';

const TARGET_TYPES = [
  'Business',
  'User',
  'Subscription',
  'Plan',
  'Payment',
  'Setting',
  'PlatformSetting',
] as const;

function useEventLogs(source: 'audit' | 'events', params: PlatformEventQuery, enabled: boolean) {
  const [state, setState] = useState<LoadState>('loading');
  const [result, setResult] = useState<Paged<PlatformAuditEvent> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState('loading');
    const fn = source === 'audit' ? apiPlatformAuditLogs : apiPlatformEvents;
    fn({ ...params, pageSize: PAGE_SIZE })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    source,
    enabled,
    params.action,
    params.actor,
    params.targetType,
    params.businessId,
    params.from,
    params.to,
    params.page,
    nonce,
  ]);

  return { state, result, reload: () => setNonce((n) => n + 1) };
}

/**
 * Shared Action Viewer for audit logs and platform events.
 * `source='audit'` → administrative actions; `source='events'` → system events.
 */
export function EventLogsViewer({
  open,
  onClose,
  source,
}: {
  open: boolean;
  onClose: () => void;
  source: 'audit' | 'events';
}) {
  const { t } = useTranslation();
  const isAudit = source === 'audit';
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [targetType, setTargetType] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const query = useEventLogs(
    source,
    {
      action: action || undefined,
      actor: actor || undefined,
      targetType: targetType || undefined,
      businessId: businessId || undefined,
      from: from || undefined,
      to: to || undefined,
      page,
    },
    open,
  );

  useEffect(() => {
    if (open) {
      setAction('');
      setActor('');
      setTargetType('');
      setBusinessId('');
      setFrom('');
      setTo('');
      setPage(1);
    }
  }, [open]);

  const rows = query.result?.data ?? [];

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      title={t(isAudit ? 'platform.act.card.audit' : 'platform.act.card.events')}
      description={t(isAudit ? 'platform.act.auditDesc' : 'platform.act.eventsDesc')}
      state={query.state}
      empty={query.state === 'ready' && rows.length === 0}
      emptyTitle={t(isAudit ? 'platform.audit.empty' : 'platform.act.eventsEmpty')}
      onRefresh={query.reload}
      toolbar={
        <form
          className="pa-filters"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
          }}
        >
          <TextField
            label={t('platform.audit.actionPlaceholder')}
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder={t('platform.audit.actionPlaceholder')}
          />
          <TextField
            label={t('platform.act.actor')}
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            placeholder={t('platform.act.actorPlaceholder')}
          />
          <SelectField
            label={t('platform.act.targetType')}
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: t('platform.common.all') },
              ...TARGET_TYPES.map((v) => ({ value: v, label: v })),
            ]}
          />
          <TextField
            label={t('platform.audit.businessId')}
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
            placeholder={t('platform.audit.businessPlaceholder')}
          />
          <TextField
            label={t('platform.biz.from')}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <TextField
            label={t('platform.biz.to')}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <div className="pa-filters__actions">
            <Button type="submit">{t('platform.common.apply')}</Button>
          </div>
        </form>
      }
      footer={<PaPager result={query.result} page={page} onPageChange={setPage} />}
    >
      <div className="ui-card pa-scroll-table">
        <Table>
          <THead>
            <TR>
              <TH>{t('platform.act.col.action')}</TH>
              <TH>{t('platform.audit.col.actor')}</TH>
              <TH>{t('platform.audit.col.target')}</TH>
              <TH>{t('platform.audit.col.business')}</TH>
              <TH>{t('platform.audit.col.outcome')}</TH>
              <TH>{t('platform.audit.col.time')}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((e) => (
              <TR key={e.id}>
                <TD>
                  <Badge tone="info">{e.action}</Badge>
                </TD>
                <TD>
                  {e.actorType}
                  {e.actorUserId ? (
                    <div className="platform-muted">{e.actorUserId.slice(0, 8)}…</div>
                  ) : null}
                </TD>
                <TD>
                  {e.targetType}
                  {e.targetId ? (
                    <div className="platform-muted">{e.targetId.slice(0, 8)}…</div>
                  ) : null}
                </TD>
                <TD>{e.businessName ?? '—'}</TD>
                <TD>
                  <Badge tone={statusTone(e.outcome)}>{e.outcome}</Badge>
                </TD>
                <TD>{formatDateTime(e.occurredAt)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </ViewerDialog>
  );
}

export function AuditLogsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <EventLogsViewer open={open} onClose={onClose} source="audit" />;
}

export function PlatformEventsViewer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <EventLogsViewer open={open} onClose={onClose} source="events" />;
}

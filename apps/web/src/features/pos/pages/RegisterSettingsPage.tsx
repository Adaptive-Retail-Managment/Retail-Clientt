import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getBusinessContextService } from '../../../lib/service-factories';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import { formatETB } from '../../dashboard/lib/format';
import type { RegisterSession, RegisterSessionDetail } from '../api/sales.types';
import { useSalesService, useSessions } from '../hooks/use-sales';
import { RegisterConfigCard } from '../components/RegisterConfigCard';
import '../pos.css';
import '../../inventory/inventory.css';

/**
 * Register settings — authorized register configuration (opening float,
 * variance thresholds, terminal defaults) plus the register session list
 * with opening/closing, handover and cash-reconciliation detail. Live POS
 * checkout controls stay in the separate /pos workspace; configuration
 * edits are gated by branch.manage / branch.operations.
 */
export function RegisterSettingsPage() {
  const { t } = useTranslation();
  const ctx = useSalesService();
  const { workspace } = useWorkspace();
  const businessId = workspace.activeBusinessId;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('sales.registers.title')}</h1>
          <p className="page-header__sub">{t('sales.registers.subtitle')}</p>
        </div>
      </header>
      <RegistersPanel
        service={ctx.service}
        businessId={businessId}
        canManage={ctx.can('branch.manage') || ctx.can('branch.operations')}
      />
    </div>
  );
}

function RegistersPanel({
  service,
  businessId,
  canManage,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  canManage: boolean;
}) {
  const { t } = useTranslation();
  const sessions = useSessions(service, businessId);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getBusinessContextService()
      .listProfiles()
      .then((list) => {
        if (!cancelled) setProfiles(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const branchName = (id: string) =>
    profiles.flatMap((p) => p.branches).find((b) => b.branchId === id)?.branchName ?? id;

  if (sessions.status === 'loading' || sessions.status === 'idle')
    return <Skeleton height="14rem" />;
  if (sessions.status === 'error' || !sessions.data)
    return <EmptyState title={t('sales.loadError')} />;
  if (sessions.data.length === 0)
    return (
      <>
        {canManage && businessId ? (
          <RegisterConfigCard service={service} businessId={businessId} />
        ) : null}
        <EmptyState title={t('sales.noSessions')} />
      </>
    );

  // Open sessions first (longest-running on top), then recent history.
  const rows = [...sessions.data].sort((a, b) => {
    const openDiff = Number(b.status === 'open') - Number(a.status === 'open');
    return openDiff !== 0 ? openDiff : b.createdAt.localeCompare(a.createdAt);
  });

  return (
    <div className="page-stack">
      {canManage && businessId ? (
        <RegisterConfigCard service={service} businessId={businessId} />
      ) : null}
      <section className="ui-card">
        <Table>
          <THead>
            <TR>
              <TH>{t('sales.register')}</TH>
              <TH>{t('sales.branch')}</TH>
              <TH>{t('sales.opened')}</TH>
              <TH>{t('sales.openingFloat')}</TH>
              <TH>{t('sales.expectedCash')}</TH>
              <TH>{t('sales.actualCash')}</TH>
              <TH>{t('sales.difference')}</TH>
              <TH>{t('sales.closedBy')}</TH>
              <TH>{t('sales.status')}</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {rows.map((s) => (
              <SessionRow
                key={s.id}
                session={s}
                branchName={branchName(s.branchId)}
                onView={() => setDetailId(s.id)}
              />
            ))}
          </TBody>
        </Table>
      </section>

      <SessionDetailDialog
        service={service}
        businessId={businessId}
        sessionId={detailId}
        onClose={() => setDetailId(null)}
      />
    </div>
  );
}

function SessionRow({
  session,
  branchName,
  onView,
}: {
  session: RegisterSession;
  branchName: string;
  onView: () => void;
}) {
  const { t } = useTranslation();
  const diff = session.difference;
  const ageHours = session.openedAt
    ? (Date.now() - new Date(session.openedAt).getTime()) / 3_600_000
    : null;
  return (
    <TR>
      <TD>{session.registerName}</TD>
      <TD>{branchName}</TD>
      <TD>
        {session.openedByName} · {new Date(session.createdAt).toLocaleString()}
        {session.status === 'open' && ageHours !== null ? (
          <div className="muted">{t('sales.duration', { hours: Math.floor(ageHours) })}</div>
        ) : null}
      </TD>
      <TD>{formatETB(session.openingFloat)}</TD>
      <TD>{session.expectedCash !== undefined ? formatETB(session.expectedCash) : '—'}</TD>
      <TD>{session.actualCash !== undefined ? formatETB(session.actualCash) : '—'}</TD>
      <TD>
        {diff !== undefined ? (
          <Badge tone={diff === 0 ? 'success' : 'warning'}>{formatETB(diff)}</Badge>
        ) : (
          '—'
        )}
      </TD>
      <TD>{session.closedByName ?? '—'}</TD>
      <TD>
        <div className="pos-session__badges">
          <Badge tone={session.status === 'open' ? 'success' : 'neutral'}>
            {t(`sales.session.${session.status}` as never)}
          </Badge>
          {session.requiresReview ? <Badge tone="danger">{t('sales.reviewBadge')}</Badge> : null}
          {session.openingSource === 'HANDOVER' ? (
            <Badge tone="info">{t('sales.sourceHandover')}</Badge>
          ) : null}
        </div>
      </TD>
      <TD>
        <Button variant="secondary" onClick={onView}>
          {t('sales.view')}
        </Button>
      </TD>
    </TR>
  );
}

function SessionDetailDialog({
  service,
  businessId,
  sessionId,
  onClose,
}: {
  service: ReturnType<typeof useSalesService>['service'];
  businessId: string | null;
  sessionId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<RegisterSessionDetail | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    if (!businessId || !sessionId) {
      setDetail(null);
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    service
      .getSessionDetail(businessId, sessionId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setStatus('idle');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [service, businessId, sessionId]);

  const s = detail?.session;
  return (
    <Dialog
      open={sessionId !== null}
      onClose={onClose}
      title={s ? `${s.registerName} — ${s.openedByName}` : t('sales.sessionDetail')}
    >
      {status === 'loading' ? (
        <Skeleton height="8rem" />
      ) : status === 'error' || !s ? (
        <EmptyState title={t('sales.loadError')} />
      ) : (
        <div className="inv-form">
          <div className="pos-totals__row">
            <span>{t('sales.opened')}</span>
            <span>
              {s.openedByName} · {new Date(s.createdAt).toLocaleString()}
            </span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.openingFloat')}</span>
            <span>{formatETB(s.openingFloat)}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.expectedCash')}</span>
            <span>{s.expectedCash !== undefined ? formatETB(s.expectedCash) : '—'}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.actualCash')}</span>
            <span>{s.actualCash !== undefined ? formatETB(s.actualCash) : '—'}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.difference')}</span>
            <span>{s.difference !== undefined ? formatETB(s.difference) : '—'}</span>
          </div>
          <div className="pos-totals__row">
            <span>{t('sales.closedBy')}</span>
            <span>
              {s.closedByName ?? '—'}
              {s.closedAt ? ` · ${new Date(s.closedAt).toLocaleString()}` : ''}
            </span>
          </div>
          {s.closingNotes ? (
            <div className="pos-totals__row">
              <span>{t('sales.closingNotes')}</span>
              <span>{s.closingNotes}</span>
            </div>
          ) : null}
          {s.requiresReview ? <Badge tone="danger">{t('sales.reviewBadge')}</Badge> : null}

          <h3 className="ui-card__title">{t('sales.handoverHistory')}</h3>
          {detail && detail.handovers.length > 0 ? (
            <ul className="pos-handover-list">
              {detail.handovers.map((h) => (
                <li key={h.id}>
                  {h.fromMembershipId} → {h.toMembershipId} ·{' '}
                  {t('sales.handoverVariance', { amount: formatETB(h.variance) })} ·{' '}
                  {new Date(h.createdAt).toLocaleString()}
                  {h.notes ? <div className="muted">{h.notes}</div> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('sales.noHandovers')}</p>
          )}
        </div>
      )}
    </Dialog>
  );
}

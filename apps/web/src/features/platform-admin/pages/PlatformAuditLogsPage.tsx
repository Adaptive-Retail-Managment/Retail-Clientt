import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Pagination,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '../../../components/ui';
import { apiPlatformAuditLogs, type PlatformAuditEvent } from '../api/platform-admin.service';
import '../platform-admin.css';

const PAGE_SIZE = 25;

/** Platform audit trail — platform.* actions recorded server-side. */
export function PlatformAuditLogsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<PlatformAuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [action, setAction] = useState('');
  const [businessId, setBusinessId] = useState('');

  const load = useCallback(
    async (p: number) => {
      setState('loading');
      try {
        const res = await apiPlatformAuditLogs({
          action: action || undefined,
          businessId: businessId || undefined,
          page: p,
          pageSize: PAGE_SIZE,
        });
        setRows(res.data);
        setTotal(res.total);
        setState('ready');
      } catch {
        setState('error');
      }
    },
    [action, businessId],
  );

  useEffect(() => {
    void load(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    void load(1);
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className="platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.audit.title')}</h1>
          <p className="page-header__sub">{t('platform.audit.subtitle')}</p>
        </div>
      </header>

      <form className="platform-filters" onSubmit={applyFilters}>
        <div className="field">
          <label htmlFor="pa-action">{t('platform.audit.col.action')}</label>
          <input
            id="pa-action"
            type="search"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder={t('platform.audit.actionPlaceholder')}
          />
        </div>
        <div className="field">
          <label htmlFor="pa-biz">{t('platform.audit.businessId')}</label>
          <input
            id="pa-biz"
            type="search"
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
            placeholder={t('platform.audit.businessPlaceholder')}
          />
        </div>
        <Button type="submit" variant="primary">
          {t('platform.common.apply')}
        </Button>
      </form>

      {state === 'loading' ? (
        <Spinner />
      ) : state === 'error' ? (
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState title={t('platform.audit.empty')} />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.audit.col.time')}</TH>
                <TH>{t('platform.audit.col.action')}</TH>
                <TH>{t('platform.audit.col.actor')}</TH>
                <TH>{t('platform.audit.col.target')}</TH>
                <TH>{t('platform.audit.col.business')}</TH>
                <TH>{t('platform.audit.col.outcome')}</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((e) => (
                <TR key={e.id}>
                  <TD>{new Date(e.occurredAt).toLocaleString()}</TD>
                  <TD>{e.action}</TD>
                  <TD className="platform-muted">
                    {e.actorUserId ? `${e.actorType} · ${e.actorUserId.slice(0, 8)}…` : e.actorType}
                  </TD>
                  <TD>
                    {e.targetType}
                    {e.targetId ? (
                      <div className="platform-muted">{e.targetId.slice(0, 8)}…</div>
                    ) : null}
                  </TD>
                  <TD>{e.businessName ?? '—'}</TD>
                  <TD>
                    <Badge tone={e.outcome === 'SUCCESS' ? 'success' : 'danger'}>{e.outcome}</Badge>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}
    </main>
  );
}

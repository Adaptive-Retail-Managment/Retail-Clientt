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
import { apiPlatformPayments, type PlatformPaymentRow } from '../api/platform-admin.service';
import { statusTone } from './PlatformOverviewPage';
import '../platform-admin.css';

const PAYMENT_STATUSES = ['PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'] as const;
const PAGE_SIZE = 20;

/** Read-only payment attempt oversight (Chapa/manual providers, ETB). */
export function PlatformPaymentsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<PlatformPaymentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [status, setStatus] = useState('');

  const load = useCallback(
    async (p: number) => {
      setState('loading');
      try {
        const res = await apiPlatformPayments({
          status: status || undefined,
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
    [status],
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
          <h1>{t('platform.payments.title')}</h1>
          <p className="page-header__sub">{t('platform.payments.subtitle')}</p>
        </div>
      </header>

      <form className="platform-filters" onSubmit={applyFilters}>
        <div className="field">
          <label htmlFor="pp-status">{t('platform.users.col.status')}</label>
          <select id="pp-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t('platform.common.all')}</option>
            {PAYMENT_STATUSES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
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
        <EmptyState title={t('platform.payments.empty')} />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>{t('platform.payments.col.txRef')}</TH>
                <TH>{t('platform.businesses.col.name')}</TH>
                <TH>{t('platform.payments.col.plan')}</TH>
                <TH>{t('platform.payments.col.provider')}</TH>
                <TH>{t('platform.payments.col.amount')}</TH>
                <TH>{t('platform.users.col.status')}</TH>
                <TH>{t('platform.payments.col.date')}</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((p) => (
                <TR key={p.id}>
                  <TD>
                    {p.txRef}
                    {p.providerReference ? (
                      <div className="platform-muted">{p.providerReference}</div>
                    ) : null}
                  </TD>
                  <TD>{p.business.name}</TD>
                  <TD>{p.plan.name}</TD>
                  <TD>{p.provider}</TD>
                  <TD>
                    {p.currency} {p.amount}
                  </TD>
                  <TD>
                    <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                    {p.failureReason ? (
                      <div className="platform-muted">{p.failureReason}</div>
                    ) : null}
                  </TD>
                  <TD>{new Date(p.createdAt).toLocaleString()}</TD>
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

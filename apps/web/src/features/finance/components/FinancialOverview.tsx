import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Spinner } from '../../../components/ui';
import { formatETB } from '../../../lib/format';
import { useFinanceAccess } from '../hooks/use-finance';
import type { FinanceOverview } from '../api/finance.types';
import '../finance.css';

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'positive' | 'negative' | 'muted';
}) {
  return (
    <div className="finance-stat ui-card">
      <span className="finance-stat__label">{label}</span>
      <span className={`finance-stat__value${tone ? ` finance-stat__value--${tone}` : ''}`}>
        {value}
      </span>
    </div>
  );
}

/**
 * Dashboard financial overview — revenue, COGS, gross profit, operating
 * expenses, net operating profit and outstanding supplier/salary balances.
 * Visible to reports.view / reports.branch holders; figures come from the
 * same aggregation the Reports pages use.
 */
export function FinancialOverview() {
  const { t } = useTranslation();
  const { service, businessId, canView } = useFinanceAccess();
  const [data, setData] = useState<FinanceOverview | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  useEffect(() => {
    if (!businessId || !canView) {
      setState('idle');
      setData(null);
      return;
    }
    let alive = true;
    setState('loading');
    const from = new Date();
    from.setDate(1);
    service
      .getFinancialOverview(businessId, { from: from.toISOString().slice(0, 10) })
      .then((res) => {
        if (!alive) return;
        setData(res);
        setState('ready');
      })
      .catch(() => {
        if (alive) setState('error');
      });
    return () => {
      alive = false;
    };
  }, [service, businessId, canView]);

  if (!canView || state === 'idle') return null;

  return (
    <section
      className="finance-overview"
      aria-label={t('finance.overview.title' as TranslationKey)}
    >
      {state === 'loading' ? (
        <Spinner label={t('finance.overview.loading' as TranslationKey)} />
      ) : state === 'error' || !data ? (
        <p className="muted">{t('finance.overview.error' as TranslationKey)}</p>
      ) : (
        <>
          <Stat
            label={t('finance.overview.revenue' as TranslationKey)}
            value={formatETB(data.totalRevenue)}
          />
          <Stat
            label={t('finance.overview.cogs' as TranslationKey)}
            value={formatETB(data.cogs)}
            tone="muted"
          />
          <Stat
            label={t('finance.overview.grossProfit' as TranslationKey)}
            value={formatETB(data.grossProfit)}
          />
          <Stat
            label={t('finance.overview.opex' as TranslationKey)}
            value={formatETB(data.operatingExpenses)}
            tone="muted"
          />
          <Stat
            label={t('finance.overview.netProfit' as TranslationKey)}
            value={formatETB(data.netOperatingProfit)}
            tone={data.netOperatingProfit >= 0 ? 'positive' : 'negative'}
          />
          <Stat
            label={t('finance.overview.outstandingSuppliers' as TranslationKey)}
            value={formatETB(data.outstandingSupplierPayments)}
            tone="muted"
          />
          <Stat
            label={t('finance.overview.outstandingSalaries' as TranslationKey)}
            value={formatETB(data.outstandingSalaries)}
            tone="muted"
          />
        </>
      )}
    </section>
  );
}

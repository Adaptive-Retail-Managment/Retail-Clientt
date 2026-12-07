import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge } from '../../../components/ui';
import {
  ReportFilters,
  EMPTY_FILTERS,
  toQuery,
  type ReportFilterState,
} from '../components/ReportFilters';
import { ReportState } from '../components/report-ui';
import { useActivityReport, useReportsService } from '../hooks/use-reports';
import { useReportFilterOptions } from '../hooks/use-report-options';
import { formatDateTime } from '../utils/report-utils';
import type { ActivityKind } from '../api/reports.types';

const KIND_KEY: Record<ActivityKind, TranslationKey> = {
  sale: 'reports.activity.kind.sale',
  return: 'reports.activity.kind.return',
  movement: 'reports.activity.kind.movement',
  stocktake: 'reports.activity.kind.stocktake',
  transfer: 'reports.activity.kind.transfer',
  receiving: 'reports.activity.kind.receiving',
  purchase_order: 'reports.activity.kind.purchase_order',
  reconciliation: 'reports.activity.kind.reconciliation',
};

/** Operational activity feed — merged recent events across all modules. */
export function ActivityReportPage() {
  const { t, locale } = useTranslation();
  const ctx = useReportsService();
  const options = useReportFilterOptions(ctx.businessId, ctx.actor);
  const [filters, setFilters] = useState<ReportFilterState>(() => ({
    ...EMPTY_FILTERS,
    branchId: ctx.branchId ?? undefined,
  }));
  const query = useMemo(() => toQuery(filters), [filters]);
  const report = useActivityReport(ctx.service, ctx.businessId, query);
  const d = report.data;

  return (
    <div className="reports-page">
      <ReportFilters
        value={filters}
        onChange={setFilters}
        options={options}
        show={{ category: false, product: false, supplier: false, status: false }}
        onRefresh={report.refresh}
      />
      {d && d.openExceptions > 0 ? (
        <p className="report-note">
          {t('reports.activity.openExceptions', { count: d.openExceptions })}
        </p>
      ) : null}
      <ReportState
        status={report.status}
        isEmpty={!d || d.entries.length === 0}
        emptyKey="reports.activity.empty"
      >
        {d ? (
          <ul className="report-activity report-activity--page">
            {d.entries.map((e) => (
              <li key={e.id}>
                <Badge tone="neutral">{t(KIND_KEY[e.kind])}</Badge>
                {e.href ? <Link to={e.href}>{e.label}</Link> : <span>{e.label}</span>}
                {e.status ? <Badge tone="info">{e.status.replace(/_/g, ' ')}</Badge> : null}
                <time dateTime={e.at}>{formatDateTime(e.at, locale)}</time>
              </li>
            ))}
          </ul>
        ) : null}
      </ReportState>
      {report.status === 'ready' && d && d.entries.length === 0 ? null : null}
    </div>
  );
}

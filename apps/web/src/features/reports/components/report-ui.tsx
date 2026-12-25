import type { ReactNode } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Badge, Button, EmptyState, Skeleton, Spinner } from '../../../components/ui';
import { formatEtb, formatNumber } from '../utils/report-utils';
import { formatNumber as formatActiveNumber } from '../../../lib/format';

// -- KPI card -----------------------------------------------------------------

export function KpiCard({
  labelKey,
  value,
  hintKey,
  tone = 'default',
}: {
  labelKey: TranslationKey;
  value: string;
  hintKey?: TranslationKey;
  tone?: 'default' | 'good' | 'warn' | 'bad';
}) {
  const { t } = useTranslation();
  return (
    <div className="report-kpi" data-tone={tone === 'default' ? undefined : tone}>
      <span className="report-kpi__label">{t(labelKey)}</span>
      <strong className="report-kpi__value">{value}</strong>
      {hintKey ? <span className="report-kpi__hint">{t(hintKey)}</span> : null}
    </div>
  );
}

// -- Money/number helpers ------------------------------------------------------

export function etb(n: number | null | undefined, locale: string): string {
  return n === null || n === undefined ? '—' : formatEtb(n, locale);
}

export function num(n: number | null | undefined, locale: string): string {
  return n === null || n === undefined ? '—' : formatNumber(n, locale);
}

// -- Section card ---------------------------------------------------------------

export function ReportSection({
  titleKey,
  subtitleKey,
  children,
  actions,
}: {
  titleKey: TranslationKey;
  subtitleKey?: TranslationKey;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="report-section ui-card">
      <header className="report-section__head">
        <div>
          <h2>{t(titleKey)}</h2>
          {subtitleKey ? <p className="report-section__sub">{t(subtitleKey)}</p> : null}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

// -- Async state block ------------------------------------------------------------

export function ReportState({
  status,
  errorKey = 'reports.state.error',
  emptyKey,
  isEmpty,
  children,
}: {
  status: 'idle' | 'loading' | 'ready' | 'error';
  errorKey?: TranslationKey;
  emptyKey?: TranslationKey;
  isEmpty?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (status === 'idle' || status === 'loading') {
    return (
      <div className="report-state" aria-busy="true">
        <Spinner label={t('reports.state.loading')} />
      </div>
    );
  }
  if (status === 'error') {
    return <EmptyState title={t(errorKey)} />;
  }
  if (isEmpty && emptyKey) {
    return <EmptyState title={t(emptyKey)} />;
  }
  return <>{children}</>;
}

export function ReportSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="report-skeleton">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} height="3rem" />
      ))}
    </div>
  );
}

// -- Status pill -------------------------------------------------------------------

const TONES: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  completed: 'success',
  synced: 'success',
  received: 'success',
  approved: 'success',
  done: 'success',
  resolved: 'success',
  pending_sync: 'warning',
  pending_approval: 'warning',
  pending: 'warning',
  partially_received: 'warning',
  in_transit: 'warning',
  in_progress: 'warning',
  requested: 'warning',
  inspected: 'info',
  ordered: 'info',
  open: 'warning',
  rejected: 'danger',
  voided: 'danger',
  cancelled: 'danger',
  draft: 'neutral',
};

export function StatusPill({ status }: { status?: string | null }) {
  const { t } = useTranslation();
  if (!status) return <span className="report-status">—</span>;
  const key = `reports.status.${status}` as TranslationKey;
  return (
    <Badge tone={TONES[status] ?? 'neutral'}>
      {t(key) === key ? status.replace(/_/g, ' ') : t(key)}
    </Badge>
  );
}

// -- CSV export button ---------------------------------------------------------------

export function CsvButton({ onExport, disabled }: { onExport: () => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <Button variant="secondary" onClick={onExport} disabled={disabled}>
      {t('reports.export.csv')}
    </Button>
  );
}

// -- Simple horizontal bar (dependency-free) -------------------------------------------

export function BarRow({
  label,
  value,
  max,
  display,
}: {
  label: string;
  value: number;
  max: number;
  display?: string;
}) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="report-bar">
      <span className="report-bar__label" title={label}>
        {label}
      </span>
      <span className="report-bar__track">
        <span className="report-bar__fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="report-bar__value">{display ?? formatActiveNumber(value)}</span>
    </div>
  );
}

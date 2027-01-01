import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Button } from '../../../components/ui';
import type { ReportDatePreset, ReportQuery } from '../api/reports.types';
import type { FilterOption } from '../hooks/use-report-options';
import { presetRange } from '../utils/report-utils';

export interface ReportFilterState extends ReportQuery {
  preset: ReportDatePreset;
  customFrom?: string;
  customTo?: string;
}

export const EMPTY_FILTERS: ReportFilterState = { preset: 'last30' };

export function toQuery(f: ReportFilterState): ReportQuery {
  const range = presetRange(f.preset, { from: f.customFrom, to: f.customTo });
  return {
    branchId: f.branchId,
    categoryId: f.categoryId,
    productId: f.productId,
    supplierId: f.supplierId,
    status: f.status,
    movementType: f.movementType,
    from: range.from,
    to: range.to,
  };
}

interface Props {
  value: ReportFilterState;
  onChange: (next: ReportFilterState) => void;
  options: {
    branches: FilterOption[];
    categories: FilterOption[];
    products: FilterOption[];
    suppliers: FilterOption[];
  };
  show?: {
    branch?: boolean;
    category?: boolean;
    product?: boolean;
    supplier?: boolean;
    status?: boolean;
    movement?: boolean;
  };
  statusOptions?: { value: string; labelKey: TranslationKey }[];
  movementOptions?: { value: string; labelKey: TranslationKey }[];
  /** Re-fetch the current report without changing filters. */
  onRefresh?: () => void;
}

const PRESETS: ReportDatePreset[] = [
  'today',
  'yesterday',
  'last7',
  'last30',
  'thisMonth',
  'lastMonth',
  'custom',
];

export function ReportFilters({
  value,
  onChange,
  options,
  show = {},
  statusOptions = [],
  movementOptions = [],
  onRefresh,
}: Props) {
  const { t } = useTranslation();
  const set = (patch: Partial<ReportFilterState>) => onChange({ ...value, ...patch });

  return (
    <div
      className="report-filters"
      role="search"
      aria-label={t('reports.filters.label')}
      data-tour="report-filters"
    >
      <label className="report-filters__field field">
        <span className="field__label">{t('reports.filters.preset')}</span>
        <select
          className="field__input field__select"
          value={value.preset}
          onChange={(e) => set({ preset: e.target.value as ReportDatePreset })}
        >
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(`reports.filters.preset.${p}` as TranslationKey)}
            </option>
          ))}
        </select>
      </label>
      {value.preset === 'custom' ? (
        <>
          <label className="report-filters__field field">
            <span className="field__label">{t('reports.filters.from')}</span>
            <input
              className="field__input"
              type="date"
              value={value.customFrom ?? ''}
              onChange={(e) => set({ customFrom: e.target.value })}
            />
          </label>
          <label className="report-filters__field field">
            <span className="field__label">{t('reports.filters.to')}</span>
            <input
              className="field__input"
              type="date"
              value={value.customTo ?? ''}
              onChange={(e) => set({ customTo: e.target.value })}
            />
          </label>
        </>
      ) : null}
      {show.branch !== false ? (
        <label className="report-filters__field field">
          <span className="field__label">{t('reports.filters.branch')}</span>
          <select
            className="field__input field__select"
            value={value.branchId ?? ''}
            onChange={(e) => set({ branchId: e.target.value || undefined })}
          >
            <option value="">{t('reports.filters.allBranches')}</option>
            {options.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {show.category ? (
        <label className="report-filters__field field">
          <span className="field__label">{t('reports.filters.category')}</span>
          <select
            className="field__input field__select"
            value={value.categoryId ?? ''}
            onChange={(e) => set({ categoryId: e.target.value || undefined })}
          >
            <option value="">{t('reports.filters.allCategories')}</option>
            {options.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {show.product ? (
        <label className="report-filters__field field">
          <span className="field__label">{t('reports.filters.product')}</span>
          <select
            className="field__input field__select"
            value={value.productId ?? ''}
            onChange={(e) => set({ productId: e.target.value || undefined })}
          >
            <option value="">{t('reports.filters.allProducts')}</option>
            {options.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {show.supplier ? (
        <label className="report-filters__field field">
          <span className="field__label">{t('reports.filters.supplier')}</span>
          <select
            className="field__input field__select"
            value={value.supplierId ?? ''}
            onChange={(e) => set({ supplierId: e.target.value || undefined })}
          >
            <option value="">{t('reports.filters.allSuppliers')}</option>
            {options.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {show.status && statusOptions.length > 0 ? (
        <label className="report-filters__field field">
          <span className="field__label">{t('reports.filters.status')}</span>
          <select
            className="field__input field__select"
            value={value.status ?? ''}
            onChange={(e) => set({ status: e.target.value || undefined })}
          >
            <option value="">{t('reports.filters.allStatuses')}</option>
            {statusOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.labelKey)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {show.movement && movementOptions.length > 0 ? (
        <label className="report-filters__field field">
          <span className="field__label">{t('reports.filters.movementType')}</span>
          <select
            className="field__input field__select"
            value={value.movementType ?? ''}
            onChange={(e) => set({ movementType: e.target.value || undefined })}
          >
            <option value="">{t('reports.filters.allMovementTypes')}</option>
            {movementOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.labelKey)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="report-filters__actions">
        {onRefresh ? (
          <Button variant="secondary" onClick={onRefresh}>
            {t('reports.filters.refresh')}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => onChange({ ...EMPTY_FILTERS })}>
          {t('reports.filters.clear')}
        </Button>
      </div>
    </div>
  );
}

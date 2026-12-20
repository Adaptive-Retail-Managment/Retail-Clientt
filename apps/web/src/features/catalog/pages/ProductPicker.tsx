import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Card, SearchableSelect, Skeleton, TextField } from '../../../components/ui';
import type {
  ProductCategory,
  ProductTemplateRef,
  ProductTypeOption,
  UnitRef,
} from '../api/catalog.types';

interface ProductPickerProps {
  templates: ProductTemplateRef[];
  categories: ProductCategory[];
  productTypes: ProductTypeOption[];
  units: UnitRef[];
  loading?: boolean;
  onSelect: (template: ProductTemplateRef) => void;
  onCustom: () => void;
}

function humanize(key: string): string {
  return key
    .split(/[-_/]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

interface PickerGroup {
  key: string;
  label: string;
  templates: ProductTemplateRef[];
}

/**
 * First step of product creation: a searchable, browsable product catalog.
 * Templates are grouped by their suggested business category; users can
 * search by name/type/category, filter by product type or category chip,
 * pick a template card, or choose the custom-product path.
 */
export function ProductPicker({
  templates,
  categories,
  productTypes,
  units,
  loading,
  onSelect,
  onCustom,
}: ProductPickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const categoryNameBySlug = useMemo(
    () => new Map(categories.map((c) => [c.slug, c.name])),
    [categories],
  );
  const typeNameByKey = useMemo(
    () => new Map(productTypes.map((p) => [p.key, p.name])),
    [productTypes],
  );
  const unitNameByCode = useMemo(
    () => new Map(units.map((u) => [u.code.toUpperCase(), u.name])),
    [units],
  );

  const groupLabel = (tpl: ProductTemplateRef) =>
    tpl.categoryKey ? (categoryNameBySlug.get(tpl.categoryKey) ?? humanize(tpl.categoryKey)) : '—';

  const groupKey = (tpl: ProductTemplateRef) => tpl.categoryKey ?? '';

  const groups = useMemo<PickerGroup[]>(() => {
    const q = query.trim().toLowerCase();
    const byGroup = new Map<string, PickerGroup>();
    for (const tpl of templates) {
      if (typeFilter && tpl.typeKey !== typeFilter) continue;
      const gk = groupKey(tpl);
      if (categoryFilter && gk !== categoryFilter) continue;
      if (q) {
        const haystack = [
          tpl.name,
          tpl.description ?? '',
          typeNameByKey.get(tpl.typeKey ?? '') ?? '',
          tpl.typeKey ?? '',
          groupLabel(tpl),
          ...Object.values(tpl.attributes ?? {}),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      const label = groupLabel(tpl);
      const group = byGroup.get(gk) ?? { key: gk, label, templates: [] };
      group.templates.push(tpl);
      byGroup.set(gk, group);
    }
    return [...byGroup.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, query, typeFilter, categoryFilter, categoryNameBySlug, typeNameByKey]);

  const allGroups = useMemo<PickerGroup[]>(() => {
    const byGroup = new Map<string, PickerGroup>();
    for (const tpl of templates) {
      const gk = groupKey(tpl);
      const group = byGroup.get(gk) ?? { key: gk, label: groupLabel(tpl), templates: [] };
      group.templates.push(tpl);
      byGroup.set(gk, group);
    }
    return [...byGroup.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, categoryNameBySlug]);

  const typeOptions = useMemo(
    () => [
      { value: '', label: t('catalog.picker.allTypes') },
      ...productTypes.map((p) => ({ value: p.key, label: p.name })),
    ],
    [productTypes, t],
  );

  const totalShown = groups.reduce((n, g) => n + g.templates.length, 0);

  return (
    <Card className="picker-card">
      <div className="picker-hero">
        <h2 className="form-section__title">{t('catalog.picker.title')}</h2>
        <p className="form-section__empty">{t('catalog.picker.subtitle')}</p>
      </div>

      <div className="picker-controls">
        <TextField
          label={t('catalog.quickAdd.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('catalog.picker.searchPlaceholder')}
        />
        <SearchableSelect
          label={t('catalog.picker.filterType')}
          value={typeFilter}
          onChange={setTypeFilter}
          options={typeOptions}
          placeholder={t('catalog.picker.allTypes')}
        />
      </div>

      {allGroups.length > 1 ? (
        <div className="picker-chips" role="group" aria-label={t('catalog.form.category')}>
          <button
            type="button"
            className={`picker-chip${categoryFilter === '' ? ' picker-chip--active' : ''}`}
            onClick={() => setCategoryFilter('')}
          >
            {t('catalog.picker.allCategories')}
          </button>
          {allGroups.map((g) => (
            <button
              key={g.key || 'none'}
              type="button"
              className={`picker-chip${categoryFilter === g.key ? ' picker-chip--active' : ''}`}
              onClick={() => setCategoryFilter(categoryFilter === g.key ? '' : g.key)}
            >
              {g.label}
              <span className="picker-chip__count">{g.templates.length}</span>
            </button>
          ))}
        </div>
      ) : null}

      {loading ? (
        <div className="catalog-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height="4.5rem" />
          ))}
        </div>
      ) : (
        <>
          <div className="catalog-picker">
            <button
              type="button"
              className="catalog-picker__item catalog-picker__item--custom"
              onClick={onCustom}
            >
              <span className="catalog-picker__name">{t('catalog.picker.customTitle')}</span>
              <span className="catalog-picker__meta">{t('catalog.picker.customHint')}</span>
            </button>
            {groups.map((g) =>
              g.templates.map((tpl) => {
                const typeName = tpl.typeKey ? typeNameByKey.get(tpl.typeKey) : undefined;
                const unitName = tpl.unitCode
                  ? unitNameByCode.get(tpl.unitCode.toUpperCase())
                  : undefined;
                const meta = [typeName, unitName ?? tpl.unitCode, g.label]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    className="catalog-picker__item"
                    onClick={() => onSelect(tpl)}
                  >
                    <span className="catalog-picker__name">{tpl.name}</span>
                    {tpl.description ? (
                      <span className="catalog-picker__desc">{tpl.description}</span>
                    ) : null}
                    <span className="catalog-picker__meta">{meta}</span>
                  </button>
                );
              }),
            )}
          </div>
          {totalShown === 0 ? (
            <p className="form-section__empty picker-empty">{t('catalog.picker.noMatch')}</p>
          ) : null}
        </>
      )}
    </Card>
  );
}

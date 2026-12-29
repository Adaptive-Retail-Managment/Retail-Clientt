import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Button, Card, SearchableSelect, Skeleton } from '../../../components/ui';
import type { ProductCategory, ProductTemplateRef, ProductTypeOption } from '../api/catalog.types';

interface ProductPickerProps {
  templates: ProductTemplateRef[];
  categories: ProductCategory[];
  productTypes: ProductTypeOption[];
  loading?: boolean;
  onSelect: (template: ProductTemplateRef) => void;
  onCustom: () => void;
}

/**
 * First step of product creation: a searchable dropdown for template selection.
 * Users can select a template from a dropdown or choose the custom-product path.
 */
export function ProductPicker({
  templates,
  categories,
  productTypes,
  loading,
  onSelect,
  onCustom,
}: ProductPickerProps) {
  const { t } = useTranslation();

  const typeNameByKey = useMemo(
    () => new Map(productTypes.map((p) => [p.key, p.name])),
    [productTypes],
  );
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const filteredTemplates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (categoryFilter && tpl.categoryKey !== categoryFilter) return false;
      if (typeFilter && tpl.typeKey !== typeFilter) return false;
      if (!query) return true;
      const typeName = tpl.typeKey ? typeNameByKey.get(tpl.typeKey) : undefined;
      const searchable = [tpl.name, tpl.description, typeName, tpl.categoryKey]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [templates, search, categoryFilter, typeFilter, typeNameByKey]);

  const categoryOptions = useMemo(
    () =>
      categories
        .filter((category) => category.status === 'active')
        .map((category) => ({ value: category.slug, label: category.name })),
    [categories],
  );

  const typeOptions = useMemo(
    () => productTypes.map((productType) => ({ value: productType.key, label: productType.name })),
    [productTypes],
  );

  return (
    <Card className="picker-card">
      <div className="picker-hero">
        <h2 className="form-section__title">{t('catalog.picker.title')}</h2>
        <p className="form-section__empty">{t('catalog.picker.subtitle')}</p>
      </div>

      <SearchableSelect
        label={t('catalog.picker.filterType')}
        value={typeFilter}
        onChange={setTypeFilter}
        options={typeOptions}
        placeholder={t('catalog.picker.allTypes')}
      />

      {loading ? (
        <div className="catalog-loading">
          <Skeleton height="3rem" />
        </div>
      ) : (
        <>
          <div className="picker-filters">
            <label className="field">
              <span className="field__label">Search products…</span>
              <input
                className="field__input"
                aria-label="Search products…"
                placeholder={t('catalog.picker.searchPlaceholder')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>

          <div className="catalog-picker__categories" role="group" aria-label="Category">
            <Button
              variant={!categoryFilter ? 'primary' : 'secondary'}
              className="btn--sm"
              onClick={() => setCategoryFilter('')}
            >
              {t('catalog.picker.allCategories')}
            </Button>
            {categoryOptions.map((category) => (
              <Button
                key={category.value}
                variant={categoryFilter === category.value ? 'primary' : 'secondary'}
                className="btn--sm"
                onClick={() => setCategoryFilter(category.value)}
              >
                {category.label}
              </Button>
            ))}
          </div>

          <div className="catalog-picker__templates">
            {filteredTemplates.map((tpl) => (
              <Button
                key={tpl.id}
                variant="secondary"
                onClick={() => {
                  onSelect(tpl);
                }}
              >
                {tpl.name}
              </Button>
            ))}
          </div>

          {filteredTemplates.length === 0 ? (
            <p className="form-section__empty">{t('catalog.picker.noMatch')}</p>
          ) : null}

          <Button variant="ghost" onClick={onCustom}>
            {t('catalog.picker.customTitle')}
          </Button>
        </>
      )}
    </Card>
  );
}

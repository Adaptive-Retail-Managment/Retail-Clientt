import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Card, SearchableSelect, Skeleton } from '../../../components/ui';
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

/**
 * First step of product creation: a searchable dropdown for template selection.
 * Users can select a template from a dropdown or choose the custom-product path.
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

  const groupLabel = useMemo(
    () => (tpl: ProductTemplateRef) =>
      tpl.categoryKey
        ? (categoryNameBySlug.get(tpl.categoryKey) ?? humanize(tpl.categoryKey))
        : '—',
    [categoryNameBySlug],
  );

  const templateOptions = useMemo(() => {
    return templates.map((tpl) => {
      const typeName = tpl.typeKey ? typeNameByKey.get(tpl.typeKey) : undefined;
      const unitName = tpl.unitCode ? unitNameByCode.get(tpl.unitCode.toUpperCase()) : undefined;
      const meta = [typeName, unitName ?? tpl.unitCode, groupLabel(tpl)]
        .filter(Boolean)
        .join(' · ');
      return {
        value: tpl.id,
        label: tpl.name,
        hint: tpl.description ? `${tpl.description} - ${meta}` : meta,
      };
    });
  }, [templates, categoryNameBySlug, typeNameByKey, unitNameByCode, groupLabel]);

  const [selectedTemplate, setSelectedTemplate] = useState('');

  const handleTemplateChange = (value: string) => {
    setSelectedTemplate(value);
    if (value === 'custom') {
      onCustom();
    } else {
      const tpl = templates.find((t) => t.id === value);
      if (tpl) {
        onSelect(tpl);
      }
    }
  };

  return (
    <Card className="picker-card">
      <div className="picker-hero">
        <h2 className="form-section__title">{t('catalog.picker.title')}</h2>
        <p className="form-section__empty">{t('catalog.picker.subtitle')}</p>
      </div>

      {loading ? (
        <div className="catalog-loading">
          <Skeleton height="3rem" />
        </div>
      ) : (
        <SearchableSelect
          label={t('catalog.picker.selectTemplate')}
          value={selectedTemplate}
          onChange={handleTemplateChange}
          options={[
            {
              value: 'custom',
              label: t('catalog.picker.customTitle'),
              hint: t('catalog.picker.customHint'),
            },
            ...templateOptions,
          ]}
          placeholder={t('catalog.picker.searchPlaceholder')}
        />
      )}
    </Card>
  );
}

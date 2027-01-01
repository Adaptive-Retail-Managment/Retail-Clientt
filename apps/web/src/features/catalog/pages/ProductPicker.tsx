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
 * First step of product creation: searchable dropdowns for category and template selection.
 * Users can select a category and template from dropdowns or choose the custom-product path.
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
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');

  const filteredTemplates = useMemo(() => {
    return templates.filter((tpl) => {
      if (categoryFilter && tpl.categoryKey !== categoryFilter) return false;
      if (typeFilter && tpl.typeKey !== typeFilter) return false;
      return true;
    });
  }, [templates, categoryFilter, typeFilter]);

  const categoryOptions = useMemo(
    () => [
      { value: '', label: t('catalog.picker.allCategories') },
      ...categories
        .filter((category) => category.status === 'active')
        .map((category) => ({ value: category.slug, label: category.name })),
    ],
    [categories, t],
  );

  const typeOptions = useMemo(
    () => [
      { value: '', label: t('catalog.picker.allTypes') },
      ...productTypes.map((productType) => ({ value: productType.key, label: productType.name })),
    ],
    [productTypes, t],
  );

  const templateOptions = useMemo(
    () =>
      filteredTemplates.map((tpl) => {
        const typeName = tpl.typeKey ? typeNameByKey.get(tpl.typeKey) : undefined;
        const label = typeName ? `${tpl.name} (${typeName})` : tpl.name;
        return { value: tpl.id, label };
      }),
    [filteredTemplates, typeNameByKey],
  );

  const handleTemplateSelect = (templateId: string) => {
    const template = templates.find((t) => t.id === templateId);
    if (template) {
      onSelect(template);
      setSelectedTemplate('');
    }
  };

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
          <SearchableSelect
            label={t('catalog.picker.filterCategory')}
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryOptions}
            placeholder={t('catalog.picker.allCategories')}
          />

          <SearchableSelect
            label={t('catalog.picker.selectTemplate')}
            value={selectedTemplate}
            onChange={handleTemplateSelect}
            options={templateOptions}
            placeholder={t('catalog.picker.selectTemplatePlaceholder')}
          />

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

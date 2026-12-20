import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  SearchableSelect,
  Skeleton,
  TextField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { DemoCatalogError } from '../api/demo-catalog.service';
import { getCatalogService } from '../../../lib/service-factories';
import type { CatalogService } from '../api/catalog.service';
import type {
  AttributeDefRef,
  BrandReference,
  ProductCategory,
  ProductInput,
  ProductTemplateRef,
  ProductType,
  ProductTypeOption,
  ProductVariantInput,
  UnitRef,
} from '../api/catalog.types';
import { useProduct } from '../hooks/use-catalog';
import { suggestSku } from '../api/product-options';
import { ProductPicker } from './ProductPicker';
import '../catalog.css';

/** Attribute keys with a dedicated i18n label under catalog.industry.*. */
const I18N_ATTR_KEYS = new Set([
  'weight',
  'volume',
  'packaging',
  'perishable',
  'storage',
  'size',
  'color',
  'material',
  'gender',
  'clothingType',
  'strength',
  'form',
  'packSize',
  'prescription',
  'skinType',
  'shade',
  'spf',
]);

interface VariantRow {
  id?: string;
  name: string;
  sku: string;
  sellingPrice: string;
  /** Free-form "key=value; key=value" attributes, parsed on submit. */
  attributes: string;
}

interface FormState {
  name: string;
  description: string;
  sku: string;
  categoryId: string;
  brand: string;
  productType: ProductType;
  /** Industry product-type key (shared reference data). */
  productTypeKey: string;
  costPrice: string;
  sellingPrice: string;
  compareAtPrice: string;
  unit: string;
  isPerishable: boolean;
  shelfLifeDays: string;
  reorderLevel: string;
  variants: VariantRow[];
  /** Industry-specific attributes (string values). */
  attributes: Record<string, string>;
}

/** Sentinel option value for "no brand" — maps to an empty brand string. */
const UNBRANDED_BRAND = '__unbranded__';

const EMPTY_FORM: FormState = {
  name: '',
  description: '',
  sku: '',
  categoryId: '',
  brand: '',
  productType: 'standard',
  productTypeKey: '',
  costPrice: '',
  sellingPrice: '',
  compareAtPrice: '',
  unit: 'piece',
  isPerishable: false,
  shelfLifeDays: '',
  reorderLevel: '',
  variants: [],
  attributes: {},
};

function num(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : Number.NaN;
}

function parseAttributes(text: string): Record<string, string> | undefined {
  const attrs: Record<string, string> = {};
  for (const pair of text.split(';')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const key = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (key && value) attrs[key] = value;
  }
  return Object.keys(attrs).length > 0 ? attrs : undefined;
}

function attrsToText(attrs?: Record<string, string>): string {
  if (!attrs) return '';
  return Object.entries(attrs)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

interface ProductFormPageProps {
  service?: CatalogService;
}

/**
 * Product create/edit form — selection-first layout. Templates, categories,
 * brands, units and industry attributes are chosen from searchable dropdowns
 * backed by business data or shared reference vocabularies; every value stays
 * editable. Saving a product never creates stock — a post-save action offers
 * "Receive stock" / "Go to inventory" instead.
 */
export function ProductFormPage({ service = getCatalogService() }: ProductFormPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { productId } = useParams<{ productId: string }>();
  const isEdit = Boolean(productId);
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const { push } = useToast();
  const businessId = workspace.activeBusinessId;

  const canManage = can('catalog.manage');
  const { status, product } = useProduct({ service, businessId, productId });
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [brandRefs, setBrandRefs] = useState<BrandReference[]>([]);
  const [templates, setTemplates] = useState<ProductTemplateRef[]>([]);
  const [productTypes, setProductTypes] = useState<ProductTypeOption[]>([]);
  const [units, setUnits] = useState<UnitRef[]>([]);
  const [attrDefs, setAttrDefs] = useState<AttributeDefRef[]>([]);
  const [refsLoaded, setRefsLoaded] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    const load = <T,>(p: Promise<T[]>, set: (v: T[]) => void) =>
      p.then((v) => {
        if (!cancelled) set(v);
      });
    void Promise.allSettled([
      load(service.listCategories(businessId), setCategories),
      load(service.listBrands(businessId), setBrands),
      load(service.listBrandReferences(businessId), setBrandRefs),
      load(service.listTemplates(businessId), setTemplates),
      load(service.listProductTypes(businessId), setProductTypes),
      load(service.listUnits(businessId), setUnits),
      load(service.listAttributeDefinitions(businessId), setAttrDefs),
    ]).then(() => {
      if (!cancelled) setRefsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [service, businessId]);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  /** Create-mode step: pick a template/custom product first, then details. */
  const [phase, setPhase] = useState<'choose' | 'details'>(isEdit ? 'details' : 'choose');
  /** Set after a successful create — drives the post-save stock CTA. */
  const [created, setCreated] = useState<{
    id: string;
    name: string;
    variantId?: string;
  } | null>(null);
  /** Category name typed into the picker awaiting explicit creation. */
  const [pendingCategory, setPendingCategory] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  /** Template category hint awaiting the async category list to resolve. */
  const [pendingCategoryHint, setPendingCategoryHint] = useState<string | null>(null);

  const categoryOptions = useMemo(
    () =>
      categories.filter((c) => c.status === 'active').map((c) => ({ value: c.id, label: c.name })),
    [categories],
  );

  /**
   * Brand picker: explicit "Unbranded" first, then shared industry brand
   * references (popular first, origin shown when known), then the
   * business's own custom brands that aren't already covered. Picking any
   * name materializes/reuses a business-owned Brand row via createBrand.
   */
  const brandOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { value: string; label: string }[] = [
      { value: UNBRANDED_BRAND, label: t('catalog.form.unbranded') },
    ];
    const push = (name: string, label: string) => {
      const k = name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        opts.push({ value: name, label });
      }
    };
    for (const r of [...brandRefs].sort((a, b) =>
      a.isPopular === b.isPopular ? a.name.localeCompare(b.name) : a.isPopular ? -1 : 1,
    )) {
      push(r.name, r.countryOfOrigin ? `${r.name} — ${r.countryOfOrigin}` : r.name);
    }
    for (const b of brands) push(b, b);
    return opts;
  }, [brands, brandRefs, t]);

  const unitOptions = useMemo(() => units.map((u) => ({ value: u.code, label: u.name })), [units]);

  const productTypeOptions = useMemo(
    () => productTypes.map((pt) => ({ value: pt.key, label: pt.name })),
    [productTypes],
  );

  const applyTemplate = (tplId: string) => {
    if (!tplId) return;
    const tpl = templates.find((x) => x.id === tplId);
    if (!tpl) return;
    setForm((f) => {
      // Suggest the seeded category matching the template's categoryKey.
      const match = categories.find((c) => c.status === 'active' && c.slug === tpl.categoryKey);
      return {
        ...f,
        name: tpl.name,
        description: tpl.description ?? f.description,
        categoryId: match?.id ?? f.categoryId,
        unit: tpl.unitCode ?? f.unit,
        productType: tpl.productType,
        productTypeKey: tpl.typeKey ?? f.productTypeKey,
        sku: f.sku.trim() ? f.sku : suggestSku(tpl.name),
        attributes: { ...f.attributes, ...(tpl.attributes ?? {}) },
      };
    });
    // If categories haven't loaded yet, retry the slug match once they
    // arrive — but never override a category the user already picked.
    setPendingCategoryHint(tpl.categoryKey ?? null);
  };

  useEffect(() => {
    if (!pendingCategoryHint || categories.length === 0) return;
    const hint = pendingCategoryHint;
    const match = categories.find((c) => c.status === 'active' && c.slug === hint);
    if (match) {
      setForm((f) => (f.categoryId ? f : { ...f, categoryId: match.id }));
    }
    setPendingCategoryHint(null);
  }, [categories, pendingCategoryHint]);

  const selectTemplate = (tpl: ProductTemplateRef) => {
    applyTemplate(tpl.id);
    setPhase('details');
  };

  const startCustomProduct = () => {
    setPendingCategoryHint(null);
    setForm((f) => ({
      ...EMPTY_FORM,
      sku: f.sku.trim() ? f.sku : suggestSku(f.name || 'product'),
    }));
    setErrors({});
    setPhase('details');
  };

  useEffect(() => {
    if (isEdit && product && !hydrated) {
      setForm({
        name: product.name,
        description: product.description ?? '',
        sku: product.sku,
        categoryId: product.categoryId ?? '',
        brand: product.brand ?? '',
        productType: product.productType,
        productTypeKey: product.productTypeKey ?? '',
        costPrice: String(product.costPrice),
        sellingPrice: String(product.sellingPrice),
        compareAtPrice: product.compareAtPrice !== undefined ? String(product.compareAtPrice) : '',
        unit: product.unit,
        isPerishable: product.isPerishable ?? false,
        shelfLifeDays: product.shelfLifeDays !== undefined ? String(product.shelfLifeDays) : '',
        reorderLevel: product.reorderLevel !== undefined ? String(product.reorderLevel) : '',
        variants: product.variants.map((v) => ({
          id: v.id,
          name: v.name,
          sku: v.sku,
          sellingPrice: v.sellingPrice !== undefined ? String(v.sellingPrice) : '',
          attributes: attrsToText(v.attributes),
        })),
        attributes: Object.fromEntries(
          Object.entries(product.attributes ?? {}).filter(
            (e): e is [string, string] => typeof e[1] === 'string',
          ),
        ),
      });
      setHydrated(true);
    }
  }, [isEdit, product, hydrated]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const setAttribute = (key: string, value: string) =>
    setForm((f) => ({
      ...f,
      attributes: value ? { ...f.attributes, [key]: value } : omitKey(f.attributes, key),
    }));

  const updateVariant = (index: number, patch: Partial<VariantRow>) =>
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)),
    }));

  const input: ProductInput | null = useMemo(() => {
    const cost = num(form.costPrice);
    const sell = num(form.sellingPrice);
    const compare = num(form.compareAtPrice);
    const shelf = num(form.shelfLifeDays);
    const reorder = num(form.reorderLevel);
    if ([cost, sell, compare, shelf, reorder].some((n) => n !== undefined && Number.isNaN(n))) {
      return null;
    }
    const variants: ProductVariantInput[] = form.variants
      .filter((v) => v.name.trim() || v.sku.trim())
      .map((v) => ({
        id: v.id,
        sku: v.sku.trim(),
        name: v.name.trim(),
        sellingPrice: num(v.sellingPrice),
        attributes: parseAttributes(v.attributes),
      }));
    return {
      name: form.name,
      description: form.description || undefined,
      sku: form.sku,
      categoryId: form.categoryId || undefined,
      brand: form.brand || undefined,
      productType: form.productType,
      productTypeKey: form.productTypeKey || undefined,
      costPrice: cost ?? 0,
      sellingPrice: sell ?? 0,
      compareAtPrice: compare,
      unit: form.unit || 'piece',
      isPerishable: form.isPerishable || undefined,
      shelfLifeDays: shelf,
      reorderLevel: reorder,
      attributes: Object.keys(form.attributes).length > 0 ? form.attributes : undefined,
      variants,
    };
  }, [form]);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = t('catalog.form.required');
    if (!form.sku.trim()) next.sku = t('catalog.form.required');
    const prices = [form.costPrice, form.sellingPrice, form.compareAtPrice];
    if (prices.some((v) => v.trim() !== '' && Number(v) < 0)) {
      next.prices = t('catalog.form.negativePrice');
    }
    if (
      form.variants.some(
        (v) => (v.name.trim() || v.sku.trim()) && (!v.name.trim() || !v.sku.trim()),
      )
    ) {
      next.variants = t('catalog.form.variantRequired');
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const confirmNewCategory = async () => {
    const name = pendingCategory.trim();
    if (!name || !businessId || creatingCategory) return;
    setCreatingCategory(true);
    try {
      const cat = await service.createCategory(businessId, { name });
      setCategories((prev) => [...prev, cat]);
      set('categoryId', cat.id);
      setPendingCategory('');
    } catch {
      push(t('catalog.toast.error'), 'error');
    } finally {
      setCreatingCategory(false);
    }
  };

  const save = async () => {
    if (!input || !validate() || !businessId) return;
    setSaving(true);
    try {
      if (isEdit && productId) {
        const saved = await service.updateProduct(businessId, productId, input);
        push(t('catalog.toast.updated', { name: saved.name }), 'success');
        navigate(`/app/products/${saved.id}`);
      } else {
        const saved = await service.createProduct(businessId, input);
        push(t('catalog.toast.created', { name: saved.name }), 'success');
        // Stock stays a separate operation — offer the next step instead of
        // silently navigating away. The default (first) variant carries the
        // product-level stock, so it is the receiving preselection.
        setCreated({
          id: saved.id,
          name: saved.name,
          variantId: saved.variants[0]?.id,
        });
      }
    } catch (error) {
      if (error instanceof DemoCatalogError && error.code === 'DUPLICATE_SKU') {
        setErrors({ sku: t('catalog.form.duplicateSku') });
      } else {
        push(t('catalog.toast.error'), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!canManage) {
    return (
      <EmptyState
        title={t('catalog.form.noPermission')}
        description={t('catalog.form.noPermissionBody')}
      />
    );
  }

  if (isEdit && status === 'loading') {
    return (
      <div className="catalog-form">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height="10rem" />
        ))}
      </div>
    );
  }

  if (isEdit && (status === 'error' || !product)) {
    return (
      <EmptyState
        title={t('catalog.form.notFound')}
        action={
          <Button variant="secondary" onClick={() => navigate('/app/products')}>
            {t('catalog.form.backToList')}
          </Button>
        }
      />
    );
  }

  if (created) {
    return (
      <div className="catalog-form">
        <Card>
          <h1 className="form-section__title">{t('catalog.form.savedTitle')}</h1>
          <p className="form-section__empty">
            {t('catalog.form.savedBody', { name: created.name })}
          </p>
          <div className="catalog-form__actions">
            <Button
              variant="primary"
              onClick={() =>
                navigate(
                  `/app/inventory/receiving?productId=${created.id}${
                    created.variantId ? `&variantId=${created.variantId}` : ''
                  }`,
                )
              }
            >
              {t('catalog.form.receiveStock')}
            </Button>
            <Button variant="secondary" onClick={() => navigate('/app/inventory/stock')}>
              {t('catalog.form.goToInventory')}
            </Button>
            <Button variant="secondary" onClick={() => navigate(`/app/products/${created.id}`)}>
              {t('catalog.form.viewProduct')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setCreated(null);
                setForm(EMPTY_FORM);
                setPhase('choose');
              }}
            >
              {t('catalog.form.addAnother')}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  /** Custom brand values are persisted as business-scoped Brand rows. */
  const onBrandPick = (v: string) => {
    const name = v === UNBRANDED_BRAND ? '' : v;
    set('brand', name);
    if (!name || !businessId || brands.some((b) => b.toLowerCase() === name.toLowerCase())) return;
    void service
      .createBrand(businessId, name)
      .then((created) => {
        setBrands((prev) =>
          prev.some((b) => b.toLowerCase() === created.toLowerCase()) ? prev : [...prev, created],
        );
      })
      .catch(() => {});
  };

  const onCategoryPick = (v: string) => {
    // Values are category IDs; anything else typed by the user is treated as
    // a request to create a new category (confirmed explicitly below).
    if (categories.some((c) => c.id === v)) {
      set('categoryId', v);
      setPendingCategory('');
    } else {
      setPendingCategory(v);
    }
  };

  return (
    <div className="catalog-form">
      <header className="page-header">
        <div>
          <h1>{isEdit ? t('catalog.form.editTitle') : t('catalog.form.createTitle')}</h1>
          <p className="page-header__sub">
            {isEdit ? product?.name : t('catalog.form.createSubtitle')}
          </p>
        </div>
        <div className="page-header__actions">
          <Button variant="secondary" onClick={() => navigate('/app/products')}>
            {t('catalog.form.cancel')}
          </Button>
          {phase === 'details' ? (
            <Button variant="primary" loading={saving} disabled={!input} onClick={save}>
              {isEdit ? t('catalog.form.save') : t('catalog.form.create')}
            </Button>
          ) : null}
        </div>
      </header>

      {phase === 'choose' ? (
        <ProductPicker
          templates={templates}
          categories={categories}
          productTypes={productTypes}
          units={units}
          loading={!refsLoaded}
          onSelect={selectTemplate}
          onCustom={startCustomProduct}
        />
      ) : null}

      {phase === 'details' && !isEdit ? (
        <div className="catalog-form__actions">
          <Button variant="ghost" className="btn--sm" onClick={() => setPhase('choose')}>
            {t('catalog.picker.changeProduct')}
          </Button>
        </div>
      ) : null}

      {phase === 'details' ? (
        <>
          {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}

          <Card>
            <h2 className="form-section__title">{t('catalog.form.sectionBasic')}</h2>
            <div className="form-grid">
              <TextField
                label={t('catalog.form.name')}
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                error={errors.name}
                required
              />
              <SearchableSelect
                label={t('catalog.form.category')}
                value={form.categoryId}
                onChange={onCategoryPick}
                options={categoryOptions}
                allowCustom
                customLabel={(q) => t('catalog.form.newCategory', { name: q })}
                placeholder={t('catalog.filters.allCategories')}
              />
              {pendingCategory ? (
                <div className="catalog-form__pending">
                  <span>{t('catalog.form.newCategoryConfirm', { name: pendingCategory })}</span>
                  <Button
                    variant="secondary"
                    className="btn--sm"
                    loading={creatingCategory}
                    onClick={confirmNewCategory}
                  >
                    {t('catalog.form.createCategory')}
                  </Button>
                  <Button
                    variant="ghost"
                    className="btn--sm"
                    onClick={() => setPendingCategory('')}
                  >
                    {t('catalog.form.cancel')}
                  </Button>
                </div>
              ) : null}
              <SearchableSelect
                label={t('catalog.form.brand')}
                value={form.brand}
                onChange={onBrandPick}
                options={brandOptions}
                allowCustom
                customLabel={(q) => t('catalog.form.useValue', { value: q })}
                placeholder={t('catalog.form.brandPlaceholder')}
              />
              <SearchableSelect
                label={t('catalog.form.productType')}
                value={form.productTypeKey}
                onChange={(v) => set('productTypeKey', v)}
                options={productTypeOptions}
                placeholder={t('catalog.form.productTypePlaceholder')}
              />
              <SearchableSelect
                label={t('catalog.form.unit')}
                value={form.unit}
                onChange={(v) => set('unit', v)}
                options={unitOptions}
                allowCustom
                customLabel={(q) => t('catalog.form.useValue', { value: q })}
                hint={t('catalog.form.unitHint')}
              />
            </div>
            <TextField
              label={t('catalog.form.description')}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Card>

          <Card>
            <h2 className="form-section__title">{t('catalog.form.sectionIdentification')}</h2>
            <div className="form-grid">
              <div className="field">
                <TextField
                  label={t('catalog.form.sku')}
                  value={form.sku}
                  onChange={(e) => set('sku', e.target.value)}
                  error={errors.sku}
                  hint={t('catalog.form.skuHint')}
                  required
                />
                <Button
                  variant="ghost"
                  className="btn--sm"
                  onClick={() => set('sku', suggestSku(form.name || 'product'))}
                >
                  {t('catalog.form.suggestSku')}
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="form-section__title">{t('catalog.form.sectionPricing')}</h2>
            {errors.prices ? <Alert tone="danger">{errors.prices}</Alert> : null}
            <div className="form-grid">
              <TextField
                label={t('catalog.form.costPrice')}
                type="number"
                min="0"
                step="0.01"
                value={form.costPrice}
                onChange={(e) => set('costPrice', e.target.value)}
              />
              <TextField
                label={t('catalog.form.sellingPrice')}
                type="number"
                min="0"
                step="0.01"
                value={form.sellingPrice}
                onChange={(e) => set('sellingPrice', e.target.value)}
                required
              />
              <TextField
                label={t('catalog.form.compareAtPrice')}
                type="number"
                min="0"
                step="0.01"
                value={form.compareAtPrice}
                onChange={(e) => set('compareAtPrice', e.target.value)}
                hint={t('catalog.form.compareAtHint')}
              />
              <div className="field">
                <span className="field__label">{t('catalog.form.currency')}</span>
                <span className="field__static">ETB</span>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="form-section__title">{t('catalog.form.sectionInventory')}</h2>
            <p className="form-section__empty">{t('catalog.form.noStockNote')}</p>
            <div className="form-grid">
              <label className="field field--checkbox">
                <input
                  type="checkbox"
                  checked={form.isPerishable}
                  onChange={(e) => set('isPerishable', e.target.checked)}
                />
                <span>{t('catalog.form.perishable')}</span>
              </label>
              <TextField
                label={t('catalog.form.shelfLife')}
                type="number"
                min="0"
                value={form.shelfLifeDays}
                onChange={(e) => set('shelfLifeDays', e.target.value)}
                hint={t('catalog.form.shelfLifeHint')}
              />
              <TextField
                label={t('catalog.form.reorderLevel')}
                type="number"
                min="0"
                value={form.reorderLevel}
                onChange={(e) => set('reorderLevel', e.target.value)}
                hint={t('catalog.form.reorderHint')}
              />
            </div>
          </Card>

          <Card>
            <h2 className="form-section__title">{t('catalog.industry.title')}</h2>
            {attrDefs.length === 0 ? (
              <p className="form-section__empty">{t('catalog.form.noAttributes')}</p>
            ) : (
              <div className="form-grid">
                {attrDefs.map((def) => {
                  const label = I18N_ATTR_KEYS.has(def.key)
                    ? t(`catalog.industry.${def.key}` as Parameters<typeof t>[0])
                    : def.label;
                  const isSelect =
                    (def.dataType === 'SELECT' || def.dataType === 'MULTI_SELECT') &&
                    (def.options?.length ?? 0) > 0;
                  if (isSelect) {
                    return (
                      <SearchableSelect
                        key={def.key}
                        label={label}
                        value={form.attributes[def.key] ?? ''}
                        onChange={(v) => setAttribute(def.key, v)}
                        options={def.options!.map((o) => ({ value: o.value, label: o.label }))}
                        allowCustom
                        customLabel={(q) => t('catalog.form.useValue', { value: q })}
                      />
                    );
                  }
                  return (
                    <TextField
                      key={def.key}
                      label={label}
                      value={form.attributes[def.key] ?? ''}
                      onChange={(e) => setAttribute(def.key, e.target.value)}
                    />
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <div className="form-section__header">
              <h2 className="form-section__title">{t('catalog.form.sectionVariants')}</h2>
              <Button
                variant="secondary"
                className="btn--sm"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    variants: [
                      ...f.variants,
                      { name: '', sku: '', sellingPrice: '', attributes: '' },
                    ],
                  }))
                }
              >
                {t('catalog.form.addVariant')}
              </Button>
            </div>
            {errors.variants ? <Alert tone="danger">{errors.variants}</Alert> : null}
            {form.variants.length === 0 ? (
              <p className="form-section__empty">{t('catalog.form.noVariants')}</p>
            ) : (
              <div className="variant-editor">
                {form.variants.map((v, i) => (
                  <div key={v.id ?? i} className="variant-editor__row">
                    <TextField
                      label={t('catalog.form.variantName')}
                      value={v.name}
                      onChange={(e) => updateVariant(i, { name: e.target.value })}
                    />
                    <TextField
                      label={t('catalog.form.variantSku')}
                      value={v.sku}
                      onChange={(e) => updateVariant(i, { sku: e.target.value })}
                    />
                    <TextField
                      label={t('catalog.form.variantPrice')}
                      type="number"
                      min="0"
                      step="0.01"
                      value={v.sellingPrice}
                      onChange={(e) => updateVariant(i, { sellingPrice: e.target.value })}
                    />
                    <TextField
                      label={t('catalog.form.variantAttrs')}
                      value={v.attributes}
                      onChange={(e) => updateVariant(i, { attributes: e.target.value })}
                      hint={t('catalog.form.variantAttrsHint')}
                    />
                    <Button
                      variant="ghost"
                      className="btn--sm"
                      onClick={() =>
                        setForm((f) => ({ ...f, variants: f.variants.filter((_, j) => j !== i) }))
                      }
                    >
                      {t('catalog.form.removeVariant')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

function omitKey<T extends Record<string, string>>(obj: T, key: string): T {
  if (!(key in obj)) return obj;
  const next = { ...obj };
  delete next[key];
  return next;
}

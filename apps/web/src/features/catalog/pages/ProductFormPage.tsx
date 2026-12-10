import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Button,
  Card,
  EmptyState,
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
  ProductCategory,
  ProductInput,
  ProductType,
  ProductVariantInput,
} from '../api/catalog.types';
import { useProduct } from '../hooks/use-catalog';
import '../catalog.css';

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
  barcode: string;
  categoryId: string;
  brand: string;
  productType: ProductType;
  costPrice: string;
  sellingPrice: string;
  compareAtPrice: string;
  unit: string;
  isPerishable: boolean;
  shelfLifeDays: string;
  reorderLevel: string;
  variants: VariantRow[];
}

const EMPTY_FORM: FormState = {
  name: '',
  description: '',
  sku: '',
  barcode: '',
  categoryId: '',
  brand: '',
  productType: 'standard',
  costPrice: '',
  sellingPrice: '',
  compareAtPrice: '',
  unit: 'piece',
  isPerishable: false,
  shelfLifeDays: '',
  reorderLevel: '',
  variants: [],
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
 * Product create/edit form — multi-section layout (basic info, pricing,
 * inventory attributes, variants). Saves through CatalogService only.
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

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void service.listCategories(businessId).then((cats) => {
      if (!cancelled) setCategories(cats);
    });
    return () => {
      cancelled = true;
    };
  }, [service, businessId]);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (isEdit && product && !hydrated) {
      setForm({
        name: product.name,
        description: product.description ?? '',
        sku: product.sku,
        barcode: product.barcode ?? '',
        categoryId: product.categoryId ?? '',
        brand: product.brand ?? '',
        productType: product.productType,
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
      });
      setHydrated(true);
    }
  }, [isEdit, product, hydrated]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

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
      barcode: form.barcode || undefined,
      categoryId: form.categoryId || undefined,
      brand: form.brand || undefined,
      productType: form.productType,
      costPrice: cost ?? 0,
      sellingPrice: sell ?? 0,
      compareAtPrice: compare,
      unit: form.unit || 'piece',
      isPerishable: form.isPerishable || undefined,
      shelfLifeDays: shelf,
      reorderLevel: reorder,
      variants,
    };
  }, [form]);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = t('catalog.form.required');
    if (!form.sku.trim()) next.sku = t('catalog.form.required');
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
        navigate(`/app/products/${saved.id}`);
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
          <Button variant="primary" loading={saving} disabled={!input} onClick={save}>
            {isEdit ? t('catalog.form.save') : t('catalog.form.create')}
          </Button>
        </div>
      </header>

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
          <TextField
            label={t('catalog.form.sku')}
            value={form.sku}
            onChange={(e) => set('sku', e.target.value)}
            error={errors.sku}
            hint={t('catalog.form.skuHint')}
            required
          />
          <TextField
            label={t('catalog.form.barcode')}
            value={form.barcode}
            onChange={(e) => set('barcode', e.target.value)}
          />
          <label className="field">
            <span className="field__label">{t('catalog.form.category')}</span>
            <select
              className="field__input"
              value={form.categoryId}
              onChange={(e) => set('categoryId', e.target.value)}
            >
              <option value="">{t('catalog.filters.allCategories')}</option>
              {categories
                .filter((c) => c.status === 'active')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <TextField
            label={t('catalog.form.brand')}
            value={form.brand}
            onChange={(e) => set('brand', e.target.value)}
          />
          <label className="field">
            <span className="field__label">{t('catalog.form.productType')}</span>
            <select
              className="field__input"
              value={form.productType}
              onChange={(e) => set('productType', e.target.value as ProductType)}
            >
              <option value="standard">{t('catalog.type.standard')}</option>
              <option value="variant">{t('catalog.type.variant')}</option>
              <option value="service">{t('catalog.type.service')}</option>
              <option value="bundle">{t('catalog.type.bundle')}</option>
            </select>
          </label>
          <TextField
            label={t('catalog.form.unit')}
            value={form.unit}
            onChange={(e) => set('unit', e.target.value)}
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
        <h2 className="form-section__title">{t('catalog.form.sectionPricing')}</h2>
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
        <div className="form-section__header">
          <h2 className="form-section__title">{t('catalog.form.sectionVariants')}</h2>
          <Button
            variant="secondary"
            className="btn--sm"
            onClick={() =>
              setForm((f) => ({
                ...f,
                variants: [...f.variants, { name: '', sku: '', sellingPrice: '', attributes: '' }],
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
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  SearchableMultiSelect,
  SearchableSelect,
  Skeleton,
  TextField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { DemoCatalogError } from '../api/demo-catalog.service';
import { getBusinessContextService, getCatalogService } from '../../../lib/service-factories';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import { useCatalogT } from '../lib/catalog-i18n';
import { groceryFieldVisible, groceryVariantAxis, legacyPerishable } from '../api/grocery-form';
import { fashionFieldVisible, fashionVariantAxis } from '../api/fashion-form';
import { pharmacyFieldVisible, pharmacyVariantAxis } from '../api/pharmacy-form';
import { cosmeticsFieldVisible, cosmeticsVariantAxis } from '../api/cosmetics-form';
import { isBrandRelevantToIndustry } from '../api/brand-reference';
import type { CatalogService } from '../api/catalog.service';
import type {
  AttributeDefRef,
  BrandReference,
  ProductCategory,
  ProductInput,
  ProductStatus,
  ProductTemplateRef,
  ProductType,
  ProductTypeOption,
  ProductVariantInput,
  UnitRef,
} from '../api/catalog.types';
import { useProduct } from '../hooks/use-catalog';
import { ATTRIBUTE_LABELS, suggestSku, VARIANT_AXIS_KEYS_BY_TYPE } from '../api/product-options';
import type { IndustryProductSeed } from '../api/industry-products';
import { ProductPicker } from './ProductPicker';
import { ContextualHelp } from '../../help/components/ContextualHelp';
import { validateRequiredString, validateSku, validateNumber } from '../../../lib/validation';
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
  'fit',
  'style',
  'season',
  'shoeSize',
  'activeIngredient',
  'route',
  'hairType',
  'finish',
  'fragranceType',
  'intendedUse',
]);

interface VariantRow {
  id?: string;
  name: string;
  /** Auto-generated from variant name and product name */
  sku: string;
  sellingPrice: string;
  costPrice: string;
  /** Initial stock quantity for this variant */
  initialStock: string;
  /** 'archived' rows stay on the product but are not sellable. */
  status: ProductStatus;
  /** Free-form "key=value; key=value" attributes, parsed on submit. */
  attributes: string;
}

function newVariantRow(patch?: Partial<VariantRow>): VariantRow {
  return {
    name: '',
    sku: '',
    sellingPrice: '',
    costPrice: '',
    initialStock: '',
    status: 'active',
    attributes: '',
    ...patch,
  };
}

interface FormState {
  name: string;
  description: string;
  sku: string; // Auto-generated, read-only in UI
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
  /** Initial stock quantity for the product (only used in create mode) */
  initialStock: string;
  variants: VariantRow[];
  /** Industry-specific attributes (string values). */
  attributes: Record<string, string>;
  /** Product image file (optional) */
  imageFile?: File;
}

/** Sentinel option value for "no brand" — maps to an empty brand string. */
const UNBRANDED_BRAND = '__unbranded__';

// Helper to generate initial empty form
function createEmptyForm(): FormState {
  return {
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
    initialStock: '',
    variants: [],
    attributes: {},
  };
}

const EMPTY_FORM = createEmptyForm();

/** Safety cap for axis-combination generation. */
const MAX_GENERATED_VARIANTS = 200;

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

/**
 * MULTI_SELECT attribute values persist as a comma-separated string in the
 * existing string attribute map. Custom entries cannot contain commas (the
 * multi-select strips them), so splitting on ',' round-trips safely.
 */
function splitAttrValues(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

interface ProductFormPageProps {
  service?: CatalogService;
  /** Optional callback for modal mode - called when form should close */
  onClose?: () => void;
}

/**
 * Form phases: quick-start (template picker optional), then 3-step wizard.
 */
type FormPhase = 'quick-start' | 'step-1' | 'step-2' | 'step-3' | 'review';

/**
 * Product create/edit form — redesigned 3-step industry-aware workflow.
 *
 * Step 1: Product Information (name, category, product type, brand, description)
 * Step 2: Variants, Pricing & Stock (variants toggle, pricing, opening stock)
 * Step 3: Review & Save (summary, save actions)
 *
 * The template picker is an optional Quick Start before Step 1.
 * Stock creation remains in the receiving workflow - the form only captures
 * initial quantity for the receiving page.
 */
export function ProductFormPage({ service = getCatalogService(), onClose }: ProductFormPageProps) {
  const { t } = useTranslation();
  const catT = useCatalogT();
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
  const [productRefs, setProductRefs] = useState<IndustryProductSeed[]>([]);
  const [refsLoaded, setRefsLoaded] = useState(false);
  /** Business industry — scopes translated catalogue labels. */
  const [industry, setIndustry] = useState<IndustryId>('grocery');

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void getBusinessContextService()
      .getContext(businessId)
      .then((p) => {
        if (!cancelled) setIndustry(p.industry);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [businessId]);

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
      load(service.listProductReferences(businessId), setProductRefs),
    ]).then(() => {
      if (!cancelled) setRefsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [service, businessId]);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [variantsEnabled, setVariantsEnabled] = useState(false);
  /** Value picks per variant axis, used by the combination generator. */
  const [axisPicks, setAxisPicks] = useState<Record<string, string[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  /** Form phase: quick-start picker or wizard steps. */
  const [phase, setPhase] = useState<FormPhase>(isEdit ? 'step-1' : 'quick-start');
  /** For "Save and add another" - retain category and product type if user chooses. */
  const [retainContext, setRetainContext] = useState(false);
  /** Category name typed into the picker awaiting explicit creation. */
  const [pendingCategory, setPendingCategory] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  /** Template category hint awaiting the async category list to resolve. */
  const [pendingCategoryHint, setPendingCategoryHint] = useState<string | null>(null);
  /** Whether "More Details" section is expanded. */
  const [moreDetailsExpanded, setMoreDetailsExpanded] = useState(false);

  const categoryOptions = useMemo(
    () =>
      categories.filter((c) => c.status === 'active').map((c) => ({ value: c.id, label: c.name })),
    [categories],
  );

  /**
   * Brand picker: explicit "Unbranded" first, then shared industry brand
   * references (popular first, origin shown when known), then the
   * business's own custom brands that aren't already covered.
   */
  const brandOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { value: string; label: string }[] = [
      { value: UNBRANDED_BRAND, label: t('catalog.form.unbranded') },
    ];
    const push = (name: string, label: string) => {
      const k = name.toLowerCase();
      if (!isBrandRelevantToIndustry(name, industry)) return;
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
    // Keep an existing product's brand visible even if it is outside the current industry.
    if (form.brand && !seen.has(form.brand.toLowerCase())) {
      opts.push({ value: form.brand, label: form.brand });
    }
    return opts;
  }, [brands, brandRefs, industry, form.brand, t]);

  const unitOptions = useMemo(
    () => units.map((u) => ({ value: u.code, label: catT.unit(u.code, u.name) })),
    [units, catT],
  );

  const productTypeOptions = useMemo(
    () => productTypes.map((pt) => ({ value: pt.key, label: catT.productType(pt.key, pt.name) })),
    [productTypes, catT],
  );

  const productRefOptions = useMemo(
    () => productRefs.map((p) => ({ value: p.name, label: p.name })),
    [productRefs],
  );

  /**
   * Attribute fields scoped by the selected industry product type (defs
   * without productTypeKeys apply to every type). Filtering only affects
   * which inputs render — values for hidden definitions stay in
   * form.attributes and are still submitted, so nothing is silently lost.
   */
  const visibleAttrDefs = useMemo(
    () =>
      attrDefs.filter(
        (def) =>
          (industry !== 'fashion' || fashionFieldVisible(form.productTypeKey, def.key)) &&
          (industry !== 'cosmetics' || cosmeticsFieldVisible(form.productTypeKey, def.key)) &&
          (industry !== 'pharmacy' || pharmacyFieldVisible(form.productTypeKey, def.key)) &&
          (industry !== 'grocery' || groceryFieldVisible(form.productTypeKey, def.key)) &&
          (!form.productTypeKey ||
            !def.productTypeKeys?.length ||
            def.productTypeKeys.includes(form.productTypeKey)),
      ),
    [attrDefs, form.productTypeKey, industry],
  );

  /**
   * Variant axes: defs flagged `isVariantAxis` plus the recommended axes for
   * the selected industry product type.
   */
  const variantAxes = useMemo(() => {
    const flagged = visibleAttrDefs.filter((d) => d.isVariantAxis).map((d) => d.key);
    const recommended = form.productTypeKey
      ? (VARIANT_AXIS_KEYS_BY_TYPE[form.productTypeKey] ?? [])
      : [];
    const keys = [...new Set([...flagged, ...recommended])].filter((key) =>
      industry === 'fashion'
        ? fashionVariantAxis(form.productTypeKey, key)
        : industry === 'grocery'
          ? Boolean(form.productTypeKey) &&
            groceryVariantAxis(key) &&
            groceryFieldVisible(form.productTypeKey, key)
          : industry === 'pharmacy'
            ? Boolean(form.productTypeKey) && pharmacyVariantAxis(key)
            : industry !== 'cosmetics' ||
              (Boolean(form.productTypeKey) &&
                cosmeticsVariantAxis(key) &&
                cosmeticsFieldVisible(form.productTypeKey, key)),
    );
    return keys.map((key) => {
      const def = attrDefs.find((d) => d.key === key);
      const options =
        def?.options && def.options.length > 0
          ? def.options.map((o) => ({
              value: o.value,
              label: catT.option(industry, key, o.value, o.label),
            }))
          : undefined;
      const label = I18N_ATTR_KEYS.has(key)
        ? t(`catalog.industry.${key}` as Parameters<typeof t>[0])
        : (def?.label ?? ATTRIBUTE_LABELS[key] ?? key);
      return { key, label, options };
    });
  }, [visibleAttrDefs, attrDefs, form.productTypeKey, t, catT, industry]);

  /**
   * Industry attributes for Step 1 (non-variant axes).
   */
  const industryAttrDefs = useMemo(
    () =>
      visibleAttrDefs.filter(
        (d) =>
          // Exclude perishable - handled in inventory section
          d.key !== 'perishable' &&
          // Exclude variant axes
          !d.isVariantAxis &&
          // Only show after product type is selected
          form.productTypeKey !== '',
      ),
    [visibleAttrDefs, form.productTypeKey],
  );

  const applyTemplate = (tplId: string) => {
    if (!tplId) return;
    const tpl = templates.find((x) => x.id === tplId);
    if (!tpl) return;
    setForm((f) => {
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
        isPerishable:
          industry === 'grocery'
            ? (legacyPerishable(tpl.attributes?.perishable) ?? f.isPerishable)
            : f.isPerishable,
        attributes: { ...f.attributes, ...(tpl.attributes ?? {}) },
      };
    });
    setPendingCategoryHint(tpl.categoryKey ?? null);
  };

  const onProductRefSelect = (name: string) => {
    const ref = productRefs.find((p) => p.name === name);
    if (!ref) return;
    setForm((f) => {
      const categoryMatch = ref.categoryKey
        ? categories.find((c) => c.status === 'active' && c.slug === ref.categoryKey)
        : null;
      return {
        ...f,
        name,
        categoryId: categoryMatch?.id ?? f.categoryId,
        productTypeKey: ref.productTypeKey ?? f.productTypeKey,
        sku: suggestSku(name),
      };
    });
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
    setPhase('step-1');
  };

  const startCustomProduct = () => {
    setPendingCategoryHint(null);
    setForm(createEmptyForm());
    setErrors({});
    setPhase('step-1');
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
        isPerishable:
          product.isPerishable ??
          (product.industry === 'grocery'
            ? legacyPerishable(String(product.attributes?.perishable ?? ''))
            : undefined) ??
          false,
        shelfLifeDays: product.shelfLifeDays !== undefined ? String(product.shelfLifeDays) : '',
        reorderLevel: product.reorderLevel !== undefined ? String(product.reorderLevel) : '',
        initialStock: '',
        variants: product.variants
          .filter((v) => !v.isDefault)
          .map((v) => ({
            id: v.id,
            name: v.name,
            sku: v.sku,
            sellingPrice: v.sellingPrice !== undefined ? String(v.sellingPrice) : '',
            costPrice: v.costPrice !== undefined ? String(v.costPrice) : '',
            initialStock: '',
            status: v.status,
            attributes: attrsToText(v.attributes),
          })),
        attributes: Object.fromEntries(
          Object.entries(product.attributes ?? {}).filter(
            (e): e is [string, string] => typeof e[1] === 'string',
          ),
        ),
      });
      setVariantsEnabled(product.variants.some((v) => !v.isDefault));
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

  const setAxisPick = (key: string, values: string[]) =>
    setAxisPicks((p) => ({ ...p, [key]: values }));

  /** Cartesian product of the picked axis values → editable variant rows. */
  const generateVariants = () => {
    const axes = variantAxes
      .map((a) => ({ key: a.key, values: axisPicks[a.key] ?? [] }))
      .filter((a) => a.values.length > 0);
    if (axes.length === 0) return;
    let combos: Record<string, string>[] = [{}];
    for (const axis of axes) {
      const next: Record<string, string>[] = [];
      for (const c of combos) {
        for (const value of axis.values) next.push({ ...c, [axis.key]: value });
      }
      combos = next;
      if (combos.length > MAX_GENERATED_VARIANTS) {
        combos = combos.slice(0, MAX_GENERATED_VARIANTS);
        break;
      }
    }
    const existing = new Set(
      form.variants.filter((v) => v.status !== 'archived').map((v) => v.attributes.trim()),
    );
    const rows = combos
      .map((attrs) => {
        const variantName = axes.map((a) => attrs[a.key]).join(' / ');
        return newVariantRow({
          name: variantName,
          sku: suggestSku(`${form.name}-${variantName}`),
          sellingPrice: form.sellingPrice,
          costPrice: form.costPrice,
          initialStock: '',
          attributes: attrsToText(attrs),
        });
      })
      .filter((r) => r.attributes && !existing.has(r.attributes));
    if (rows.length > 0) {
      setForm((f) => ({ ...f, variants: [...f.variants, ...rows] }));
    }
  };

  /** Parsed attribute map for one variant row. */
  const rowAttrs = (v: VariantRow): Record<string, string> => parseAttributes(v.attributes) ?? {};

  const setRowAxisValue = (index: number, key: string, value: string) =>
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v, i) => {
        if (i !== index) return v;
        const attrs = rowAttrs(v);
        if (value) attrs[key] = value;
        else delete attrs[key];
        return { ...v, attributes: attrsToText(attrs) };
      }),
    }));

  /** Non-axis attributes serialized for the row's free-text field. */
  const otherAttrsText = (v: VariantRow): string => {
    const attrs = rowAttrs(v);
    for (const axis of variantAxes) delete attrs[axis.key];
    return attrsToText(attrs);
  };

  const setOtherAttrs = (index: number, text: string) =>
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v, i) => {
        if (i !== index) return v;
        const axisKeys = new Set(variantAxes.map((a) => a.key));
        const next: Record<string, string> = {};
        for (const [k, val] of Object.entries(rowAttrs(v))) {
          if (axisKeys.has(k)) next[k] = val;
        }
        for (const [k, val] of Object.entries(parseAttributes(text) ?? {})) {
          if (!axisKeys.has(k)) next[k] = val;
        }
        return { ...v, attributes: attrsToText(next) };
      }),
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
    const variants: ProductVariantInput[] = variantsEnabled
      ? form.variants
          .filter((v) => v.name.trim() || v.sku.trim() || v.attributes.trim())
          .map((v) => ({
            id: v.id,
            sku: v.sku.trim() || undefined,
            name: v.name.trim(),
            sellingPrice: num(v.sellingPrice),
            costPrice: num(v.costPrice),
            status: v.status === 'archived' ? 'archived' : 'active',
            attributes: parseAttributes(v.attributes),
          }))
      : [];
    const sku = form.sku.trim() || suggestSku(form.name || 'product');
    const attributes = { ...form.attributes };
    if (industry === 'grocery') delete attributes.perishable;
    return {
      name: form.name,
      description: form.description || undefined,
      sku,
      categoryId: form.categoryId || undefined,
      brand: form.brand || undefined,
      productType: form.productType,
      productTypeKey: form.productTypeKey || undefined,
      costPrice: cost ?? 0,
      sellingPrice: sell ?? 0,
      compareAtPrice: compare,
      unit: form.unit || 'piece',
      isPerishable: industry === 'grocery' ? form.isPerishable : form.isPerishable || undefined,
      shelfLifeDays: shelf,
      reorderLevel: reorder,
      attributes: Object.keys(attributes).length > 0 ? attributes : undefined,
      variants,
    };
  }, [form, variantsEnabled, industry]);

  const validate = (): boolean => {
    const next: Record<string, string> = {};

    const nameError = validateRequiredString(form.name, 2, 200);
    if (nameError) next.name = t(nameError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    if (form.sku.trim()) {
      const skuError = validateSku(form.sku);
      if (skuError) next.sku = t(skuError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    }

    const costPriceError = validateNumber(form.costPrice, 0, undefined, false);
    if (costPriceError && form.costPrice.trim()) next.costPrice = t(costPriceError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    const sellingPriceError = validateNumber(form.sellingPrice, 0, undefined, false);
    if (sellingPriceError && form.sellingPrice.trim())
      next.sellingPrice = t(sellingPriceError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    const compareAtPriceError = validateNumber(form.compareAtPrice, 0, undefined, false);
    if (compareAtPriceError && form.compareAtPrice.trim())
      next.compareAtPrice = t(compareAtPriceError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    const shelfLifeError = validateNumber(form.shelfLifeDays, 0, undefined, true);
    if (shelfLifeError && form.shelfLifeDays.trim()) next.shelfLifeDays = t(shelfLifeError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    const reorderLevelError = validateNumber(form.reorderLevel, 0, undefined, true);
    if (reorderLevelError && form.reorderLevel.trim())
      next.reorderLevel = t(reorderLevelError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    const initialStockError = validateNumber(form.initialStock, 0, undefined, true);
    if (initialStockError && form.initialStock.trim())
      next.initialStock = t(initialStockError as any); // eslint-disable-line @typescript-eslint/no-explicit-any

    if (
      variantsEnabled &&
      form.variants.some(
        (v) =>
          (v.name.trim() || v.sku.trim() || v.attributes.trim()) &&
          v.status !== 'archived' &&
          !v.name.trim(),
      )
    ) {
      next.variants = t('catalog.form.variantNameRequired');
    }

    if (variantsEnabled) {
      form.variants.forEach((v, idx) => {
        if (v.status !== 'archived') {
          const vCostError = validateNumber(v.costPrice, 0, undefined, false);
          if (vCostError && v.costPrice.trim()) {
            next[`variant-${idx}-costPrice`] = t(vCostError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
          }
          const vSellError = validateNumber(v.sellingPrice, 0, undefined, false);
          if (vSellError && v.sellingPrice.trim()) {
            next[`variant-${idx}-sellingPrice`] = t(vSellError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
          }
          const vStockError = validateNumber(v.initialStock, 0, undefined, true);
          if (vStockError && v.initialStock.trim()) {
            next[`variant-${idx}-initialStock`] = t(vStockError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
          }
        }
      });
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

  const save = async (saveAndAddAnother = false) => {
    if (!input || !validate() || !businessId) return;
    setSaving(true);
    try {
      if (isEdit && productId) {
        const saved = await service.updateProduct(businessId, productId, input);
        push(t('catalog.toast.updated', { name: saved.name }), 'success');
        if (onClose) {
          onClose();
        } else {
          navigate(`/app/products/${saved.id}`);
        }
      } else {
        const saved = await service.createProduct(businessId, input);
        push(t('catalog.toast.created', { name: saved.name }), 'success');

        if (saveAndAddAnother) {
          // Reset form for "Save and add another"
          const retainedCategoryId = retainContext ? form.categoryId : '';
          const retainedProductTypeKey = retainContext ? form.productTypeKey : '';
          setForm({
            ...createEmptyForm(),
            categoryId: retainedCategoryId,
            productTypeKey: retainedProductTypeKey,
          });
          setVariantsEnabled(false);
          setAxisPicks({});
          setErrors({});
          setPhase('step-1');
          setSaving(false);
        } else {
          // Navigate to receiving page
          const initialStock = num(form.initialStock);
          const receivingPath = `/app/inventory/receiving?productId=${saved.id}${
            saved.variants[0]?.id ? `&variantId=${saved.variants[0]?.id}` : ''
          }${initialStock ? `&initialQuantity=${initialStock}` : ''}`;
          
          if (onClose) {
            onClose();
            // Navigate after closing
            setTimeout(() => navigate(receivingPath), 0);
          } else {
            navigate(receivingPath);
          }
        }
      }
    } catch (error) {
      if (error instanceof DemoCatalogError && error.code === 'DUPLICATE_SKU') {
        setErrors({ sku: t('catalog.form.duplicateSku') });
      } else {
        push(t('catalog.toast.error'), 'error');
      }
    } finally {
      if (!saveAndAddAnother) {
        setSaving(false);
      }
    }
  };

  const goToStep = (step: FormPhase) => {
    // Validate current step before moving forward
    if (step === 'step-2' && phase === 'step-1') {
      const next: Record<string, string> = {};
      const nameError = validateRequiredString(form.name, 2, 200);
      if (nameError) next.name = t(nameError as any); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (Object.keys(next).length > 0) {
        setErrors(next);
        return;
      }
    }
    setErrors({});
    setPhase(step);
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
          <Button variant="secondary" onClick={() => onClose ? onClose() : navigate('/app/products')}>
            {t('catalog.form.backToList')}
          </Button>
        }
      />
    );
  }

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
    if (categories.some((c) => c.id === v)) {
      set('categoryId', v);
      setPendingCategory('');
    } else {
      setPendingCategory(v);
    }
  };

  // Step indicator
  const steps = [
    { id: 'step-1', label: t('catalog.form.step1Label') },
    { id: 'step-2', label: t('catalog.form.step2Label') },
    { id: 'step-3', label: t('catalog.form.step3Label') },
  ];

  return (
    <div className="catalog-form">
      {/* Page header - only shown in non-modal mode */}
      <header className="page-header" style={{ display: onClose ? 'none' : undefined }}>
        <div>
          <h1>{isEdit ? t('catalog.form.editTitle') : t('catalog.form.createTitle')}</h1>
          <p className="page-header__sub">
            {isEdit ? product?.name : t('catalog.form.createSubtitle')}
          </p>
        </div>
        <div className="page-header__actions">
          <Button variant="secondary" onClick={() => onClose ? onClose() : navigate('/app/products')}>
            {t('catalog.form.cancel')}
          </Button>
          {phase === 'step-3' ? (
            <>
              <Button
                variant="secondary"
                loading={saving}
                disabled={!input}
                onClick={() => save(true)}
              >
                {t('catalog.form.saveAndAddAnother')}
              </Button>
              <Button
                variant="primary"
                loading={saving}
                disabled={!input}
                onClick={() => save(false)}
              >
                {isEdit ? t('catalog.form.save') : t('catalog.form.create')}
              </Button>
            </>
          ) : null}
        </div>
      </header>

      {phase === 'quick-start' ? (
        <ProductPicker
          templates={templates}
          categories={categories}
          productTypes={productTypes}
          loading={!refsLoaded}
          onSelect={selectTemplate}
          onCustom={startCustomProduct}
        />
      ) : null}

      {phase !== 'quick-start' ? (
        <>
          {!isEdit ? (
            <div className="catalog-form__actions">
              <Button variant="ghost" className="btn--sm" onClick={() => setPhase('quick-start')}>
                {t('catalog.picker.changeProduct')}
              </Button>
            </div>
          ) : null}

          {/* Step Indicator */}
          <div className="step-indicator">
            {steps.map((step, idx) => (
              <div
                key={step.id}
                className={`step-indicator__item${phase === step.id ? ' step-indicator__item--active' : ''}${steps.findIndex((s) => s.id === phase) > idx ? ' step-indicator__item--completed' : ''}`}
              >
                <div className="step-indicator__number">{idx + 1}</div>
                <div className="step-indicator__label">{step.label}</div>
              </div>
            ))}
          </div>

          {errors.form ? <Alert tone="danger">{errors.form}</Alert> : null}

          {/* STEP 1: Product Information */}
          {phase === 'step-1' ? (
            <>
              <Card data-tour="product-form-basics">
                <h2 className="form-section__title">{t('catalog.form.step1Title')}</h2>
                <div className="form-grid">
                  <SearchableSelect
                    label={t('catalog.form.name')}
                    value={form.name}
                    onChange={(v) => {
                      set('name', v);
                      set('sku', suggestSku(v || 'product'));
                      onProductRefSelect(v);
                    }}
                    options={productRefOptions}
                    allowCustom
                    customLabel={(q) => q}
                    placeholder={t('catalog.form.namePlaceholder')}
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
                    label={t('catalog.form.productType')}
                    labelAdornment={<ContextualHelp termId="productType" />}
                    value={form.productTypeKey}
                    onChange={(v) => set('productTypeKey', v)}
                    options={productTypeOptions}
                    placeholder={t('catalog.form.productTypePlaceholder')}
                    hint={industry === 'fashion' ? t('catalog.form.productTypeHint') : undefined}
                  />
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
                    label={t('catalog.form.unit')}
                    labelAdornment={<ContextualHelp termId="unit" />}
                    value={form.unit}
                    onChange={(v) => set('unit', v)}
                    options={unitOptions}
                    allowCustom
                    customLabel={(q) => t('catalog.form.useValue', { value: q })}
                    hint={t('catalog.form.unitHint')}
                  />
                </div>

                {/* Industry-specific attributes */}
                {industryAttrDefs.length > 0 ? (
                  <div className="form-section">
                    <h3 className="form-section__title">{t('catalog.industry.title')}</h3>
                    <div className="form-grid">
                      {industryAttrDefs.map((def) => {
                        const label = I18N_ATTR_KEYS.has(def.key)
                          ? t(`catalog.industry.${def.key}` as Parameters<typeof t>[0])
                          : def.label;
                        const options = (def.options ?? []).map((o) => ({
                          value: o.value,
                          label: catT.option(industry, def.key, o.value, o.label),
                        }));
                        if (def.dataType === 'MULTI_SELECT') {
                          return (
                            <SearchableMultiSelect
                              key={def.key}
                              label={label}
                              values={splitAttrValues(form.attributes[def.key])}
                              onChange={(v) => setAttribute(def.key, v.join(', '))}
                              options={options}
                              allowCustom
                              customLabel={(q) => t('catalog.form.useValue', { value: q })}
                              placeholder={t('catalog.form.multiPlaceholder')}
                            />
                          );
                        }
                        const isSelect =
                          def.dataType === 'SELECT' && (def.options?.length ?? 0) > 0;
                        if (isSelect) {
                          return (
                            <SearchableSelect
                              key={def.key}
                              label={label}
                              value={form.attributes[def.key] ?? ''}
                              onChange={(v) => setAttribute(def.key, v)}
                              options={options}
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
                  </div>
                ) : null}

                {/* More Details - Collapsible */}
                <details className="form-section__details" open={moreDetailsExpanded}>
                  <summary onClick={() => setMoreDetailsExpanded(!moreDetailsExpanded)}>
                    {t('catalog.form.moreDetails')}
                  </summary>
                  <div className="form-grid">
                    <TextField
                      label={t('catalog.form.description')}
                      value={form.description}
                      onChange={(e) => set('description', e.target.value)}
                    />
                  </div>
                </details>
              </Card>

              <div className="form-actions">
                <Button variant="primary" onClick={() => goToStep('step-2')}>
                  {t('catalog.form.next')}
                </Button>
              </div>
            </>
          ) : null}

          {/* STEP 2: Variants, Pricing & Stock */}
          {phase === 'step-2' ? (
            <>
              <Card data-tour="product-form-pricing">
                <h2 className="form-section__title">{t('catalog.form.step2Title')}</h2>
                <div className="form-grid">
                  <TextField
                    label={t('catalog.form.costPrice')}
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.costPrice}
                    onChange={(e) => set('costPrice', e.target.value)}
                    endAdornment={<ContextualHelp termId="costPrice" />}
                  />
                  <TextField
                    label={t('catalog.form.sellingPrice')}
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.sellingPrice}
                    onChange={(e) => set('sellingPrice', e.target.value)}
                    required
                    endAdornment={<ContextualHelp termId="sellingPrice" />}
                  />
                  <TextField
                    label={t('catalog.form.compareAtPrice')}
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.compareAtPrice}
                    onChange={(e) => set('compareAtPrice', e.target.value)}
                    hint={t('catalog.form.compareAtHint')}
                    endAdornment={<ContextualHelp termId="compareAtPrice" />}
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
                  {!isEdit ? (
                    <TextField
                      label={t('catalog.form.initialStock')}
                      type="number"
                      min="0"
                      step="1"
                      value={form.initialStock}
                      onChange={(e) => set('initialStock', e.target.value)}
                      hint={t('catalog.form.initialStockHint')}
                    />
                  ) : null}
                  {industry !== 'fashion' ? (
                    <label className="field field--checkbox">
                      <input
                        type="checkbox"
                        checked={form.isPerishable}
                        onChange={(e) => set('isPerishable', e.target.checked)}
                      />
                      <span>{t('catalog.form.perishable')}</span>
                    </label>
                  ) : null}
                  {industry !== 'fashion' && (form.isPerishable || form.shelfLifeDays !== '') ? (
                    <TextField
                      label={t('catalog.form.shelfLife')}
                      type="number"
                      min="0"
                      value={form.shelfLifeDays}
                      onChange={(e) => set('shelfLifeDays', e.target.value)}
                      hint={t('catalog.form.shelfLifeHint')}
                    />
                  ) : null}
                  <TextField
                    label={t('catalog.form.reorderLevel')}
                    type="number"
                    min="0"
                    value={form.reorderLevel}
                    onChange={(e) => set('reorderLevel', e.target.value)}
                    hint={t('catalog.form.reorderHint')}
                    endAdornment={<ContextualHelp termId="reorderLevel" />}
                  />
                </div>
              </Card>

              {/* Variants */}
              <Card data-tour="product-form-variants">
                <div className="form-section__header">
                  <h2 className="form-section__title">
                    {t('catalog.form.sectionVariants')}
                    <ContextualHelp termId="variants" />
                  </h2>
                  {variantsEnabled ? (
                    <Button
                      variant="secondary"
                      className="btn--sm"
                      onClick={() =>
                        setForm((f) => ({ ...f, variants: [...f.variants, newVariantRow()] }))
                      }
                    >
                      {t('catalog.form.addVariant')}
                    </Button>
                  ) : null}
                </div>
                <label className="field field--checkbox">
                  <input
                    type="checkbox"
                    checked={variantsEnabled}
                    onChange={(e) => setVariantsEnabled(e.target.checked)}
                  />
                  <span>
                    {t(
                      industry === 'cosmetics'
                        ? 'catalog.form.cosmeticsVariants'
                        : industry === 'pharmacy'
                          ? 'catalog.form.pharmacyVariants'
                          : industry === 'grocery'
                            ? 'catalog.form.groceryVariants'
                            : 'catalog.form.variantsEnable',
                    )}
                  </span>
                </label>
                {industry === 'fashion' ? (
                  <p className="form-section__empty">{t('catalog.form.fashionVariantsHint')}</p>
                ) : null}
                {!variantsEnabled ? (
                  <p className="form-section__empty">{t('catalog.form.variantsDisabledHint')}</p>
                ) : (
                  <>
                    {variantAxes.length > 0 ? (
                      <div className="variant-axes">
                        <p className="form-section__empty">{t('catalog.form.variantAxesHint')}</p>
                        <div className="form-grid">
                          {variantAxes.map((axis) => (
                            <SearchableSelect
                              key={axis.key}
                              label={axis.label}
                              value={axisPicks[axis.key]?.[0] ?? ''}
                              onChange={(v) => setAxisPick(axis.key, v ? [v] : [])}
                              options={axis.options ?? []}
                              allowCustom
                              customLabel={(q) => t('catalog.form.useValue', { value: q })}
                              placeholder={t('catalog.form.selectVariantValue')}
                            />
                          ))}
                        </div>
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          disabled={!variantAxes.some((a) => (axisPicks[a.key] ?? []).length > 0)}
                          onClick={generateVariants}
                        >
                          {t('catalog.form.generateVariants')}
                        </Button>
                      </div>
                    ) : null}
                    {errors.variants ? <Alert tone="danger">{errors.variants}</Alert> : null}
                    {form.variants.length === 0 ? (
                      <p className="form-section__empty">{t('catalog.form.noVariants')}</p>
                    ) : (
                      <>
                        <p className="form-section__empty">
                          {t('catalog.variants.count', {
                            count: form.variants.filter((v) => v.status !== 'archived').length,
                          })}
                        </p>
                        <div className="variant-editor">
                          {form.variants.map((v, i) => (
                            <div
                              key={v.id ?? i}
                              className={`variant-editor__row${v.status === 'archived' ? ' variant-editor__row--archived' : ''}`}
                            >
                              {v.status === 'archived' ? (
                                <span className="badge badge--muted">
                                  {t('catalog.form.variantArchived')}
                                </span>
                              ) : null}
                              <TextField
                                id={`variant-${i}-name`}
                                label={t('catalog.form.variantName')}
                                value={v.name}
                                onChange={(e) => {
                                  const newName = e.target.value;
                                  const newSku = suggestSku(`${form.name}-${newName}`);
                                  updateVariant(i, { name: newName, sku: newSku });
                                }}
                              />
                              <TextField
                                id={`variant-${i}-sku`}
                                label={t('catalog.form.variantSku')}
                                value={v.sku}
                                onChange={() => {}}
                                placeholder={t('catalog.form.variantSkuAuto')}
                                hint={t('catalog.form.variantSkuAutoHint')}
                                disabled
                              />
                              <TextField
                                id={`variant-${i}-price`}
                                label={t('catalog.form.variantPrice')}
                                type="number"
                                min="0"
                                step="0.01"
                                value={v.sellingPrice}
                                onChange={(e) => updateVariant(i, { sellingPrice: e.target.value })}
                              />
                              <TextField
                                id={`variant-${i}-cost`}
                                label={t('catalog.form.costPrice')}
                                type="number"
                                min="0"
                                step="0.01"
                                value={v.costPrice}
                                onChange={(e) => updateVariant(i, { costPrice: e.target.value })}
                              />
                              {!isEdit ? (
                                <TextField
                                  id={`variant-${i}-stock`}
                                  label={t('catalog.form.initialStock')}
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={v.initialStock}
                                  onChange={(e) =>
                                    updateVariant(i, { initialStock: e.target.value })
                                  }
                                  hint={t('catalog.form.initialStockHint')}
                                />
                              ) : null}
                              {variantAxes.map((axis) => (
                                <SearchableSelect
                                  key={axis.key}
                                  label={axis.label}
                                  value={rowAttrs(v)[axis.key] ?? ''}
                                  onChange={(val) => setRowAxisValue(i, axis.key, val)}
                                  options={axis.options ?? []}
                                  allowCustom
                                  customLabel={(q) => t('catalog.form.useValue', { value: q })}
                                />
                              ))}
                              <TextField
                                id={`variant-${i}-attrs`}
                                label={t('catalog.form.variantAttrs')}
                                value={otherAttrsText(v)}
                                onChange={(e) => setOtherAttrs(i, e.target.value)}
                                hint={t('catalog.form.variantAttrsHint')}
                              />
                              {v.status === 'archived' ? (
                                <Button
                                  variant="ghost"
                                  className="btn--sm"
                                  onClick={() => updateVariant(i, { status: 'active' })}
                                >
                                  {t('catalog.form.restoreVariant')}
                                </Button>
                              ) : null}
                              <Button
                                variant="ghost"
                                className="btn--sm"
                                onClick={() =>
                                  setForm((f) => ({
                                    ...f,
                                    variants: f.variants.filter((_, j) => j !== i),
                                  }))
                                }
                              >
                                {t('catalog.form.removeVariant')}
                              </Button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                    <Button
                      variant="secondary"
                      className="btn--sm"
                      onClick={() =>
                        setForm((f) => ({ ...f, variants: [...f.variants, newVariantRow()] }))
                      }
                    >
                      {t('catalog.form.addVariant')}
                    </Button>
                  </>
                )}
              </Card>

              <div className="form-actions">
                <Button variant="secondary" onClick={() => goToStep('step-1')}>
                  {t('catalog.form.back')}
                </Button>
                <Button variant="primary" onClick={() => goToStep('step-3')}>
                  {t('catalog.form.next')}
                </Button>
              </div>
            </>
          ) : null}

          {/* STEP 3: Review & Save */}
          {phase === 'step-3' ? (
            <>
              <Card>
                <h2 className="form-section__title">{t('catalog.form.step3Title')}</h2>
                <div className="review-summary">
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.name')}:</span>
                    <span className="review-summary__value">{form.name}</span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.sku')}:</span>
                    <span className="review-summary__value">{form.sku}</span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.category')}:</span>
                    <span className="review-summary__value">
                      {categories.find((c) => c.id === form.categoryId)?.name || '—'}
                    </span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.productType')}:</span>
                    <span className="review-summary__value">
                      {productTypes.find((pt) => pt.key === form.productTypeKey)?.name || '—'}
                    </span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.brand')}:</span>
                    <span className="review-summary__value">
                      {form.brand || t('catalog.form.unbranded')}
                    </span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.sellingPrice')}:</span>
                    <span className="review-summary__value">
                      {form.sellingPrice ? `${form.sellingPrice} ETB` : '—'}
                    </span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.costPrice')}:</span>
                    <span className="review-summary__value">
                      {form.costPrice ? `${form.costPrice} ETB` : '—'}
                    </span>
                  </div>
                  <div className="review-summary__row">
                    <span className="review-summary__label">{t('catalog.form.initialStock')}:</span>
                    <span className="review-summary__value">{form.initialStock || '0'}</span>
                  </div>
                  {variantsEnabled && form.variants.length > 0 ? (
                    <div className="review-summary__row">
                      <span className="review-summary__label">Variants:</span>
                      <span className="review-summary__value">
                        {form.variants.filter((v) => v.status !== 'archived').length}
                      </span>
                    </div>
                  ) : null}
                </div>

                {!isEdit ? (
                  <label className="field field--checkbox" style={{ marginTop: '1rem' }}>
                    <input
                      type="checkbox"
                      checked={retainContext}
                      onChange={(e) => setRetainContext(e.target.checked)}
                    />
                    <span>{t('catalog.form.retainContext')}</span>
                  </label>
                ) : null}
              </Card>

              <div className="form-actions">
                <Button variant="secondary" onClick={() => goToStep('step-2')}>
                  {t('catalog.form.back')}
                </Button>
              </div>
            </>
          ) : null}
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

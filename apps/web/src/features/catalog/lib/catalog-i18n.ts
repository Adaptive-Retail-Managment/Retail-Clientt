import { useMemo } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { Locale } from '../../../lib/i18n/locales';
import { enCatalogLabels, type CatalogLabelDict } from './catalog-labels.en';
import { amCatalogLabels } from './catalog-labels.am';

/**
 * Presentation-layer localization for the built-in industry reference
 * catalogue (P10). Database identifiers, SKU values and user-entered data
 * are never touched — only display labels for stable reference keys:
 *
 *  - units:        unit code            → label   (e.g. 'kg')
 *  - productTypes: product-type key     → label   (e.g. 'fresh-produce')
 *  - attributes:   attribute key        → label   (e.g. 'packSize')
 *  - options:      '<industry>.<attrKey>.<value>' → label (e.g. 'grocery.storage.chilled')
 *
 * Fallback chain: selected locale → English dictionary → caller's
 * server-provided label. User-defined categories/attributes/custom values
 * always render their stored label untouched.
 */
const DICTS: Record<Locale, CatalogLabelDict> = {
  en: enCatalogLabels,
  am: amCatalogLabels,
};

export interface CatalogT {
  unit: (code: string, fallback?: string) => string;
  productType: (key: string, fallback?: string) => string;
  attribute: (key: string, fallback?: string) => string;
  option: (industry: string, attrKey: string, value: string, fallback?: string) => string;
}

export function useCatalogT(): CatalogT {
  const { locale } = useTranslation();
  const dict = DICTS[locale];

  return useMemo(() => {
    const pick = (
      table: keyof CatalogLabelDict,
      key: string,
      fallback?: string,
    ): string =>
      dict[table][key] ??
      enCatalogLabels[table][key] ??
      fallback ??
      key;

    return {
      unit: (code, fallback) => pick('units', code, fallback),
      productType: (key, fallback) => pick('productTypes', key, fallback),
      attribute: (key, fallback) => pick('attributes', key, fallback),
      option: (industry, attrKey, value, fallback) =>
        pick('options', `${industry}.${attrKey}.${value}`, fallback),
    };
  }, [dict]);
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { formatETB } from '../../dashboard/lib/format';

import type { BusinessProfile } from '../../dashboard/api/business-context.service';
import { stockAtBranch } from '../api/demo-catalog.service';
import { getBusinessContextService, getCatalogService } from '../../../lib/service-factories';
import type { CatalogService } from '../api/catalog.service';
import { useCatalog, useProduct } from '../hooks/use-catalog';
import { useCatalogT } from '../lib/catalog-i18n';
import '../catalog.css';

interface ProductDetailPageProps {
  service?: CatalogService;
  /** Detail target when rendered outside a route (e.g. inside a dialog). */
  productId?: string;
  /** Dialog-embedded mode: compact toolbar instead of the page header. */
  embedded?: boolean;
  onBack?: () => void;
  onEdit?: (productId: string) => void;
  /** Called after archive/restore so an embedding list can refresh. */
  onChanged?: () => void;
}

/**
 * Product detail — full record view: pricing, per-branch stock, variants,
 * industry attributes. Read for catalog.view; edit/archive actions require
 * catalog.manage.
 */
export function ProductDetailPage({
  service = getCatalogService(),
  productId: productIdProp,
  embedded = false,
  onBack,
  onEdit,
  onChanged,
}: ProductDetailPageProps) {
  const { t } = useTranslation();
  const catT = useCatalogT();
  const navigate = useNavigate();
  const params = useParams<{ productId: string }>();
  const productId = productIdProp ?? params.productId;
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const { push } = useToast();

  const canManage = can('catalog.manage');
  const businessId = workspace.activeBusinessId;
  const { status, product, refresh } = useProduct({ service, businessId, productId });
  const { categories } = useCatalog({ service, businessId, query: { pageSize: 1 } });
  const [profile, setProfile] = useState<BusinessProfile | null>(null);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void getBusinessContextService()
      .getContext(businessId)
      .then((p) => {
        if (!cancelled) setProfile(p);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const branchName = useMemo(() => {
    const names = new Map((profile?.branches ?? []).map((b) => [b.branchId, b.branchName]));
    return (id: string) => names.get(id) ?? id;
  }, [profile]);

  const categoryName = product?.categoryId
    ? (categories.find((c) => c.id === product.categoryId)?.name ?? '—')
    : '—';

  const handleBack = onBack ?? (() => navigate('/app/products-inventory/catalogue'));
  const handleEdit = (id: string) => {
    if (onEdit) onEdit(id);
    else navigate(`/app/products-inventory/catalogue/${id}/edit`);
  };

  const archive = async () => {
    if (!product) return;
    try {
      await service.setProductStatus(product.businessId, product.id, 'archived');
      push(t('catalog.toast.archived', { name: product.name }), 'success');
      onChanged?.();
      if (!embedded) navigate('/app/products-inventory/catalogue');
      else onBack?.();
    } catch {
      push(t('catalog.toast.error'), 'error');
    }
  };

  const restore = async () => {
    if (!product) return;
    try {
      await service.setProductStatus(product.businessId, product.id, 'active');
      push(t('catalog.toast.restored', { name: product.name }), 'success');
      onChanged?.();
      refresh();
    } catch {
      push(t('catalog.toast.error'), 'error');
    }
  };

  if (status === 'loading' || status === 'idle') {
    return (
      <div className="catalog-detail">
        <Skeleton height="12rem" />
        <Skeleton height="8rem" />
      </div>
    );
  }

  if (status === 'error' || !product) {
    return (
      <EmptyState
        title={t('catalog.detail.notFound')}
        action={
          <Button variant="secondary" onClick={handleBack}>
            {t('catalog.form.backToList')}
          </Button>
        }
      />
    );
  }

  const attributeEntries = Object.entries(product.attributes ?? {});
  const variantExtraAttributes = (v: (typeof product.variants)[number]) => {
    const values = Object.values(v.attributes ?? {}).join(', ');
    return (product.industry === 'fashion' ||
      product.industry === 'cosmetics' ||
      product.industry === 'pharmacy' ||
      product.industry === 'grocery') &&
      values.trim().toLowerCase() === v.name.trim().toLowerCase()
      ? ''
      : values;
  };
  const showVariantAttributes =
    (product.industry !== 'fashion' &&
      product.industry !== 'cosmetics' &&
      product.industry !== 'pharmacy' &&
      product.industry !== 'grocery') ||
    product.variants.some((v) => variantExtraAttributes(v));

  const actions = (
    <>
      <Button variant="secondary" onClick={handleBack}>
        {t('catalog.form.backToList')}
      </Button>
      {canManage && product.status !== 'archived' ? (
        <Button variant="primary" onClick={() => handleEdit(product.id)}>
          {t('catalog.actions.edit')}
        </Button>
      ) : null}
      {canManage && product.status === 'active' ? (
        <Button variant="danger" onClick={archive}>
          {t('catalog.actions.archive')}
        </Button>
      ) : null}
      {canManage && product.status === 'archived' ? (
        <Button variant="primary" onClick={restore}>
          {t('catalog.actions.restore')}
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="catalog-detail">
      {embedded ? (
        <div className="catalog-detail__toolbar">
          <div className="catalog-detail__embedded-title">
            <strong>{product.name}</strong>
            <code className="sku">{product.sku}</code>
          </div>
          <div className="catalog-detail__embedded-actions">{actions}</div>
        </div>
      ) : (
        <header className="page-header">
          <div>
            <h1>{product.name}</h1>
            <p className="page-header__sub">
              <code className="sku">{product.sku}</code>
            </p>
          </div>
          <div className="page-header__actions">{actions}</div>
        </header>
      )}

      <div className="catalog-detail__grid">
        <Card>
          <h2 className="form-section__title">{t('catalog.detail.info')}</h2>
          <dl className="detail-list">
            {product.industry !== 'fashion' &&
            product.industry !== 'cosmetics' &&
            product.industry !== 'pharmacy' &&
            product.industry !== 'grocery' ? (
              <div>
                <dt>{t('catalog.detail.productId')}</dt>
                <dd>
                  <code className="sku">{product.id}</code>
                </dd>
              </div>
            ) : null}
            <div>
              <dt>{t('catalog.table.category')}</dt>
              <dd>{categoryName}</dd>
            </div>
            <div>
              <dt>{t('catalog.form.brand')}</dt>
              <dd>{product.brand ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('catalog.form.unit')}</dt>
              <dd>{catT.unit(product.unit, product.unit)}</dd>
            </div>
            <div>
              <dt>{t('catalog.table.status')}</dt>
              <dd>
                <Badge
                  tone={
                    product.status === 'active'
                      ? 'success'
                      : product.status === 'draft'
                        ? 'info'
                        : 'neutral'
                  }
                >
                  {product.status === 'active'
                    ? t('catalog.status.active')
                    : product.status === 'draft'
                      ? t('catalog.status.draft')
                      : t('catalog.status.archived')}
                </Badge>
              </dd>
            </div>
            {product.isPerishable ? (
              <div>
                <dt>{t('catalog.detail.perishable')}</dt>
                <dd>
                  {t('catalog.detail.shelfLife', {
                    days: product.shelfLifeDays ?? '—',
                  })}
                </dd>
              </div>
            ) : null}
          </dl>
          {product.description ? <p className="detail-description">{product.description}</p> : null}
        </Card>

        <Card>
          <h2 className="form-section__title">{t('catalog.detail.pricing')}</h2>
          <dl className="detail-list">
            <div>
              <dt>{t('catalog.form.sellingPrice')}</dt>
              <dd className="detail-price">{formatETB(product.sellingPrice)}</dd>
            </div>
            {canManage ? (
              <div>
                <dt>{t('catalog.form.costPrice')}</dt>
                <dd>{formatETB(product.costPrice)}</dd>
              </div>
            ) : null}
            {product.compareAtPrice !== undefined ? (
              <div>
                <dt>{t('catalog.form.compareAtPrice')}</dt>
                <dd>{formatETB(product.compareAtPrice)}</dd>
              </div>
            ) : null}
            {product.industry !== 'fashion' &&
            product.industry !== 'cosmetics' &&
            product.industry !== 'pharmacy' &&
            product.industry !== 'grocery' ? (
              <div>
                <dt>{t('catalog.form.currency')}</dt>
                <dd>{product.currency}</dd>
              </div>
            ) : null}
          </dl>
        </Card>

        <Card>
          <h2 className="form-section__title">{t('catalog.detail.stock')}</h2>
          <Table>
            <THead>
              <TR>
                <TH>{t('catalog.detail.branch')}</TH>
                <TH>{t('catalog.detail.onHand')}</TH>
                <TH>{t('catalog.table.status')}</TH>
              </TR>
            </THead>
            <TBody>
              {(profile?.branches ?? []).map((b) => {
                const qty = stockAtBranch(product, b.branchId);
                return (
                  <TR key={b.branchId}>
                    <TD>{b.branchName}</TD>
                    <TD>{qty}</TD>
                    <TD>
                      {qty === 0 ? (
                        <Badge tone="danger">{t('catalog.stock.out')}</Badge>
                      ) : qty <= (product.reorderLevel ?? 5) ? (
                        <Badge tone="warning">{t('catalog.stock.low')}</Badge>
                      ) : (
                        <Badge tone="success">{t('catalog.stock.in')}</Badge>
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>

        {product.variants.length > 0 ? (
          <Card>
            <h2 className="form-section__title">
              {t('catalog.detail.variants', { count: product.variants.length })}
            </h2>
            <Table>
              <THead>
                <TR>
                  <TH>{t('catalog.form.variantName')}</TH>
                  <TH>{t('catalog.table.sku')}</TH>
                  {showVariantAttributes ? <TH>{t('catalog.form.variantAttrs')}</TH> : null}
                  <TH>{t('catalog.form.variantPrice')}</TH>
                  <TH>{t('catalog.form.costPrice')}</TH>
                  <TH>{t('catalog.detail.onHand')}</TH>
                  <TH>{t('catalog.detail.status')}</TH>
                </TR>
              </THead>
              <TBody>
                {product.variants.map((v) => (
                  <TR key={v.id}>
                    <TD>{v.name}</TD>
                    <TD>
                      <code className="sku">{v.sku}</code>
                    </TD>
                    {showVariantAttributes ? <TD>{variantExtraAttributes(v) || '—'}</TD> : null}
                    <TD>{v.sellingPrice !== undefined ? formatETB(v.sellingPrice) : '—'}</TD>
                    <TD>{v.costPrice !== undefined ? formatETB(v.costPrice) : '—'}</TD>
                    <TD>
                      {(profile?.branches ?? [])
                        .map(
                          (b) =>
                            `${branchName(b.branchId)}: ${v.stockByBranch.find((s) => s.branchId === b.branchId)?.onHand ?? 0}`,
                        )
                        .join(' · ')}
                    </TD>
                    <TD>
                      <span className={`badge${v.status === 'archived' ? '' : ' badge--success'}`}>
                        {v.status === 'archived'
                          ? t('catalog.status.archived')
                          : t('catalog.status.active')}
                      </span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        ) : null}

        {attributeEntries.length > 0 ? (
          <Card>
            <h2 className="form-section__title">{t('catalog.detail.attributes')}</h2>
            <dl className="detail-list">
              {attributeEntries.map(([key, value]) => (
                <div key={key}>
                  <dt>{catT.attribute(key, key)}</dt>
                  <dd>{String(value)}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ) : null}
      </div>

      {product.status === 'archived' ? (
        <Alert tone="info">{t('catalog.detail.archivedNote')}</Alert>
      ) : null}
    </div>
  );
}

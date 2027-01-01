import { useMemo, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Skeleton,
  Table,
  TBody,
  TD,
  TextField,
  TH,
  THead,
  TR,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { getCatalogService } from '../../../lib/service-factories';
import type { CatalogService } from '../api/catalog.service';
import type { CategoryInput, ProductCategory } from '../api/catalog.types';
import { useCatalog } from '../hooks/use-catalog';
import '../catalog.css';

type ViewerView = { type: 'list' } | { type: 'form'; categoryId?: string };

interface CategoryCatalogueViewerProps {
  open: boolean;
  onClose: () => void;
  service?: CatalogService;
}

/**
 * Add Categories action viewer — lists the business's categories with
 * product counts and offers add / edit / archive / restore inside the same
 * workspace dialog. Create/edit swap to a focused form view; mutations go
 * through the CatalogService port so API and demo modes behave identically.
 */
export function CategoryCatalogueViewer({
  open,
  onClose,
  service = getCatalogService(),
}: CategoryCatalogueViewerProps) {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const { push } = useToast();

  const canManage = can('catalog.manage');
  const businessId = workspace.activeBusinessId;

  const [view, setView] = useState<ViewerView>({ type: 'list' });
  const [search, setSearch] = useState('');
  const [confirmArchive, setConfirmArchive] = useState<ProductCategory | null>(null);
  const [busy, setBusy] = useState(false);

  // One unfiltered fetch supplies categories plus per-category product counts.
  const catalog = useCatalog({
    service,
    businessId: open ? businessId : null,
    query: { status: 'all', pageSize: 50 },
  });

  const categories = catalog.categories;
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of catalog.page?.items ?? []) {
      if (p.categoryId) map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [catalog.page]);

  const nameById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, search]);

  const editing =
    view.type === 'form' && view.categoryId
      ? categories.find((c) => c.id === view.categoryId)
      : undefined;

  const title =
    view.type === 'form'
      ? editing
        ? t('catalog.categories.formEdit')
        : t('catalog.categories.formCreate')
      : t('catalog.categories.viewerTitle');

  const handleClose = () => {
    setView({ type: 'list' });
    setSearch('');
    onClose();
  };

  const toggleArchived = async (category: ProductCategory, archived: boolean) => {
    setBusy(true);
    try {
      await catalog.setCategoryArchived(category.id, archived);
      push(
        archived
          ? t('catalog.categories.toast.archived', { name: category.name })
          : t('catalog.categories.toast.restored', { name: category.name }),
        'success',
      );
    } catch {
      push(t('catalog.toast.error'), 'error');
    } finally {
      setBusy(false);
      setConfirmArchive(null);
    }
  };

  return (
    <>
      <Dialog open={open} onClose={handleClose} title={title} size="workspace">
        {view.type === 'form' ? (
          <CategoryForm
            key={editing?.id ?? 'new'}
            category={editing}
            categories={categories}
            onCancel={() => setView({ type: 'list' })}
            onSaved={() => setView({ type: 'list' })}
            createCategory={catalog.createCategory}
            updateCategory={catalog.updateCategory}
          />
        ) : (
          <div className="catalog-viewer">
            <div className="catalog-viewer__toolbar">
              <TextField
                label={t('catalog.filters.search')}
                placeholder={t('catalog.categories.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {canManage ? (
                <Button
                  variant="primary"
                  className="btn--sm"
                  onClick={() => setView({ type: 'form' })}
                >
                  {t('catalog.categories.add')}
                </Button>
              ) : null}
            </div>

            <div className="catalog-table-card">
              {catalog.status === 'loading' || catalog.status === 'idle' ? (
                <div className="catalog-loading" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} height="3rem" />
                  ))}
                </div>
              ) : catalog.status === 'error' ? (
                <Alert tone="danger" title={t('catalog.error.title')}>
                  <p>{t('catalog.error.body')}</p>
                  <Button variant="secondary" onClick={catalog.refresh}>
                    {t('catalog.error.retry')}
                  </Button>
                </Alert>
              ) : filtered.length === 0 ? (
                <EmptyState
                  title={t('catalog.categories.empty')}
                  description={t('catalog.categories.emptyBody')}
                  action={
                    canManage ? (
                      <Button
                        variant="primary"
                        data-tour="categories-add"
                        onClick={() => setView({ type: 'form' })}
                      >
                        {t('catalog.categories.add')}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <Table data-tour="categories-table">
                  <THead>
                    <TR>
                      <TH>{t('catalog.categories.name')}</TH>
                      <TH>{t('catalog.categories.slug')}</TH>
                      <TH>{t('catalog.categories.products')}</TH>
                      <TH>{t('catalog.table.status')}</TH>
                      {canManage ? <TH>{t('catalog.table.actions')}</TH> : null}
                    </TR>
                  </THead>
                  <TBody>
                    {filtered.map((c) => (
                      <TR key={c.id}>
                        <TD>
                          <span className="product-cell__name">
                            <span>{c.name}</span>
                            {c.parentId && nameById.get(c.parentId) ? (
                              <span className="product-cell__meta">
                                {t('catalog.categories.inParent', {
                                  parent: nameById.get(c.parentId)!,
                                })}
                              </span>
                            ) : null}
                          </span>
                        </TD>
                        <TD>
                          <code className="sku">{c.slug}</code>
                        </TD>
                        <TD>{counts.get(c.id) ?? 0}</TD>
                        <TD>
                          <Badge tone={c.status === 'active' ? 'success' : 'neutral'}>
                            {c.status === 'active'
                              ? t('catalog.status.active')
                              : t('catalog.status.archived')}
                          </Badge>
                        </TD>
                        {canManage ? (
                          <TD>
                            <span className="row-actions">
                              <Button
                                variant="ghost"
                                className="btn--sm"
                                onClick={() => setView({ type: 'form', categoryId: c.id })}
                              >
                                {t('catalog.actions.edit')}
                              </Button>
                              {c.status === 'active' ? (
                                <Button
                                  variant="ghost"
                                  className="btn--sm"
                                  onClick={() => setConfirmArchive(c)}
                                >
                                  {t('catalog.actions.archive')}
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  className="btn--sm"
                                  onClick={() => void toggleArchived(c, false)}
                                >
                                  {t('catalog.actions.restore')}
                                </Button>
                              )}
                            </span>
                          </TD>
                        ) : null}
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={confirmArchive !== null}
        onClose={() => setConfirmArchive(null)}
        title={t('catalog.categories.confirmArchiveTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmArchive(null)}>
              {t('catalog.confirm.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => confirmArchive && void toggleArchived(confirmArchive, true)}
            >
              {t('catalog.confirm.archive')}
            </Button>
          </>
        }
      >
        <p>
          {t('catalog.categories.confirmArchiveBody', {
            name: confirmArchive?.name ?? '',
            count: confirmArchive ? (counts.get(confirmArchive.id) ?? 0) : 0,
          })}
        </p>
      </Dialog>
    </>
  );
}

interface CategoryFormProps {
  category?: ProductCategory;
  categories: ProductCategory[];
  onCancel: () => void;
  onSaved: () => void;
  createCategory: (input: CategoryInput) => Promise<unknown>;
  updateCategory: (categoryId: string, input: CategoryInput) => Promise<unknown>;
}

/** Focused create/edit form — name, optional parent and sort order. */
function CategoryForm({
  category,
  categories,
  onCancel,
  onSaved,
  createCategory,
  updateCategory,
}: CategoryFormProps) {
  const { t } = useTranslation();
  const { push } = useToast();
  const [name, setName] = useState(category?.name ?? '');
  const [parentId, setParentId] = useState(category?.parentId ?? '');
  const [sortOrder, setSortOrder] = useState(category?.sortOrder ? String(category.sortOrder) : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const parentOptions = categories.filter((c) => c.status === 'active' && c.id !== category?.id);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('catalog.categories.nameRequired'));
      return;
    }
    const parsedSort = sortOrder.trim() ? Number(sortOrder) : undefined;
    if (parsedSort !== undefined && (!Number.isInteger(parsedSort) || parsedSort < 0)) {
      setError(t('catalog.categories.sortOrderInvalid'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (category) {
        // Edit always sends parentId explicitly: a string sets it, null clears it.
        await updateCategory(category.id, {
          name: trimmed,
          parentId: parentId || null,
          sortOrder: parsedSort,
        });
        push(t('catalog.categories.toast.updated', { name: trimmed }), 'success');
      } else {
        await createCategory({
          name: trimmed,
          parentId: parentId || undefined,
          sortOrder: parsedSort,
        });
        push(t('catalog.categories.toast.created', { name: trimmed }), 'success');
      }
      onSaved();
    } catch {
      push(t('catalog.toast.error'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="catalog-form catalog-form--embedded">
      <Card>
        <div className="form-grid">
          <TextField
            label={t('catalog.categories.name')}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder={t('catalog.categories.newNamePlaceholder')}
            error={error || undefined}
            data-autofocus
          />
          <label className="field">
            <span className="field__label">{t('catalog.categories.parent')}</span>
            <select
              className="field__input"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
            >
              <option value="">{t('catalog.categories.noParent')}</option>
              {parentOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <TextField
            label={t('catalog.categories.sortOrder')}
            type="number"
            min={0}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </div>
        {error ? <Alert tone="danger">{error}</Alert> : null}
      </Card>
      <div className="form-actions">
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          {t('catalog.form.cancel')}
        </Button>
        <Button variant="primary" loading={saving} onClick={() => void save()}>
          {category ? t('catalog.form.save') : t('catalog.categories.add')}
        </Button>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  TH,
  THead,
  TR,
  TextField,
  useToast,
} from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { getBusinessContextService, getCatalogService } from '../../../lib/service-factories';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type { TranslationKey } from '../../../lib/i18n/en';
import {
  industryCategorySuggestions,
  missingIndustryCategories,
  type IndustryCategorySuggestion,
} from '../api/industry-categories';
import type { CatalogService } from '../api/catalog.service';
import type { ProductCategory } from '../api/catalog.types';
import { useCatalog } from '../hooks/use-catalog';
import '../catalog.css';

interface CategoriesPageProps {
  service?: CatalogService;
}

/**
 * Category management — flat list with product counts, add + archive/restore.
 * Categories are business-scoped; archived categories keep their products
 * (products simply lose the filter association visually until reassigned).
 */
export function CategoriesPage({ service = getCatalogService() }: CategoriesPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const { push } = useToast();

  const canManage = can('catalog.manage');
  const businessId = workspace.activeBusinessId;

  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState<ProductCategory | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [industry, setIndustry] = useState<IndustryId | null>(null);
  const [addingSuggestion, setAddingSuggestion] = useState<string | null>(null);
  const [addingAll, setAddingAll] = useState(false);
  /** Categories created this session — parent lookups must see them before refresh lands. */
  const createdRef = useRef<ProductCategory[]>([]);

  // One unfiltered fetch (demo volumes are small) supplies per-category counts.
  const catalog = useCatalog({
    service,
    businessId,
    query: { status: 'all', pageSize: 50 },
  });

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of catalog.page?.items ?? []) {
      if (p.categoryId) map.set(p.categoryId, (map.get(p.categoryId) ?? 0) + 1);
    }
    return map;
  }, [catalog.page]);

  const categories = catalog.categories;

  // Active business's industry drives the standard-category suggestions.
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
    createdRef.current = [];
  }, [businessId]);

  const suggestions = useMemo(() => {
    if (!industry) return [];
    const all = [...categories, ...createdRef.current];
    const byId = new Map(all.map((c) => [c.id, c]));
    const pairs = all.map((c) => ({
      name: c.name,
      parentName: c.parentId ? byId.get(c.parentId)?.name : undefined,
    }));
    // De-dupe pairs created this session against the refreshed list.
    const seen = new Set<string>();
    const unique = pairs.filter((p) => {
      const k = `${p.parentName ?? ''}${p.name}`.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return missingIndustryCategories(industry, unique);
  }, [industry, categories]);

  /** Find-or-create the parent category a suggestion needs, then create it. */
  const addSuggestion = async (seed: IndustryCategorySuggestion, opts?: { silent?: boolean }) => {
    if (!businessId) return;
    setAddingSuggestion(seed.key);
    try {
      let parentId: string | undefined;
      if (seed.parentKey) {
        const parentSeed = industryCategorySuggestions(industry).find(
          (s) => s.key === seed.parentKey,
        );
        const parentName = parentSeed?.name;
        if (parentName) {
          const known = [...categories, ...createdRef.current];
          let parent = known.find(
            (c) => !c.parentId && c.name.toLowerCase() === parentName.toLowerCase(),
          );
          if (!parent) {
            parent = await catalog.createCategory({
              name: parentName,
              sortOrder: parentSeed?.sortOrder,
            });
            createdRef.current.push(parent);
          }
          parentId = parent.id;
        }
      }
      const created = await catalog.createCategory({
        name: seed.name,
        parentId,
        sortOrder: seed.sortOrder,
      });
      createdRef.current.push(created);
      if (!opts?.silent) {
        push(t('catalog.categories.toast.created', { name: created.name }), 'success');
      }
    } catch {
      if (!opts?.silent) push(t('catalog.toast.error'), 'error');
    } finally {
      setAddingSuggestion(null);
    }
  };

  const addAllSuggestions = async () => {
    setAddingAll(true);
    let added = 0;
    try {
      // Parents precede their children in each industry tree, so sequential
      // adds resolve parentId through createdRef as we go.
      for (const seed of suggestions) {
        const before = createdRef.current.length;
        await addSuggestion(seed, { silent: true });
        if (createdRef.current.length > before) added += 1;
      }
      if (added > 0) {
        push(t('catalog.categories.toast.addedAll', { count: added }), 'success');
      }
    } finally {
      setAddingAll(false);
    }
  };

  const addCategory = async () => {
    const name = newName.trim();
    if (!name || !businessId) return;
    setAdding(true);
    try {
      await catalog.createCategory({ name });
      setNewName('');
      push(t('catalog.categories.toast.created', { name }), 'success');
    } catch {
      push(t('catalog.toast.error'), 'error');
    } finally {
      setAdding(false);
    }
  };

  const toggleArchived = async (category: ProductCategory, archived: boolean) => {
    setActionBusy(true);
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
      setActionBusy(false);
      setConfirmArchive(null);
    }
  };

  return (
    <div className="catalog-page">
      <header className="page-header" data-tour="categories-header">
        <div>
          <h1>{t('catalog.categories.title')}</h1>
          <p className="page-header__sub">{t('catalog.categories.subtitle')}</p>
        </div>
        <div className="page-header__actions">
          <Button variant="secondary" onClick={() => navigate('/app/products')}>
            {t('catalog.form.backToList')}
          </Button>
        </div>
      </header>

      {canManage ? (
        <Card className="catalog-filters">
          <div className="category-add">
            <TextField
              label={t('catalog.categories.newName')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('catalog.categories.newNamePlaceholder')}
            />
            <Button
              variant="primary"
              loading={adding}
              disabled={!newName.trim()}
              onClick={addCategory}
            >
              {t('catalog.categories.add')}
            </Button>
          </div>
        </Card>
      ) : null}

      {canManage && suggestions.length > 0 ? (
        <Card className="catalog-filters">
          <h2 className="form-section__title">{t('catalog.categories.industryTitle')}</h2>
          <p className="page-header__sub">
            {t('catalog.categories.industrySub', {
              count: suggestions.length,
              industry: industry ? t(`onboarding.industry.${industry}.name` as TranslationKey) : '',
            })}
          </p>
          <div className="category-suggestions">
            {suggestions.map((s) => (
              <span key={s.key} className="category-suggestion">
                <span className="category-suggestion__name">
                  {s.parentName ? `${s.parentName} › ${s.name}` : s.name}
                </span>
                <Button
                  variant="ghost"
                  className="btn--sm"
                  loading={addingSuggestion === s.key}
                  onClick={() => void addSuggestion(s)}
                >
                  {t('catalog.categories.add')}
                </Button>
              </span>
            ))}
          </div>
          <div className="category-suggestions__actions">
            <Button
              variant="secondary"
              loading={addingAll}
              onClick={() => void addAllSuggestions()}
            >
              {t('catalog.categories.addAll')}
            </Button>
          </div>
        </Card>
      ) : null}

      <Card className="catalog-table-card">
        {catalog.status === 'loading' || catalog.status === 'idle' ? (
          <div className="catalog-loading" aria-busy="true">
            {[0, 1, 2].map((i) => (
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
        ) : categories.length === 0 ? (
          <EmptyState
            title={t('catalog.categories.empty')}
            description={t('catalog.categories.emptyBody')}
          />
        ) : (
          <Table>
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
              {categories.map((c) => (
                <TR key={c.id}>
                  <TD>{c.name}</TD>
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
                            onClick={() => toggleArchived(c, false)}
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
      </Card>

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
              loading={actionBusy}
              onClick={() => confirmArchive && toggleArchived(confirmArchive, true)}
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
    </div>
  );
}

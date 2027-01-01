import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Badge, Button, Card, useToast } from '../../../components/ui';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import {
  listBranches,
  deactivateBranch,
  reactivateBranch,
  deleteBranch,
} from '../api/branches.api';
import type { Branch } from '../api/branches.types';
import './branches-page.css';

/**
 * Unified Branch & Access Management workspace — no internal tabs.
 * Provides quick access to branch management and settings.
 */
export function BranchAccessUnifiedPage() {
  const { t } = useTranslation();
  const { workspace } = useWorkspace();
  const { session } = useSession();
  const { push } = useToast();
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [deactivating, setDeactivating] = useState<string | null>(null);
  const [reactivating, setReactivating] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const businessId = workspace.activeBusinessId;
  const membership = session.memberships.find((m) => m.businessId === businessId);
  const isOwner = membership?.role === 'owner';
  const _isManager = membership?.role === 'manager';

  const activeBranches = branches.filter((b) => b.isActive).length;
  const branchLimit = membership?.plan?.branchLimit ?? null;
  const _canAddBranch = isOwner && (branchLimit === null || activeBranches < branchLimit);

  const loadBranches = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const data = await listBranches(businessId);
      setBranches(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('branches.loadError');
      push(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [businessId, push, t]);

  const handleDeactivate = async (branchId: string, branchName: string) => {
    if (!confirm(t('branches.deactivateConfirm', { name: branchName }))) return;
    if (!businessId) return;

    setDeactivating(branchId);
    try {
      await deactivateBranch(businessId, branchId);
      push(t('branches.deactivated'), 'success');
      await loadBranches();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('branches.deactivateError');
      push(message, 'error');
    } finally {
      setDeactivating(null);
    }
  };

  const handleReactivate = async (branchId: string) => {
    if (!businessId) return;

    setReactivating(branchId);
    try {
      await reactivateBranch(businessId, branchId);
      push(t('branches.reactivated'), 'success');
      await loadBranches();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('branches.reactivateError');
      push(message, 'error');
    } finally {
      setReactivating(null);
    }
  };

  const handleDelete = async (branchId: string, branchName: string) => {
    if (!confirm(t('branches.deleteConfirm', { name: branchName }))) return;
    if (!businessId) return;

    setDeleting(branchId);
    try {
      await deleteBranch(businessId, branchId);
      push(t('branches.deleted'), 'success');
      await loadBranches();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('branches.deleteError');
      push(message, 'error');
    } finally {
      setDeleting(null);
    }
  };

  useEffect(() => {
    if (businessId) {
      loadBranches();
    }
  }, [businessId, loadBranches]);

  if (loading) {
    return (
      <div className="page-stack">
        <div className="loading-spinner">Loading...</div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <h1>{t('nav.branchAccess')}</h1>
          <p className="page-header__sub">{t('branches.unified.subtitle')}</p>
        </div>
      </header>

      {/* Quick Stats */}
      <section className="branches-stats-grid">
        <Card className="branches-stat-card">
          <span className="branches-stat-card__value">{activeBranches}</span>
          <span className="branches-stat-card__label">{t('branches.stat.active')}</span>
        </Card>
        <Card className="branches-stat-card">
          <span className="branches-stat-card__value">{branches.length - activeBranches}</span>
          <span className="branches-stat-card__label">{t('branches.stat.inactive')}</span>
        </Card>
        {branchLimit && (
          <Card className="branches-stat-card">
            <span className="branches-stat-card__value">{branchLimit}</span>
            <span className="branches-stat-card__label">{t('branches.stat.limit')}</span>
          </Card>
        )}
      </section>

      {/* Quick Actions */}
      <section className="branches-actions-section">
        <h2 className="branches-actions-section__title">{t('branches.unified.actions')}</h2>
        <div className="branches-actions-grid">
          <Link to="#branches-list" className="branch-action-card">
            <div className="branch-action-card__content">
              <h3 className="branch-action-card__title">{t('branches.unified.manageBranches')}</h3>
              <p className="branch-action-card__description">
                {t('branches.unified.manageBranchesDesc')}
              </p>
            </div>
            <Badge tone="info" className="branch-action-card__badge">
              {branches.length}
            </Badge>
          </Link>
          <Link to="/app/settings/branches" className="branch-action-card">
            <div className="branch-action-card__content">
              <h3 className="branch-action-card__title">{t('branches.unified.branchSettings')}</h3>
              <p className="branch-action-card__description">
                {t('branches.unified.branchSettingsDesc')}
              </p>
            </div>
          </Link>
          <Link to="/app/settings" className="branch-action-card">
            <div className="branch-action-card__content">
              <h3 className="branch-action-card__title">{t('nav.settings')}</h3>
              <p className="branch-action-card__description">Manage your business settings</p>
            </div>
          </Link>
        </div>
      </section>

      {/* Branch List with Actions */}
      <section className="branches-list-section">
        <h2 className="branches-list-section__title">{t('branches.unified.branches')}</h2>
        {branches.length === 0 ? (
          <Card className="branches-list-card">
            <p className="branches-list-card__empty">{t('branches.empty')}</p>
          </Card>
        ) : (
          <div className="branches-list">
            {branches.map((branch) => (
              <Card key={branch.id} className="branch-card">
                <div className="branch-card__header">
                  <h3>{branch.name}</h3>
                  <span className="branch-card__code">{branch.code}</span>
                  <Badge tone={branch.isActive ? 'success' : 'neutral'}>
                    {branch.isActive ? t('branches.active') : t('branches.inactive')}
                  </Badge>
                </div>
                <div className="branch-card__info">
                  <dt>{t('branches.address')}</dt>
                  <dd>{branch.addressLine1 || branch.city || '—'}</dd>
                  <dt>{t('branches.phone')}</dt>
                  <dd>{branch.phone || '—'}</dd>
                </div>
                <div className="branch-card__summary">
                  <div className="branch-summary-item">
                    <span className="branch-summary-item__label">Products</span>
                    <span className="branch-summary-item__value">—</span>
                  </div>
                  <div className="branch-summary-item">
                    <span className="branch-summary-item__label">Stock Units</span>
                    <span className="branch-summary-item__value">—</span>
                  </div>
                  <div className="branch-summary-item">
                    <span className="branch-summary-item__label">Low Stock</span>
                    <span className="branch-summary-item__value">—</span>
                  </div>
                </div>
                <div className="branch-card__actions">
                  {isOwner && branch.isActive && (
                    <Button
                      variant="secondary"
                      disabled={deactivating === branch.id}
                      onClick={() => handleDeactivate(branch.id, branch.name)}
                    >
                      {t('branches.deactivate')}
                    </Button>
                  )}
                  {isOwner && !branch.isActive && (
                    <Button
                      variant="secondary"
                      disabled={reactivating === branch.id}
                      onClick={() => handleReactivate(branch.id)}
                    >
                      {t('branches.reactivate')}
                    </Button>
                  )}
                  {isOwner && !branch.isActive && (
                    <Button
                      variant="danger"
                      disabled={deleting === branch.id}
                      onClick={() => handleDelete(branch.id, branch.name)}
                    >
                      {t('branches.delete')}
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { Card, Button, Spinner, Badge, useToast } from '../../../components/ui';
import {
  listBranches,
  deactivateBranch,
  reactivateBranch,
  deleteBranch,
} from '../api/branches.api';
import type { Branch } from '../api/branches.types';
import './branches-page.css';

export function BranchesPage() {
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
  const isManager = membership?.role === 'manager';

  const activeBranches = branches.filter((b) => b.isActive).length;
  const branchLimit = membership?.plan?.branchLimit ?? null;
  const canAddBranch = isOwner && (branchLimit === null || activeBranches < branchLimit);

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

  useEffect(() => {
    if (businessId) {
      loadBranches();
    }
  }, [businessId, loadBranches]);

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

  if (loading) {
    return <Spinner label={t('branches.loading')} />;
  }

  if (!businessId) {
    return (
      <div className="branches-page">
        <p>{t('branches.noBusiness')}</p>
      </div>
    );
  }

  // MANAGER view: show only assigned branch detail
  if (isManager && branches.length === 1 && branches[0]) {
    return (
      <div className="branches-page">
        <header className="page-header">
          <div>
            <h1>{t('branches.title')}</h1>
            <p className="page-header__sub">{t('branches.managerSub')}</p>
          </div>
        </header>
        <Card>
          <BranchCard
            branch={branches[0]}
            isOwner={false}
            onDeactivate={() => {}}
            onReactivate={() => {}}
            onDelete={() => {}}
            deactivating={false}
            reactivating={false}
            deleting={false}
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="branches-page">
      <header className="page-header">
        <div>
          <h1>{t('branches.title')}</h1>
          <p className="page-header__sub">{t('branches.sub')}</p>
        </div>
        {isOwner && <Button disabled={true}>{t('branches.add')}</Button>}
      </header>

      {!canAddBranch && isOwner && branchLimit !== null && (
        <div className="branches-quota-warning">
          <Badge tone="warning">{t('branches.quotaReached', { max: branchLimit })}</Badge>
        </div>
      )}

      <div className="branches-list">
        {branches.length === 0 ? (
          <div className="branches-empty">
            <p>{t('branches.empty')}</p>
          </div>
        ) : (
          branches.map((branch) => (
            <BranchCard
              key={branch.id}
              branch={branch}
              isOwner={isOwner}
              onDeactivate={() => handleDeactivate(branch.id, branch.name)}
              onReactivate={() => handleReactivate(branch.id)}
              onDelete={() => handleDelete(branch.id, branch.name)}
              deactivating={deactivating === branch.id}
              reactivating={reactivating === branch.id}
              deleting={deleting === branch.id}
            />
          ))
        )}
      </div>
    </div>
  );
}

interface BranchCardProps {
  branch: Branch;
  isOwner: boolean;
  onDeactivate: () => void;
  onReactivate: () => void;
  onDelete: () => void;
  deactivating: boolean;
  reactivating: boolean;
  deleting: boolean;
}

function BranchCard({
  branch,
  isOwner,
  onDeactivate,
  onReactivate,
  onDelete,
  deactivating,
  reactivating,
  deleting,
}: BranchCardProps) {
  const { t } = useTranslation();

  return (
    <Card className="branch-card">
      <div className="branch-card__header">
        <div>
          <h3>{branch.name}</h3>
          <code className="branch-card__code">{branch.code}</code>
        </div>
        <Badge tone={branch.isActive ? 'success' : 'neutral'}>
          {branch.isActive ? t('branches.active') : t('branches.inactive')}
        </Badge>
      </div>

      <div className="branch-card__info">
        {branch.addressLine1 && (
          <div>
            <dt>{t('branches.address')}</dt>
            <dd>
              {[branch.addressLine1, branch.addressLine2, branch.city, branch.region]
                .filter(Boolean)
                .join(', ')}
            </dd>
          </div>
        )}
        {branch.phone && (
          <div>
            <dt>{t('branches.phone')}</dt>
            <dd>{branch.phone}</dd>
          </div>
        )}
      </div>

      {isOwner && (
        <div className="branch-card__actions">
          {branch.isActive ? (
            <>
              <Button variant="secondary" onClick={onDeactivate} disabled={deactivating}>
                {deactivating ? t('branches.working') : t('branches.deactivate')}
              </Button>
              <Button variant="danger" onClick={onDelete} disabled={deleting}>
                {deleting ? t('branches.working') : t('branches.delete')}
              </Button>
            </>
          ) : (
            <Button onClick={onReactivate} disabled={reactivating}>
              {reactivating ? t('branches.working') : t('branches.reactivate')}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

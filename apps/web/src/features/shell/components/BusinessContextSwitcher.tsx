import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';

/**
 * Business/branch context selector for the management topbar.
 *
 * Options are the business-context service profiles filtered by the
 * session's memberships. Selecting a business selects its default branch.
 * Multi-branch businesses also get a branch selector.
 */
export function BusinessContextSwitcher() {
  const { t } = useTranslation();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  const { session } = useSession();
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);

  // Load profiles and refresh them whenever memberships change.
  useEffect(() => {
    let cancelled = false;

    void defaultBusinessContextService.listProfiles().then((list) => {
      if (!cancelled) setProfiles(list);
    });

    return () => {
      cancelled = true;
    };
  }, [session.memberships]);

  // Automatically select the first membership's business if none is active.
  const membership = session.memberships[0];

  useEffect(() => {
    if (!workspace.activeBusinessId && membership && profiles.length > 0) {
      const match = profiles.find((p) => p.businessId === membership.businessId);

      if (match) {
        setActiveBusiness(match.businessId);
        setActiveBranch(match.branchId);
      }
    }
  }, [workspace.activeBusinessId, membership, profiles, setActiveBusiness, setActiveBranch]);

  // Never expose businesses that the current session is not a member of.
  const memberIds = new Set(session.memberships.map((m) => m.businessId));
  const selectable = profiles.filter((p) => memberIds.has(p.businessId));

  const current = selectable.find((p) => p.businessId === workspace.activeBusinessId) ?? null;
  const branches = current?.branches ?? [];

  return (
    <div className="context-switcher">
      <label className="visually-hidden" htmlFor="business-select">
        {t('shell.context.business')}
      </label>

      <select
        id="business-select"
        className="context-switcher__select"
        value={workspace.activeBusinessId ?? ''}
        onChange={(e) => {
          const p = selectable.find((x) => x.businessId === e.target.value);
          setActiveBusiness(e.target.value || null);
          setActiveBranch(p?.branchId ?? null);
        }}
      >
        {selectable.length === 0 ? <option value="">{t('shell.context.none')}</option> : null}

        {selectable.map((p) => (
          <option key={p.businessId} value={p.businessId}>
            {p.businessName}
          </option>
        ))}
      </select>

      {branches.length > 1 ? (
        <select
          className="context-switcher__select context-switcher__select--branch"
          aria-label={t('shell.context.branch')}
          value={workspace.activeBranchId ?? current?.branchId ?? ''}
          onChange={(e) => setActiveBranch(e.target.value || null)}
        >
          {branches.map((b) => (
            <option key={b.branchId} value={b.branchId}>
              {b.branchName}
            </option>
          ))}
        </select>
      ) : current ? (
        <span className="context-switcher__branch">{current.branchName}</span>
      ) : null}
    </div>
  );
}

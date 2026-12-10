import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import type { BusinessProfile } from '../../dashboard/api/business-context.service';

/**
 * Business/branch context selector for the management topbar.
 *
 * Options are the business-context service profiles FILTERED by the
 * session's memberships — the demo user can only switch between businesses
 * they are a member of (all seeded demo businesses plus any business they
 * created through onboarding, per the session's membership model). Selecting
 * a business selects its default branch; multi-branch businesses get a
 * branch selector. The workspace context persists and revalidates the
 * selection, so the initial value is already resolved on mount.
 */
export function BusinessContextSwitcher() {
  const { t } = useTranslation();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  const { session } = useSession();
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);

  useEffect(() => {
    let cancelled = false;
    void defaultBusinessContextService.listProfiles().then((list) => {
      if (!cancelled) setProfiles(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-resolve profiles when memberships change (e.g. a business was just
  // created through onboarding and registered as a membership).
  useEffect(() => {
    let cancelled = false;
    void defaultBusinessContextService.listProfiles().then((list) => {
      if (!cancelled) setProfiles(list);
    });
    return () => {
      cancelled = true;
    };
  }, [session.memberships]);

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

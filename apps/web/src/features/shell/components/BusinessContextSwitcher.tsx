import { useEffect, useState } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { getServiceMode } from '../../../lib/service-mode';
import { apiGetBusinessContext } from '../../../lib/api-auth';
import { getBusinessContextService } from '../../../lib/service-factories';

/**
 * Business/branch context selector for the management topbar.
 *
 * Demo mode: options are the demo business-context profiles filtered by the
 * session's memberships (unchanged).
 *
 * API mode: options are built from the session's real memberships — each
 * business name and branch list is resolved through GET
 * /v1/businesses/{id}/context, which the server guards per membership.
 * Selecting a business/branch updates the shared workspace context.
 */

interface SwitcherBranch {
  branchId: string;
  branchName: string;
}

interface SwitcherBusiness {
  businessId: string;
  businessName: string;
  branches: SwitcherBranch[];
}

export function BusinessContextSwitcher() {
  const { t } = useTranslation();
  const { workspace, setActiveBusiness, setActiveBranch } = useWorkspace();
  const { session } = useSession();
  const [options, setOptions] = useState<SwitcherBusiness[]>([]);

  // Load options and refresh them whenever memberships change.
  useEffect(() => {
    let cancelled = false;

    if (getServiceMode() === 'api') {
      void Promise.all(
        session.memberships.map(async (m) => {
          try {
            const ctx = await apiGetBusinessContext(m.businessId);
            return {
              businessId: m.businessId,
              businessName: ctx.business.name,
              branches: ctx.branches
                .filter((b) => b.isActive)
                .map((b) => ({ branchId: b.id, branchName: b.name })),
            } satisfies SwitcherBusiness;
          } catch {
            // A membership whose context cannot be loaded (revoked mid-session,
            // transient failure) is skipped — the workspace still validates
            // selections against memberships independently.
            return null;
          }
        }),
      ).then((list) => {
        if (!cancelled) setOptions(list.filter((o): o is SwitcherBusiness => o !== null));
      });
    } else {
      void getBusinessContextService()
        .listProfiles()
        .then((list) => {
          if (cancelled) return;
          setOptions(
            list.map((p) => ({
              businessId: p.businessId,
              businessName: p.businessName,
              branches: p.branches.map((b) => ({
                branchId: b.branchId,
                branchName: b.branchName,
              })),
            })),
          );
        });
    }

    return () => {
      cancelled = true;
    };
  }, [session.memberships]);

  // Automatically select the first membership's business if none is active.
  const membership = session.memberships[0];

  useEffect(() => {
    if (!workspace.activeBusinessId && membership && options.length > 0) {
      const match = options.find((o) => o.businessId === membership.businessId) ?? options[0]!;
      setActiveBusiness(match.businessId);
      setActiveBranch(match.branches[0]?.branchId ?? null);
    }
  }, [workspace.activeBusinessId, membership, options, setActiveBusiness, setActiveBranch]);

  // Never expose businesses that the current session is not a member of.
  const memberIds = new Set(session.memberships.map((m) => m.businessId));
  const selectable = options.filter((o) => memberIds.has(o.businessId));

  const current = selectable.find((o) => o.businessId === workspace.activeBusinessId) ?? null;
  const branches = current?.branches ?? [];
  const defaultBranchId = current?.branches[0]?.branchId ?? null;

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
          const next = selectable.find((x) => x.businessId === e.target.value);
          setActiveBusiness(e.target.value || null);
          setActiveBranch(next?.branches[0]?.branchId ?? null);
        }}
      >
        {selectable.length === 0 ? <option value="">{t('shell.context.none')}</option> : null}

        {selectable.map((o) => (
          <option key={o.businessId} value={o.businessId}>
            {o.businessName}
          </option>
        ))}
      </select>

      {branches.length > 1 ? (
        <select
          className="context-switcher__select context-switcher__select--branch"
          aria-label={t('shell.context.branch')}
          value={workspace.activeBranchId ?? defaultBranchId ?? ''}
          onChange={(e) => setActiveBranch(e.target.value || null)}
        >
          {branches.map((b) => (
            <option key={b.branchId} value={b.branchId}>
              {b.branchName}
            </option>
          ))}
        </select>
      ) : current ? (
        <span className="context-switcher__branch">{current.branches[0]?.branchName}</span>
      ) : null}
    </div>
  );
}

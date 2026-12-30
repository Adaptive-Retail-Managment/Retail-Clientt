import { useEffect, useState, useRef } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useWorkspace } from '../../../app/contexts/workspace';
import { useSession } from '../../../app/contexts/session';
import { Link } from 'react-router-dom';
import { getServiceMode } from '../../../lib/service-mode';
import { apiGetBusinessContext } from '../../../lib/api-auth';
import { getBusinessContextService } from '../../../lib/service-factories';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { findPlan } from '../../subscription/api/subscription-plans';
import { useDemoPlanId, demoBranchActivatable } from '../../subscription/api/demo-plan-store';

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
  const { can } = useActivePermissions();
  const [options, setOptions] = useState<SwitcherBusiness[]>([]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDemo = getServiceMode() === 'demo';
  const planId = useDemoPlanId(workspace.activeBusinessId);
  const apiPlan = session.memberships.find(
    (m) => m.businessId === workspace.activeBusinessId,
  )?.plan;

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);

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
  const effectiveBranchId = workspace.activeBranchId ?? defaultBranchId;

  // Plan dimension: the plan's branch quota caps how many branches may be
  // ACTIVE. Existing branches are never removed or deactivated — an
  // already-active over-limit branch stays usable.
  //  - Demo: maxBranches comes from the demo plan store; over-limit branch
  //    options are disabled (the demo has no backend to enforce it).
  //  - API: branchLimit comes from the server-provided subscription summary
  //    and the backend rejects over-quota create/reactivate calls; the
  //    switcher only lists already-active branches, so nothing is disabled.
  const apiBranchLimit = isDemo ? null : (apiPlan?.branchLimit ?? null);
  const maxBranches = isDemo
    ? (findPlan(planId)?.maxBranches ?? Number.POSITIVE_INFINITY)
    : (apiBranchLimit ?? Number.POSITIVE_INFINITY);
  const overLimit = branches.length > maxBranches && maxBranches !== Number.POSITIVE_INFINITY;
  const branchLocked = (index: number, branchId: string) =>
    isDemo && !demoBranchActivatable(index, maxBranches, branchId === effectiveBranchId);

  return (
    <div className="context-switcher" ref={containerRef} data-tour="context-switcher">
      <label className="visually-hidden" htmlFor="business-select">
        {t('shell.context.business')}
      </label>

      <div className="context-switcher__field">
        <svg
          className="context-switcher__icon"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 21h18" />
          <path d="M5 21V7l7-4 7 4v14" />
          <path d="M9 9h1M9 13h1M9 17h1M14 9h1M14 13h1M14 17h1" />
        </svg>
        <select
          id="business-select"
          className="context-switcher__select"
          title={current?.businessName}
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
      </div>

      {branches.length > 1 ? (
        <div className="context-switcher__field context-switcher__field--branch">
          <svg
            className="context-switcher__icon"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="6" y1="3" x2="6" y2="15" />
            <circle cx="18" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
          <select
            className="context-switcher__select context-switcher__select--branch"
            aria-label={t('shell.context.branch')}
            title={branches.find((b) => b.branchId === effectiveBranchId)?.branchName}
            value={workspace.activeBranchId ?? defaultBranchId ?? ''}
            onChange={(e) => setActiveBranch(e.target.value || null)}
          >
            {branches.map((b, index) => {
              const locked = branchLocked(index, b.branchId);
              return (
                <option key={b.branchId} value={b.branchId} disabled={locked}>
                  {b.branchName}
                  {locked ? ` — ${t('demo.plan.branchLocked')}` : ''}
                </option>
              );
            })}
          </select>
        </div>
      ) : current ? (
        <span
          className="context-switcher__branch"
          title={current.branches[0]?.branchName}
        >
          <svg
            className="context-switcher__icon"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="6" y1="3" x2="6" y2="15" />
            <circle cx="18" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <path d="M18 9a9 9 0 0 1-9 9" />
          </svg>
          {current.branches[0]?.branchName}
        </span>
      ) : null}

      <button
        type="button"
        className="context-switcher__menu-btn"
        aria-label={t('shell.context.moreOptions')}
        aria-expanded={isMenuOpen}
        onClick={() => setIsMenuOpen((v) => !v)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="1" />
          <circle cx="12" cy="5" r="1" />
          <circle cx="12" cy="19" r="1" />
        </svg>
      </button>

      {isMenuOpen ? (
        <div className="context-switcher__menu">
          <Link
            to="/new-business"
            className="context-switcher__menu-item"
            onClick={() => setIsMenuOpen(false)}
          >
            {t('shell.context.newBusiness')}
          </Link>

          {overLimit ? (
            <div className="context-switcher__menu-item context-switcher__menu-item--disabled">
              {t('demo.plan.branchUsage', {
                used: branches.length,
                max: maxBranches === Number.POSITIVE_INFINITY ? '∞' : maxBranches,
              })}
              {can('subscription.manage') ? (
                <Link
                  to="/app/subscription"
                  className="context-switcher__menu-link"
                  onClick={() => setIsMenuOpen(false)}
                >
                  {t('demo.plan.upgradePlan')}
                </Link>
              ) : (
                <span>{t('demo.plan.contactOwnerShort')}</span>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

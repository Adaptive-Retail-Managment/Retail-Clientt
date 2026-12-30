import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getServiceMode } from '../../../lib/service-mode';
import { findPlan } from '../../subscription/api/subscription-plans';
import { useDemoPlanId } from '../../subscription/api/demo-plan-store';

/**
 * Current-plan indicator for the management topbar: a plan icon plus the
 * active business's real subscription plan name (demo plan store in demo
 * mode, server-provided membership summary in API mode). Hovering or
 * focusing reveals the full plan name and status; owners can click
 * through to /app/subscription, other roles see it read-only.
 */
export function PlanIndicator() {
  const { t } = useTranslation();
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const isDemo = getServiceMode() === 'demo';
  const demoPlanId = useDemoPlanId(workspace.activeBusinessId);

  const businessId = workspace.activeBusinessId;
  if (!businessId) return null;

  const membership = session.memberships.find((m) => m.businessId === businessId);

  let planName: string | null = null;
  let statusKey: TranslationKey | null = null;

  if (isDemo) {
    const plan = findPlan(demoPlanId);
    planName = plan ? t(plan.nameKey as TranslationKey) : null;
  } else {
    const plan = membership?.plan;
    planName = plan?.name ?? t('shell.plan.none');
    if (plan) {
      statusKey = `subscription.status.${plan.status.toLowerCase()}` as TranslationKey;
    }
  }

  if (!planName) return null;

  const statusText = statusKey ? t(statusKey) : null;

  return (
    <Link
      to="/app/subscription"
      className="app-topbar__plan"
      title={`${planName}${statusText ? ` — ${statusText}` : ''} · ${t('shell.plan.title')}`}
      aria-label={`${planName}${statusText ? `, ${statusText}` : ''} — ${t('shell.plan.title')}`}
      data-tour="plan-indicator"
    >
      <svg
        className="app-topbar__plan-icon"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 7.7l5.4-.8L12 2z" />
      </svg>
      <span className="app-topbar__plan-name">{planName}</span>
      {statusText ? <span className="app-topbar__plan-status">{statusText}</span> : null}
    </Link>
  );
}

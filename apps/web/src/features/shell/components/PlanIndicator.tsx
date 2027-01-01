import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import { Dialog } from '../../../components/ui';
import { useSession } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { getServiceMode } from '../../../lib/service-mode';
import { findPlan } from '../../subscription/api/subscription-plans';
import { useDemoPlanId } from '../../subscription/api/demo-plan-store';
import { SubscriptionPage } from '../../subscription/pages/SubscriptionPage';

/**
 * Restrained current-plan indicator for the management topbar.
 *
 * Demo mode: plan name from the demo plan store (the Demo badge already
 * communicates the simulated context). API mode: plan name + subscription
 * status from the server-provided membership summary. Clicking opens the
 * subscription action form in a workspace dialog — non-managers see the
 * same permission notice the /app/subscription page shows.
 */
export function PlanIndicator() {
  const { t } = useTranslation();
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const isDemo = getServiceMode() === 'demo';
  const demoPlanId = useDemoPlanId(workspace.activeBusinessId);
  const [open, setOpen] = useState(false);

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

  return (
    <>
      <button
        type="button"
        className="app-topbar__plan"
        title={t('shell.plan.title')}
        aria-label={t('shell.plan.title')}
        aria-haspopup="dialog"
        data-tour="plan-indicator"
        onClick={() => setOpen(true)}
      >
        <CreditCard
          width={15}
          height={15}
          strokeWidth={1.8}
          className="app-topbar__plan-icon"
          aria-hidden="true"
        />
        <span className="app-topbar__plan-name">{planName}</span>
        {statusKey ? <span className="app-topbar__plan-status">{t(statusKey)}</span> : null}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('subscription.title')}
        description={t('subscription.subtitle')}
        size="workspace"
      >
        <SubscriptionPage embedded />
      </Dialog>
    </>
  );
}

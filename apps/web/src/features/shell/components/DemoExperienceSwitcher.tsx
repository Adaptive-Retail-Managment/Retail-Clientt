import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession, roleHasPermission, type AppRole } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { NAV_ITEMS, POS_ROUTE } from '../nav';
import type { TranslationKey } from '../../../lib/i18n/en';
import { SUBSCRIPTION_PLANS, findPlan } from '../../subscription/api/subscription-plans';
import {
  setDemoPlanId,
  useDemoPlanId,
  demoPlanGateFor,
  planFeaturesInclude,
} from '../../subscription/api/demo-plan-store';

const DEMO_ROLES: readonly AppRole[] = ['owner', 'manager', 'cashier'];

export function pathAllowed(pathname: string, role: AppRole, planId: string): boolean {
  const match = NAV_ITEMS.filter(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
  ).sort((a, b) => b.to.length - a.to.length)[0];
  if (!match) return true;
  const roleOk = match.anyOf
    ? match.anyOf.some((p) => roleHasPermission(role, p))
    : match.permission
      ? roleHasPermission(role, match.permission)
      : true;
  if (!roleOk) return false;
  if (match.planFeatures && !planFeaturesInclude(planId, match.planFeatures)) {
    return false;
  }
  // Sub-route plan gates (e.g. /app/reports/purchasing) apply on top of
  // the nav item's own feature list.
  const gate = demoPlanGateFor(pathname);
  if (gate && !planFeaturesInclude(planId, gate.features)) return false;
  return true;
}

function landingFor(role: AppRole): string {
  return role === 'cashier' ? POS_ROUTE : '/app';
}

/**
 * Demo Experience switcher — plan × role preview control shown in the
 * topbar (demo mode only). Changes apply instantly: navigation, route
 * guards and plan-gated pages all re-evaluate. Demo data is preserved;
 * only the plan id (billing store) and session role change.
 */
export function DemoExperienceSwitcher() {
  const { t } = useTranslation();
  const { session, setDemoRole } = useSession();
  const { workspace } = useWorkspace();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const planId = useDemoPlanId(workspace.activeBusinessId);
  const [notice, setNotice] = useState<string | null>(null);

  const businessId = workspace.activeBusinessId;
  const role: AppRole =
    session.status === 'authenticated'
      ? (session.memberships.find((m) => m.businessId === businessId)?.role ??
        session.memberships[0]?.role ??
        'owner')
      : 'owner';

  const applyAndRedirect = (nextRole: AppRole, nextPlanId: string) => {
    if (!pathAllowed(pathname, nextRole, nextPlanId)) {
      navigate(landingFor(nextRole), { replace: true });
      setNotice(t('demo.experience.moved'));
    } else {
      setNotice(null);
    }
  };

  const onPlanChange = (nextPlanId: string) => {
    if (businessId) setDemoPlanId(businessId, nextPlanId);
    applyAndRedirect(role, nextPlanId);
  };

  const onRoleChange = (nextRole: AppRole) => {
    setDemoRole(nextRole);
    applyAndRedirect(nextRole, planId);
  };

  const plan = findPlan(planId);

  return (
    <div className="demo-switcher">
      <label className="demo-switcher__field">
        <span className="demo-switcher__label">{t('demo.experience.plan')}</span>
        <select
          className="demo-switcher__select"
          value={planId}
          onChange={(e) => onPlanChange(e.target.value)}
          aria-label={t('demo.experience.plan')}
        >
          {SUBSCRIPTION_PLANS.map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.nameKey as TranslationKey)}
            </option>
          ))}
        </select>
      </label>
      <label className="demo-switcher__field">
        <span className="demo-switcher__label">{t('demo.experience.role')}</span>
        <select
          className="demo-switcher__select"
          value={role}
          onChange={(e) => onRoleChange(e.target.value as AppRole)}
          aria-label={t('demo.experience.role')}
        >
          {DEMO_ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`auth.demo.${r}` as TranslationKey)}
            </option>
          ))}
        </select>
      </label>
      {plan ? (
        <span
          className="demo-switcher__summary"
          title={`${plan.monthlyEtb} ETB/mo · ${t(plan.taglineKey as TranslationKey)}`}
        >
          {t(plan.nameKey as TranslationKey)} · {role}
        </span>
      ) : null}
      {notice ? (
        <span className="demo-switcher__notice" role="status">
          {notice}{' '}
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label={t('demo.experience.dismiss')}
          >
            ×
          </button>
        </span>
      ) : null}
    </div>
  );
}

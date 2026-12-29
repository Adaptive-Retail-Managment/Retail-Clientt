import { useState, useRef, useEffect } from 'react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useSession, roleHasPermission, type AppRole } from '../../../app/contexts/session';
import { useWorkspace } from '../../../app/contexts/workspace';
import { NAV_ITEMS, POS_ROUTE } from '../nav';
import type { TranslationKey } from '../../../lib/i18n/en';
import { SUBSCRIPTION_PLANS } from '../../subscription/api/subscription-plans';
import {
  setDemoPlanId,
  useDemoPlanId,
  demoPlanGateFor,
  planFeaturesInclude,
} from '../../subscription/api/demo-plan-store';
import { useLocation, useNavigate } from 'react-router-dom';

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
  const gate = demoPlanGateFor(pathname);
  if (gate && !planFeaturesInclude(planId, gate.features)) return false;
  return true;
}

function landingFor(role: AppRole): string {
  return role === 'cashier' ? POS_ROUTE : '/app';
}

/**
 * Compact dropdown for demo mode controls (plan + role).
 * Replaces the inline demo badge and experience switcher with a single button.
 */
export function DemoModeDropdown() {
  const { t } = useTranslation();
  const { session, setDemoRole } = useSession();
  const { workspace } = useWorkspace();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const planId = useDemoPlanId(workspace.activeBusinessId);
  const [isOpen, setIsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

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

  const currentPlan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);

  return (
    <div className="demo-mode-dropdown" ref={containerRef}>
      <button
        type="button"
        className="app-topbar__demo app-topbar__demo--dropdown"
        aria-label={t('shell.demo.title')}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
      >
        {t('shell.demo.badge')}
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="demo-mode-dropdown__chevron"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {isOpen ? (
        <div className="demo-mode-dropdown__menu">
          <div className="demo-mode-dropdown__section">
            <label className="demo-mode-dropdown__label">{t('demo.experience.plan')}</label>
            <select
              className="demo-mode-dropdown__select"
              value={planId}
              onChange={(e) => onPlanChange(e.target.value)}
            >
              {SUBSCRIPTION_PLANS.map((p) => (
                <option key={p.id} value={p.id}>
                  {t(p.nameKey as TranslationKey)}
                </option>
              ))}
            </select>
          </div>

          <div className="demo-mode-dropdown__section">
            <label className="demo-mode-dropdown__label">{t('demo.experience.role')}</label>
            <select
              className="demo-mode-dropdown__select"
              value={role}
              onChange={(e) => onRoleChange(e.target.value as AppRole)}
            >
              {DEMO_ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`auth.demo.${r}` as TranslationKey)}
                </option>
              ))}
            </select>
          </div>

          {notice ? (
            <div className="demo-mode-dropdown__notice" role="status">
              {notice}{' '}
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label={t('demo.experience.dismiss')}
              >
                ×
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

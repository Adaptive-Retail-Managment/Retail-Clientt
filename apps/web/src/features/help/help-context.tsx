import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSession } from '../../app/contexts/session';
import { useWorkspace } from '../../app/contexts/workspace';
import { useActivePermissions } from '../../app/hooks/use-permissions';
import { getServiceMode } from '../../lib/service-mode';
import { getBusinessContextService } from '../../lib/service-factories';
import { demoPlanAllows } from '../../features/subscription/api/demo-plan-store';
import { apiPlanAllows } from '../../features/subscription/api/plan-entitlements';
import type { IndustryId } from '../onboarding/api/onboarding.service';
import { loadHelpStorage, saveHelpStorage } from './lib/help-storage';
import { HELP_TOURS, getTourById } from './content/tours';
import { HELP_TUTORIALS } from './content/tutorials';
import { HELP_TROUBLESHOOTS } from './content/troubleshooting';
import { HELP_FAQS } from './content/faqs';
import {
  EMPTY_HELP_STORAGE,
  type HelpFaqDef,
  type HelpRole,
  type HelpStorageState,
  type HelpTutorialDef,
  type HelpTroubleshootDef,
  type TourDef,
  type TourId,
} from './types';

/**
 * Help system runtime: role/industry-aware visibility, per-user persisted
 * progress, active guided-tour state and the Help Center panel toggle.
 *
 * Mounted once in App.tsx above the router — it holds state only. The
 * visible pieces (tour overlay spotlight, help panel) are rendered by
 * <HelpOverlays/> inside each app shell so they can use router hooks.
 *
 * Role mapping: the session's AppRole covers owner/manager/cashier for the
 * active business. PLATFORM_OWNER is a platform-level flag with no business
 * membership requirement — users with that flag additionally see
 * platform-scoped help even when they also hold a business role.
 */

interface HelpContextValue {
  /** False until persisted progress has been read from storage. */
  ready: boolean;
  /** Effective business role for help filtering (null = no membership). */
  role: HelpRole | null;
  /** True when the signed-in user holds the platform-owner platform role. */
  isPlatformOwner: boolean;
  /** Industry of the active business (null while loading/unknown). */
  industry: IndustryId | null;
  storage: HelpStorageState;
  /** Tours this user may see/start right now (role + permission + plan). */
  visibleTours: readonly TourDef[];
  visibleTutorials: readonly HelpTutorialDef[];
  visibleFaqs: readonly HelpFaqDef[];
  visibleTroubleshoots: readonly HelpTroubleshootDef[];
  activeTour: TourDef | null;
  stepIndex: number;
  canSeeTour: (tour: TourDef) => boolean;
  startTour: (tourId: TourId) => boolean;
  exitTour: (options?: { skipped?: boolean }) => void;
  nextStep: () => void;
  prevStep: () => void;
  restartTour: () => void;
  skipTour: () => void;
  helpCenterOpen: boolean;
  /** Content id (tutorial / faq / troubleshoot) to focus when the Help Center opens. */
  helpCenterContentId: string | null;
  openHelpCenter: (contentId?: string) => void;
  closeHelpCenter: () => void;
  markContentViewed: (contentId: string) => void;
}

const HelpContext = createContext<HelpContextValue | null>(null);

function roleForMembership(
  session: ReturnType<typeof useSession>['session'],
  businessId: string | null,
): HelpRole | null {
  const membership = businessId
    ? session.memberships.find((m) => m.businessId === businessId)
    : session.memberships[0];
  return membership?.role ?? null;
}

export function HelpProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const { workspace } = useWorkspace();
  const { can } = useActivePermissions();
  const businessId = workspace.activeBusinessId;
  const userId = session.status === 'authenticated' ? (session.user?.id ?? null) : null;
  const isPlatformOwner = session.user?.platformRole === 'PLATFORM_OWNER';

  const [storage, setStorage] = useState<HelpStorageState>(() => loadHelpStorage(userId));
  const [ready, setReady] = useState(false);
  const [industry, setIndustry] = useState<IndustryId | null>(null);
  const [activeTourId, setActiveTourId] = useState<TourId | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [helpCenterOpen, setHelpCenterOpen] = useState(false);
  const [helpCenterContentId, setHelpCenterContentId] = useState<string | null>(null);
  const industryCache = useRef(new Map<string, IndustryId | null>());

  // (Re)load persisted progress whenever the signed-in user changes.
  useEffect(() => {
    setStorage(loadHelpStorage(userId));
    setReady(true);
  }, [userId]);

  const persist = useCallback(
    (next: HelpStorageState) => {
      setStorage(next);
      saveHelpStorage(userId, next);
    },
    [userId],
  );

  // Resolve the active business's industry for industry-specific guidance.
  useEffect(() => {
    if (!businessId) {
      setIndustry(null);
      return;
    }
    if (industryCache.current.has(businessId)) {
      setIndustry(industryCache.current.get(businessId) ?? null);
      return;
    }
    let cancelled = false;
    getBusinessContextService()
      .getContext(businessId)
      .then((profile) => {
        industryCache.current.set(businessId, profile.industry);
        if (!cancelled) setIndustry(profile.industry);
      })
      .catch(() => {
        industryCache.current.set(businessId, null);
        if (!cancelled) setIndustry(null);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const membership = businessId
    ? session.memberships.find((m) => m.businessId === businessId)
    : session.memberships[0];
  const role = roleForMembership(session, businessId);

  const planAllows = useCallback(
    (features?: readonly string[]) => {
      if (!features || features.length === 0) return true;
      if (getServiceMode() === 'demo') {
        return demoPlanAllows(businessId, features);
      }
      return apiPlanAllows(membership?.plan, features);
    },
    [businessId, membership?.plan],
  );

  const canSeeTour = useCallback(
    (tour: TourDef) => {
      // Signed-out visitors (e.g. the registration page) only see
      // guest-scoped tours; permission/plan checks don't apply to them.
      if (role === null) return (tour.roles as readonly string[]).includes('guest');
      if (!tour.roles.includes(role)) return false;
      if (tour.requiredAnyPermissions && !tour.requiredAnyPermissions.some((p) => can(p))) {
        return false;
      }
      if (tour.planFeatures && !planAllows(tour.planFeatures)) return false;
      return true;
    },
    [role, can, planAllows],
  );

  const visibleTours = useMemo(() => HELP_TOURS.filter(canSeeTour), [canSeeTour]);

  const contentVisibleToRole = useCallback(
    (roles: readonly HelpRole[]) =>
      (role !== null && roles.includes(role)) ||
      (isPlatformOwner && roles.includes('platform_owner')),
    [role, isPlatformOwner],
  );

  const visibleTutorials = useMemo(
    () => HELP_TUTORIALS.filter((tutorial) => contentVisibleToRole(tutorial.roles)),
    [contentVisibleToRole],
  );

  const visibleFaqs = useMemo(
    () => HELP_FAQS.filter((faq) => contentVisibleToRole(faq.roles)),
    [contentVisibleToRole],
  );

  const visibleTroubleshoots = useMemo(
    () => HELP_TROUBLESHOOTS.filter((entry) => contentVisibleToRole(entry.roles)),
    [contentVisibleToRole],
  );

  const activeTour = activeTourId ? (getTourById(activeTourId) ?? null) : null;

  const persistProgress = useCallback(
    (tourId: TourId, index: number) => {
      persist({
        ...storage,
        tourProgress: { ...storage.tourProgress, [tourId]: index },
      });
    },
    [persist, storage],
  );

  const startTour = useCallback(
    (tourId: TourId): boolean => {
      const tour = getTourById(tourId);
      if (!tour || !canSeeTour(tour)) return false;
      // Resume where the user left off unless the tour was finished/skipped.
      const saved = storage.tourProgress[tourId];
      const resumable =
        saved !== undefined &&
        !storage.completedTours.includes(tourId) &&
        !storage.skippedTours.includes(tourId);
      const index = resumable ? Math.min(saved, tour.steps.length - 1) : 0;
      setActiveTourId(tourId);
      setStepIndex(index);
      setHelpCenterOpen(false);
      return true;
    },
    [canSeeTour, storage],
  );

  const exitTour = useCallback(
    (options?: { skipped?: boolean }) => {
      if (!activeTourId) return;
      const tourId = activeTourId;
      setActiveTourId(null);
      setStepIndex(0);
      if (options?.skipped) {
        persist({
          ...storage,
          skippedTours: storage.skippedTours.includes(tourId)
            ? storage.skippedTours
            : [...storage.skippedTours, tourId],
          tourProgress: { ...storage.tourProgress, [tourId]: 0 },
        });
      }
    },
    [activeTourId, persist, storage],
  );

  const finishTour = useCallback(() => {
    if (!activeTourId) return;
    const tourId = activeTourId;
    persist({
      ...storage,
      completedTours: storage.completedTours.includes(tourId)
        ? storage.completedTours
        : [...storage.completedTours, tourId],
      tourProgress: { ...storage.tourProgress, [tourId]: 0 },
    });
    setActiveTourId(null);
    setStepIndex(0);
  }, [activeTourId, persist, storage]);

  const goToStep = useCallback(
    (index: number) => {
      if (!activeTour) return;
      const clamped = Math.max(0, Math.min(index, activeTour.steps.length - 1));
      setStepIndex(clamped);
      persistProgress(activeTour.id, clamped);
    },
    [activeTour, persistProgress],
  );

  const nextStep = useCallback(() => {
    if (!activeTour) return;
    if (stepIndex >= activeTour.steps.length - 1) {
      finishTour();
      return;
    }
    goToStep(stepIndex + 1);
  }, [activeTour, stepIndex, finishTour, goToStep]);

  const prevStep = useCallback(() => {
    goToStep(stepIndex - 1);
  }, [goToStep, stepIndex]);

  const restartTour = useCallback(() => {
    if (!activeTour) return;
    setStepIndex(0);
    persistProgress(activeTour.id, 0);
  }, [activeTour, persistProgress]);

  const skipTour = useCallback(() => {
    exitTour({ skipped: true });
  }, [exitTour]);

  const openHelpCenter = useCallback((contentId?: string) => {
    setHelpCenterContentId(contentId ?? null);
    setHelpCenterOpen(true);
    setActiveTourId(null);
    setStepIndex(0);
  }, []);

  const closeHelpCenter = useCallback(() => setHelpCenterOpen(false), []);

  const markContentViewed = useCallback(
    (contentId: string) => {
      if (storage.viewedArticles.includes(contentId)) return;
      persist({
        ...storage,
        viewedArticles: [...storage.viewedArticles, contentId],
      });
    },
    [persist, storage],
  );

  const value = useMemo<HelpContextValue>(
    () => ({
      ready,
      role,
      isPlatformOwner,
      industry,
      storage,
      visibleTours,
      visibleTutorials,
      visibleFaqs,
      visibleTroubleshoots,
      activeTour,
      stepIndex,
      canSeeTour,
      startTour,
      exitTour,
      nextStep,
      prevStep,
      restartTour,
      skipTour,
      helpCenterOpen,
      helpCenterContentId,
      openHelpCenter,
      closeHelpCenter,
      markContentViewed,
    }),
    [
      ready,
      role,
      isPlatformOwner,
      industry,
      storage,
      visibleTours,
      visibleTutorials,
      visibleFaqs,
      visibleTroubleshoots,
      activeTour,
      stepIndex,
      canSeeTour,
      startTour,
      exitTour,
      nextStep,
      prevStep,
      restartTour,
      skipTour,
      helpCenterOpen,
      helpCenterContentId,
      openHelpCenter,
      closeHelpCenter,
      markContentViewed,
    ],
  );

  return <HelpContext.Provider value={value}>{children}</HelpContext.Provider>;
}

/**
 * Safe no-op fallback for components rendered outside <HelpProvider>
 * (e.g. unit tests mounting a page in isolation). Production always wraps
 * the app in the provider, so help features stay fully functional there.
 */
const NOOP_HELP: HelpContextValue = {
  ready: true,
  role: null,
  isPlatformOwner: false,
  industry: null,
  storage: EMPTY_HELP_STORAGE,
  visibleTours: [],
  visibleTutorials: [],
  visibleFaqs: [],
  visibleTroubleshoots: [],
  activeTour: null,
  stepIndex: 0,
  canSeeTour: () => false,
  startTour: () => false,
  exitTour: () => {},
  nextStep: () => {},
  prevStep: () => {},
  restartTour: () => {},
  skipTour: () => {},
  helpCenterOpen: false,
  helpCenterContentId: null,
  openHelpCenter: () => {},
  closeHelpCenter: () => {},
  markContentViewed: () => {},
};

export function useHelp(): HelpContextValue {
  return useContext(HelpContext) ?? NOOP_HELP;
}

import type { BranchInfo, BusinessInfo, IndustryId } from '../api/onboarding.service';

/**
 * Onboarding draft persistence — localStorage-backed so a refresh or
 * accidental navigation doesn't lose entered data. This is demo-only
 * convenience state, NOT business data: it is cleared on successful submit
 * and never sent anywhere.
 */

export interface OnboardingDraft {
  step: 'business' | 'industry' | 'branch' | 'preferences' | 'review';
  business: BusinessInfo;
  industry: IndustryId | null;
  branch: BranchInfo;
  savedAt: string;
}

const STORAGE_KEY = 'arp.onboarding.draft.v1';

export function loadOnboardingDraft(): OnboardingDraft | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OnboardingDraft;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.business ||
      !parsed.branch ||
      typeof parsed.step !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(draft: Omit<OnboardingDraft, 'savedAt'>): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...draft, savedAt: new Date().toISOString() }),
    );
  } catch {
    // Storage full/blocked — onboarding still works without persistence.
  }
}

export function clearOnboardingDraft(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

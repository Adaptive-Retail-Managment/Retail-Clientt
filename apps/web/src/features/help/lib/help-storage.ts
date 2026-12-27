import { EMPTY_HELP_STORAGE, type HelpStorageState, type TourId } from '../types';
import { getServiceMode } from '../../../lib/service-mode';

/**
 * Help-system persistence.
 *
 * Two scopes, both namespaced by service mode so demo and API progress never
 * mix, and by user id so one account's progress never leaks to another:
 *
 *  - `arp.help.v1.{mode}.{userId}` — tour/article progress. Tours are
 *    role-scoped but not business-scoped: learning "how POS works" once is
 *    legitimately done for every business the user operates.
 *  - `arp.help.checklist.v1.{mode}.{userId}.{businessId}` — getting-started
 *    checklist preferences for ONE business: dismissal, optional-item skips
 *    and page-visit markers. Completion itself is never stored — it is
 *    always re-derived from live service data.
 *
 * Storage failures (private mode, quota) degrade to in-memory defaults —
 * the help system must never break the app.
 */

function userScope(userId: string | null | undefined): string {
  return userId ?? 'anonymous';
}

function helpKey(scope: string): string {
  return `arp.help.v1.${getServiceMode()}.${scope}`;
}

export function checklistKey(scope: string, businessId: string): string {
  return `arp.help.checklist.v1.${getServiceMode()}.${scope}.${businessId}`;
}

export function loadHelpStorage(userId: string | null | undefined): HelpStorageState {
  try {
    const raw = window.localStorage.getItem(helpKey(userScope(userId)));
    if (!raw) return EMPTY_HELP_STORAGE;
    const parsed = JSON.parse(raw) as Partial<HelpStorageState>;
    return {
      ...EMPTY_HELP_STORAGE,
      ...parsed,
      checklistVisited: { ...(parsed.checklistVisited ?? {}) },
      tourProgress: { ...(parsed.tourProgress ?? {}) },
    };
  } catch {
    return EMPTY_HELP_STORAGE;
  }
}

export function saveHelpStorage(userId: string | null | undefined, state: HelpStorageState): void {
  try {
    window.localStorage.setItem(helpKey(userScope(userId)), JSON.stringify(state));
  } catch {
    // Storage blocked — progress stays in memory for this session.
  }
}

export function isTourCompleted(
  state: HelpStorageState,
  tourId: TourId,
): boolean {
  return state.completedTours.includes(tourId);
}

export function isTourSkipped(state: HelpStorageState, tourId: TourId): boolean {
  return state.skippedTours.includes(tourId);
}

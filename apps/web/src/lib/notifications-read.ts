/**
 * Read/unread state for the notifications center. Local-only persistence —
 * no backend exists yet; keys are scoped per business + user so switching
 * workspace never leaks read state.
 */

const PREFIX = 'arp.notifications.read.';

function key(businessId: string, userId: string): string {
  return `${PREFIX}${businessId}.${userId}`;
}

export function getReadIds(businessId: string, userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(key(businessId, userId));
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function save(businessId: string, userId: string, ids: Set<string>): void {
  try {
    // Cap stored ids — notification ids are condition-derived and bounded.
    localStorage.setItem(key(businessId, userId), JSON.stringify([...ids].slice(-500)));
  } catch {
    // Storage full/blocked — read state simply won't persist.
  }
}

export function markRead(businessId: string, userId: string, ids: string[]): void {
  const set = getReadIds(businessId, userId);
  for (const id of ids) set.add(id);
  save(businessId, userId, set);
}

export function markAllRead(businessId: string, userId: string, ids: string[]): void {
  save(businessId, userId, new Set(ids));
}

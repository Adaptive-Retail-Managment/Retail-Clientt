/**
 * Public desktop-release manifest served from /desktop-release.json.
 * This is the single source of truth the website uses to decide whether a
 * real installer download can be offered. When `available` is false the UI
 * must say so honestly — never render a fake download button.
 */
export interface DesktopRelease {
  product: string;
  version: string;
  platform: string;
  available: boolean;
  downloadUrl: string | null;
  fileName: string | null;
  sha256: string | null;
  releaseNotesUrl: string | null;
  minOs: string;
  notes?: string;
  updatedAt: string;
}

export async function fetchDesktopRelease(
  fetchImpl: typeof fetch = fetch,
): Promise<DesktopRelease | null> {
  try {
    const res = await fetchImpl('/desktop-release.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<DesktopRelease>;
    if (typeof data.available !== 'boolean' || typeof data.version !== 'string') return null;
    // A release is only offerable when a real HTTPS URL exists.
    const downloadable =
      data.available === true &&
      typeof data.downloadUrl === 'string' &&
      data.downloadUrl.startsWith('https://');
    return { ...(data as DesktopRelease), available: downloadable };
  } catch {
    return null;
  }
}

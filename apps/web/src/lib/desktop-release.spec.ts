import { describe, expect, it, vi } from 'vitest';
import { fetchDesktopRelease } from './desktop-release';

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe('fetchDesktopRelease', () => {
  it('returns null when the manifest cannot be fetched', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await fetchDesktopRelease(fetchImpl as unknown as typeof fetch)).toBeNull();
  });

  it('returns null on a non-OK response', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, false));
    expect(await fetchDesktopRelease(fetchImpl as unknown as typeof fetch)).toBeNull();
  });

  it('keeps a release downloadable only with a real https URL', async () => {
    const manifest = {
      product: 'Adaptive Retail Desktop',
      version: '0.1.0',
      platform: 'windows-x64',
      available: true,
      downloadUrl: 'https://releases.example.com/Adaptive-Retail-Setup-0.1.0.exe',
      fileName: 'Adaptive-Retail-Setup-0.1.0.exe',
      sha256: null,
      releaseNotesUrl: null,
      minOs: 'Windows 10 (64-bit)',
      updatedAt: '2025-01-01T00:00:00Z',
    };
    const fetchImpl = vi.fn(async () => jsonResponse(manifest));
    const release = await fetchDesktopRelease(fetchImpl as unknown as typeof fetch);
    expect(release?.available).toBe(true);
    expect(release?.downloadUrl).toContain('https://');
  });

  it('downgrades available=true without an https URL to unavailable', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        product: 'x',
        version: '0.1.0',
        platform: 'windows-x64',
        available: true,
        downloadUrl: 'http://insecure.example.com/app.exe',
        minOs: 'Windows 10',
        updatedAt: '2025-01-01T00:00:00Z',
      }),
    );
    const release = await fetchDesktopRelease(fetchImpl as unknown as typeof fetch);
    expect(release?.available).toBe(false);
  });
});

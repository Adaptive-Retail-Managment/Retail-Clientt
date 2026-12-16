import { beforeEach, describe, expect, it, vi } from 'vitest';

const handlers = new Map<string, (...args: unknown[]) => unknown>();
const trustedEvent = { senderFrame: { url: 'file:///app/index.html' } };

vi.mock('electron', () => ({
  app: { getVersion: () => '0.1.0', getName: () => 'Adaptive Retail' },
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers.set(channel, fn);
    },
  },
}));

import { bindUpdateEvents, registerUpdateHandler, type UpdateAutoUpdater } from './update';
import { IPC_CHANNELS } from '../contracts';

const context = { prodFileUrl: 'file:///app/index.html' };

function fakeUpdater(overrides: Partial<UpdateAutoUpdater> = {}) {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const updater: UpdateAutoUpdater = {
    checkForUpdates: vi.fn(async () => ({ updateInfo: { version: '0.2.0' } })),
    downloadUpdate: vi.fn(async () => []),
    quitAndInstall: vi.fn(),
    on: (event: string, listener: (...args: unknown[]) => void) => {
      listeners.set(event, listener);
      return updater;
    },
    ...overrides,
  };
  return { updater, listeners };
}

function depsFor(
  updater: UpdateAutoUpdater,
  opts: { isPackaged?: boolean; platform?: NodeJS.Platform } = {},
) {
  const broadcast = vi.fn();
  return {
    broadcast,
    deps: {
      getUpdater: async () => ({ autoUpdater: updater }),
      broadcast,
      isPackaged: opts.isPackaged ?? true,
      platform: opts.platform ?? 'win32',
    },
  };
}

beforeEach(() => handlers.clear());

describe('registerUpdateHandler', () => {
  it('reports dev builds as unsupported without touching the updater', async () => {
    const { updater } = fakeUpdater();
    const { deps } = depsFor(updater, { isPackaged: false });
    registerUpdateHandler(context, deps);
    const result = (await handlers.get(IPC_CHANNELS.checkForUpdates)!(trustedEvent)) as {
      supported: boolean;
      reason?: string;
    };
    expect(result.supported).toBe(false);
    expect(result.reason).toBe('dev-build');
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('reports an available update with its version', async () => {
    const { updater } = fakeUpdater();
    const { deps } = depsFor(updater);
    registerUpdateHandler(context, deps);
    const result = (await handlers.get(IPC_CHANNELS.checkForUpdates)!(trustedEvent)) as {
      supported: boolean;
      updateAvailable: boolean;
      latestVersion?: string;
    };
    expect(result).toMatchObject({
      supported: true,
      updateAvailable: true,
      latestVersion: '0.2.0',
    });
  });

  it('refuses downloads and installs on non-Windows platforms', async () => {
    const { updater } = fakeUpdater();
    const { deps } = depsFor(updater, { platform: 'linux' });
    registerUpdateHandler(context, deps);
    const dl = (await handlers.get(IPC_CHANNELS.downloadUpdate)!(trustedEvent)) as {
      started: boolean;
    };
    const inst = handlers.get(IPC_CHANNELS.installUpdate)!(trustedEvent) as { installing: boolean };
    expect(dl.started).toBe(false);
    expect(inst.installing).toBe(false);
    expect(updater.downloadUpdate).not.toHaveBeenCalled();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
  });

  it('rejects calls from untrusted sender frames', async () => {
    const { updater } = fakeUpdater();
    const { deps } = depsFor(updater);
    registerUpdateHandler(context, deps);
    await expect(
      handlers.get(IPC_CHANNELS.checkForUpdates)!({ senderFrame: { url: 'https://evil.example' } }),
    ).rejects.toThrow('untrusted sender frame');
  });
});

describe('bindUpdateEvents', () => {
  it('maps updater lifecycle events to renderer events', async () => {
    const { updater, listeners } = fakeUpdater();
    const { deps } = depsFor(updater);
    bindUpdateEvents(deps);
    await new Promise((r) => setTimeout(r, 0)); // let the lazy getUpdater resolve
    listeners.get('update-available')!({ version: '0.2.0' });
    listeners.get('download-progress')!({ percent: 42.5 });
    listeners.get('update-downloaded')!({ version: '0.2.0' });
    listeners.get('error')!(new Error('boom'));
    expect(deps.broadcast).toHaveBeenCalledWith({ type: 'available', version: '0.2.0' });
    expect(deps.broadcast).toHaveBeenCalledWith({ type: 'progress', percent: 42.5 });
    expect(deps.broadcast).toHaveBeenCalledWith({ type: 'downloaded', version: '0.2.0' });
    expect(deps.broadcast).toHaveBeenCalledWith({ type: 'error', message: 'boom' });
  });

  it('does nothing for unpackaged builds', async () => {
    const { updater } = fakeUpdater();
    const { deps } = depsFor(updater, { isPackaged: false });
    bindUpdateEvents(deps);
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.broadcast).not.toHaveBeenCalled();
  });
});

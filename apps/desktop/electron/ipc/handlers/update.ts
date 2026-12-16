import { app, ipcMain } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import type { UpdateCheckResult, UpdateEvent } from '../contracts';
import { IPC_CHANNELS } from '../contracts';
import { assertTrustedSender, type HandlerContext } from './app-info';

/** Minimal structural surface of electron-updater's autoUpdater we rely on. */
export interface UpdateAutoUpdater {
  checkForUpdates: () => Promise<{ updateInfo?: { version?: string } } | null>;
  downloadUpdate: () => Promise<unknown>;
  quitAndInstall: () => void;
  on: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

export interface UpdateDependencies {
  /** Lazy import of electron-updater so dev/unpackaged runs never load it. */
  getUpdater: () => Promise<{ autoUpdater: UpdateAutoUpdater }>;
  /** Pushed to the trusted renderer on every update lifecycle event. */
  broadcast: (event: UpdateEvent) => void;
  isPackaged: boolean;
  platform: NodeJS.Platform;
}

/**
 * Thin IPC surface over electron-updater. All signature/manifest verification,
 * differential-download integrity checks and code-signing validation happen
 * inside electron-updater in the main process — the renderer only sees typed
 * status events and can never supply a package URL or signature.
 */
export function registerUpdateHandler(context: HandlerContext, deps: UpdateDependencies): void {
  ipcMain.handle(IPC_CHANNELS.checkForUpdates, async (event: IpcMainInvokeEvent) => {
    assertTrustedSender(event, context);
    const currentVersion = app.getVersion();
    const base = { currentVersion };
    if (!deps.isPackaged) {
      return {
        supported: false,
        updateAvailable: false,
        reason: 'dev-build',
        ...base,
      } satisfies UpdateCheckResult;
    }
    if (deps.platform !== 'win32') {
      return {
        supported: false,
        updateAvailable: false,
        reason: 'unsupported-platform',
        ...base,
      } satisfies UpdateCheckResult;
    }
    try {
      const { autoUpdater } = await deps.getUpdater();
      const result = await autoUpdater.checkForUpdates();
      const latestVersion = result?.updateInfo?.version;
      return {
        supported: true,
        updateAvailable: Boolean(latestVersion && latestVersion !== currentVersion),
        latestVersion,
        ...base,
      } satisfies UpdateCheckResult;
    } catch {
      return {
        supported: true,
        updateAvailable: false,
        reason: 'error',
        ...base,
      } satisfies UpdateCheckResult;
    }
  });

  ipcMain.handle(IPC_CHANNELS.downloadUpdate, async (event: IpcMainInvokeEvent) => {
    assertTrustedSender(event, context);
    if (!deps.isPackaged || deps.platform !== 'win32') return { started: false };
    const { autoUpdater } = await deps.getUpdater();
    void autoUpdater.downloadUpdate();
    return { started: true };
  });

  ipcMain.handle(IPC_CHANNELS.installUpdate, (event: IpcMainInvokeEvent) => {
    assertTrustedSender(event, context);
    if (!deps.isPackaged || deps.platform !== 'win32') return { installing: false };
    // Only callable after 'update-downloaded' reached the renderer; quitting
    // and swapping the install is atomic and preserves userData (pending
    // offline sales live under the app's userData partition).
    void deps.getUpdater().then(({ autoUpdater }) => autoUpdater.quitAndInstall());
    return { installing: true };
  });
}

export function bindUpdateEvents(deps: UpdateDependencies): void {
  if (!deps.isPackaged || deps.platform !== 'win32') return;
  void deps.getUpdater().then(({ autoUpdater }) => {
    autoUpdater.on('checking-for-update', () => deps.broadcast({ type: 'checking' }));
    autoUpdater.on('update-available', (info: unknown) => {
      const version = (info as { version?: string })?.version ?? '';
      deps.broadcast({ type: 'available', version });
    });
    autoUpdater.on('update-not-available', () => deps.broadcast({ type: 'not-available' }));
    autoUpdater.on('download-progress', (progress: unknown) => {
      const percent = (progress as { percent?: number })?.percent;
      if (typeof percent === 'number') deps.broadcast({ type: 'progress', percent });
    });
    autoUpdater.on('update-downloaded', (info: unknown) => {
      const version = (info as { version?: string })?.version ?? '';
      deps.broadcast({ type: 'downloaded', version });
    });
    autoUpdater.on('error', (err: unknown) => {
      deps.broadcast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Update failed',
      });
    });
  });
}

/**
 * Shared desktop-bridge contract types.
 *
 * Single source of truth for the API surface exposed by the Electron preload
 * (`apps/desktop/electron/preload/preload.ts`) and consumed by the renderer
 * (`window.desktop`). IPC channel names themselves live only in
 * `apps/desktop/electron/ipc/contracts.ts` — this package intentionally
 * contains types only so it is safe to import from both Node (main/preload)
 * and DOM (renderer) code.
 */

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
}

/** Runtime configuration resolved by the Electron main process. */
export interface RuntimeConfig {
  /** Absolute API base URL for packaged builds, or null when not configured. */
  apiBaseUrl: string | null;
  /** 'development' | 'production' as resolved by the main process. */
  environment: 'development' | 'production';
  /** True when the renderer is loaded from the packaged file bundle. */
  isPackaged: boolean;
}

/** Result of an update check — never exposes feed internals or secrets. */
export interface UpdateCheckResult {
  /** False when updates are unavailable (dev build, no feed configured). */
  supported: boolean;
  currentVersion: string;
  /** True when a newer signed release was found on the configured feed. */
  updateAvailable: boolean;
  /** Version of the available update, when known. */
  latestVersion?: string;
  /** Machine-readable reason when supported is false. */
  reason?: 'dev-build' | 'no-feed' | 'unsupported-platform' | 'error';
}

export type UpdateEvent =
  | { type: 'checking' }
  | { type: 'available'; version: string }
  | { type: 'not-available'; version?: string }
  | { type: 'progress'; percent: number }
  | { type: 'downloaded'; version: string }
  | { type: 'error'; message: string };

/** The complete, frozen surface exposed on `window.desktop`. */
export interface DesktopApi {
  getAppInfo: () => Promise<AppInfo>;
  getRuntimeConfig: () => Promise<RuntimeConfig>;
  /** Opens an allowlisted external https URL in the system browser. */
  openExternal: (url: string) => Promise<{ opened: boolean }>;
  /** Check the configured release feed for a newer signed build. */
  checkForUpdates: () => Promise<UpdateCheckResult>;
  /** Download the available update (integrity-verified by electron-updater). */
  downloadUpdate: () => Promise<{ started: boolean }>;
  /** Quit and install the downloaded update. */
  installUpdate: () => Promise<{ installing: boolean }>;
  /** Subscribe to main-process update progress events. Returns unsubscribe. */
  onUpdateEvent: (listener: (event: UpdateEvent) => void) => () => void;
}

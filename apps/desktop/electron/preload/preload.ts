import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type AppInfo,
  type DesktopApi,
  type RuntimeConfig,
  type UpdateCheckResult,
  type UpdateEvent,
} from '../ipc/contracts';
import { assertAllowedChannel } from './allowed-channels';

const api: DesktopApi = {
  getAppInfo: (): Promise<AppInfo> => {
    assertAllowedChannel(IPC_CHANNELS.getAppInfo);
    return ipcRenderer.invoke(IPC_CHANNELS.getAppInfo);
  },
  getRuntimeConfig: (): Promise<RuntimeConfig> => {
    assertAllowedChannel(IPC_CHANNELS.getRuntimeConfig);
    return ipcRenderer.invoke(IPC_CHANNELS.getRuntimeConfig);
  },
  openExternal: (url: string): Promise<{ opened: boolean }> => {
    assertAllowedChannel(IPC_CHANNELS.openExternal);
    return ipcRenderer.invoke(IPC_CHANNELS.openExternal, url);
  },
  checkForUpdates: (): Promise<UpdateCheckResult> => {
    assertAllowedChannel(IPC_CHANNELS.checkForUpdates);
    return ipcRenderer.invoke(IPC_CHANNELS.checkForUpdates);
  },
  downloadUpdate: (): Promise<{ started: boolean }> => {
    assertAllowedChannel(IPC_CHANNELS.downloadUpdate);
    return ipcRenderer.invoke(IPC_CHANNELS.downloadUpdate);
  },
  installUpdate: (): Promise<{ installing: boolean }> => {
    assertAllowedChannel(IPC_CHANNELS.installUpdate);
    return ipcRenderer.invoke(IPC_CHANNELS.installUpdate);
  },
  onUpdateEvent: (listener: (event: UpdateEvent) => void): (() => void) => {
    assertAllowedChannel(IPC_CHANNELS.updateEvent);
    const wrapped = (_e: Electron.IpcRendererEvent, payload: UpdateEvent): void =>
      listener(payload);
    ipcRenderer.on(IPC_CHANNELS.updateEvent, wrapped);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.updateEvent, wrapped);
  },
};

// Only this explicit, frozen surface is exposed to the renderer. No raw
// ipcRenderer, no Node primitives.
contextBridge.exposeInMainWorld('desktop', Object.freeze(api));

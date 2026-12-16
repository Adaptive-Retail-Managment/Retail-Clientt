import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, Menu, session } from 'electron';
import { registerAppInfoHandler, registerRuntimeConfigHandler } from '../ipc/handlers/app-info';
import { registerOpenExternalHandler } from '../ipc/handlers/open-external';
import {
  bindUpdateEvents,
  registerUpdateHandler,
  type UpdateAutoUpdater,
} from '../ipc/handlers/update';
import type { RuntimeConfig, UpdateEvent } from '../ipc/contracts';
import { IPC_CHANNELS } from '../ipc/contracts';
import { getRendererTarget } from './renderer-target';
import { hardenSession, hardenWindowContents } from './security';

const isDev = process.argv.includes('--dev');
const devServerUrl = isDev ? (process.env.WEB_DEV_URL ?? 'http://localhost:5175') : undefined;
const apiBaseUrl = process.env.ARP_API_BASE_URL?.trim() || null;

function rendererFilePath(mainDir: string): string {
  // electron-builder ships the web bundle via extraResources → resourcesPath.
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'web-dist', 'index.html');
  }
  return path.resolve(mainDir, '../../../web/dist/index.html');
}

function rendererFileUrl(mainDir: string): string {
  return pathToFileURL(rendererFilePath(mainDir)).href;
}

function resolveRuntimeConfig(): RuntimeConfig {
  return {
    apiBaseUrl,
    environment: isDev ? 'development' : 'production',
    isPackaged: !isDev,
  };
}

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    autoHideMenuBar: false,
    backgroundColor: '#123f3a',
    icon: path.join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow = window;

  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });

  const target = getRendererTarget({
    isDev,
    devServerUrl,
    mainDir: __dirname,
    packagedFilePath: app.isPackaged ? rendererFilePath(__dirname) : undefined,
  });

  if (target.kind === 'url') {
    void window.loadURL(target.value);
  } else {
    void window.loadFile(target.value);
  }

  return window;
}

function installApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [{ role: 'quit', label: 'Exit' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Renders are only ever created by this process.
app.on('web-contents-created', (_event, contents) => {
  hardenWindowContents(contents, {
    devServerUrl,
    prodFileUrl: isDev ? undefined : rendererFileUrl(__dirname),
    apiBaseUrl,
  });
});

app.whenReady().then(() => {
  const ipcContext = {
    devServerUrl,
    prodFileUrl: isDev ? undefined : rendererFileUrl(__dirname),
    apiBaseUrl,
  };

  hardenSession(session.defaultSession, ipcContext);
  registerAppInfoHandler(ipcContext);
  registerRuntimeConfigHandler(ipcContext, resolveRuntimeConfig);
  registerOpenExternalHandler(ipcContext);

  const updateDeps = {
    isPackaged: app.isPackaged,
    platform: process.platform,
    getUpdater: async () => {
      // Loaded lazily so dev/unpackaged runs never require the module.
      // The generic feed URL comes from app-update.yml (electron-builder
      // `publish` config) — never hardcoded here.
      const mod = await import('electron-updater');
      return { autoUpdater: mod.autoUpdater as unknown as UpdateAutoUpdater };
    },
    broadcast: (event: UpdateEvent) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.updateEvent, event);
      }
    },
  };
  registerUpdateHandler(ipcContext, updateDeps);
  bindUpdateEvents(updateDeps);

  installApplicationMenu();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

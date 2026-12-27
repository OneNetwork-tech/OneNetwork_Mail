import { existsSync } from 'fs';
import { join } from 'path';
import { app, Menu, Tray, nativeImage, type BrowserWindow } from 'electron';
import { IPC_EVENTS, type TrayAction } from '../shared/ipc';

export interface TrayOptions {
  getWindow: () => BrowserWindow | null;
  onSyncNow: () => void;
  onQuit: () => void;
}

function buildTrayIcon(): Electron.NativeImage {
  const candidates = [
    join(app.getAppPath(), 'build', 'icon.png'),
    join(app.getAppPath(), 'build', 'icon.ico'),
    join(__dirname, '../../build/icon.png')
  ];
  for (const p of candidates) {
    if (existsSync(p)) {
      const loaded = nativeImage.createFromPath(p);
      if (!loaded.isEmpty()) {
        return loaded.resize({ width: 16, height: 16 });
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="8" fill="#4f46e5"/>
    <path d="M7 10.5L16 17L25 10.5M7 10.5V22H25V10.5" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

export function createAppTray(options: TrayOptions): Tray {
  const tray = new Tray(buildTrayIcon());
  tray.setToolTip('OneNetwork Mail — Unified Mail & Calendar');

  const showAndSend = (action?: TrayAction): void => {
    const win = options.getWindow();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (action) {
      win.webContents.send(IPC_EVENTS.TRAY_ACTION, action);
    }
  };

  const menu = Menu.buildFromTemplate([
    { label: 'Open OneNetwork Mail', click: () => showAndSend() },
    { type: 'separator' },
    { label: 'New Email', click: () => showAndSend('compose') },
    { label: 'New Event', click: () => showAndSend('new_event') },
    {
      label: 'Sync Now',
      click: () => {
        options.onSyncNow();
        const win = options.getWindow();
        win?.webContents.send(IPC_EVENTS.TRAY_ACTION, 'sync' satisfies TrayAction);
      }
    },
    { type: 'separator' },
    { label: 'Quit OneNetwork Mail', click: () => options.onQuit() }
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => showAndSend());

  return tray;
}

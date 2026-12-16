import { app, BrowserWindow, Notification, shell } from 'electron';
import { join } from 'path';
import { IPC_EVENTS } from '../shared/ipc';
import type { Account } from '../shared/types';
import { openDatabase } from './db/database';
import { runMigrations } from './db/migrations';
import { AccountsRepo } from './db/accountsRepo';
import { MessagesRepo } from './db/messagesRepo';
import { CalendarsRepo } from './db/calendarsRepo';
import { OutboxRepo } from './db/outboxRepo';
import { SettingsRepo } from './db/settingsRepo';
import { CredentialStore } from './security/credentialStore';
import { seedDemoWorkspace } from './providers/demoProvider';
import { ImapSmtpProvider } from './providers/imapSmtpProvider';
import { CalDavProvider } from './providers/calDavProvider';
import { GoogleProvider } from './providers/googleProvider';
import { MicrosoftProvider } from './providers/microsoftProvider';
import type { ProviderAdapter } from './providers/types';
import { SyncManager } from './sync/syncManager';
import { registerIpcHandlers } from './ipc/handlers';
import { createAppTray } from './tray';

app.setAppUserModelId('com.meridian.desktop');

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;
let closeToTrayEnabled = true;

function broadcast(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'Meridian — Unified Mail & Calendar',
    backgroundColor: '#0b0f19',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  win.on('ready-to-show', () => {
    win.show();
  });

  win.on('close', (event) => {
    if (!isQuitting && closeToTrayEnabled) {
      event.preventDefault();
      win.hide();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (rendererUrl) {
    void win.loadURL(rendererUrl);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const dbPath = join(app.getPath('userData'), 'meridian.sqlite');
    const db = openDatabase(dbPath);
    runMigrations(db);

    const credentialStore = new CredentialStore();
    const accountsRepo = new AccountsRepo(db);
    const messagesRepo = new MessagesRepo(db);
    const calendarsRepo = new CalendarsRepo(db);
    const outboxRepo = new OutboxRepo(db);
    const settingsRepo = new SettingsRepo(db, credentialStore);

    closeToTrayEnabled = settingsRepo.getSettings().closeToTray;

    if (accountsRepo.listAccounts().length === 0) {
      seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    }

    const imapSmtpProvider = new ImapSmtpProvider();
    const calDavProvider = new CalDavProvider();
    const googleProvider = new GoogleProvider();
    const microsoftProvider = new MicrosoftProvider();

    const resolveAdapter = (account: Account): ProviderAdapter | null => {
      switch (account.providerType) {
        case 'google_oauth':
          return googleProvider;
        case 'microsoft_oauth':
          return microsoftProvider;
        case 'caldav_only':
        case 'ics_feed':
          return calDavProvider;
        case 'imap_smtp':
          return {
            syncMail: (ctx) => imapSmtpProvider.syncMail(ctx),
            loadOlderMail: (ctx, folderId) => imapSmtpProvider.loadOlderMail(ctx, folderId),
            sendMail: (ctx, input) => imapSmtpProvider.sendMail(ctx, input),
            rsvpInvite: (ctx, payload) => imapSmtpProvider.rsvpInvite(ctx, payload),
            syncCalendar: (ctx) => calDavProvider.syncCalendar(ctx),
            applyOutboxMutation: async (mut, ctx) => {
              if (mut.entityType === 'event') {
                await calDavProvider.applyOutboxMutation(mut, ctx);
              } else {
                await imapSmtpProvider.applyOutboxMutation(mut, ctx);
              }
            }
          };
        default:
          return null;
      }
    };

    const syncManager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      credentialStore,
      resolveAdapter,
      onStatus: (ev) => broadcast(IPC_EVENTS.SYNC_STATUS, ev),
      onConflict: (ev) => broadcast(IPC_EVENTS.SYNC_CONFLICT, ev),
      onNotify: ({ title, body }) => {
        if (Notification.isSupported()) {
          new Notification({ title, body }).show();
        }
      },
      onMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED),
      onCalendarUpdated: () => broadcast(IPC_EVENTS.CALENDAR_UPDATED)
    });

    registerIpcHandlers({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      credentialStore,
      syncManager,
      imapSmtpProvider,
      calDavProvider,
      googleProvider,
      microsoftProvider,
      resolveAdapter,
      onSettingsChanged: (closeToTray) => {
        closeToTrayEnabled = closeToTray;
      },
      notifyMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED),
      notifyCalendarUpdated: () => broadcast(IPC_EVENTS.CALENDAR_UPDATED)
    });

    mainWindow = createMainWindow();
    createAppTray({
      getWindow: () => mainWindow,
      onSyncNow: () => void syncManager.syncAll(),
      onQuit: () => {
        isQuitting = true;
        syncManager.stop();
        db.close();
        app.quit();
      }
    });

    syncManager.start();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !closeToTrayEnabled) {
      app.quit();
    }
  });
}

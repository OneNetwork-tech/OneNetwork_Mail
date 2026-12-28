import { app, BrowserWindow, Menu, Notification, shell } from 'electron';
import { existsSync } from 'fs';
import { join } from 'path';
import { IPC_EVENTS } from '../shared/ipc';
import type { Account, PopoutRequest } from '../shared/types';
import {
  getWindowChromeOptions,
  resolveDatabasePathWithMigration,
  syncLinuxAutostart
} from './platform';
import { openDatabase } from './db/database';
import { runMigrations } from './db/migrations';
import { AccountsRepo } from './db/accountsRepo';
import { BusyMirrorRepo } from './db/busyMirrorRepo';
import { MessagesRepo } from './db/messagesRepo';
import { CalendarsRepo } from './db/calendarsRepo';
import { OutboxRepo } from './db/outboxRepo';
import { RulesRepo } from './db/rulesRepo';
import { ScheduledSendRepo } from './db/scheduledSendRepo';
import { SignaturesTemplatesRepo } from './db/signaturesTemplatesRepo';
import { FollowUpsRepo } from './db/followUpsRepo';
import { LabelsRepo } from './db/labelsRepo';
import { ContactsRepo } from './db/contactsRepo';
import { TasksRepo } from './db/tasksRepo';
import { OooRepo } from './db/oooRepo';
import { SettingsRepo } from './db/settingsRepo';
import { PopoutDraftStore } from './ipc/popoutStore';
import { AppLockService } from './security/appLock';
import { CredentialStore } from './security/credentialStore';
import { seedDemoWorkspace } from './providers/demoProvider';
import { ImapSmtpProvider } from './providers/imapSmtpProvider';
import { CalDavProvider } from './providers/calDavProvider';
import { GoogleProvider } from './providers/googleProvider';
import { MicrosoftProvider } from './providers/microsoftProvider';
import type { ProviderAdapter } from './providers/types';
import { SyncManager } from './sync/syncManager';
import { CompanionSyncServer, generateCompanionToken } from './server/companionServer';
import {
  dispatchSendMail,
  registerIpcHandlers,
  saveCalendarEventWithSync,
  updateThreadFlagsWithSync
} from './ipc/handlers';
import { createAppTray } from './tray';

app.setAppUserModelId('com.onenetwork.mail');

let mainWindow: BrowserWindow | null = null;
const popoutWindows = new Set<BrowserWindow>();
let isQuitting = false;
let closeToTrayEnabled = true;
let cleanupResources: (() => void) | null = null;

function broadcast(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
  for (const pop of popoutWindows) {
    if (!pop.isDestroyed()) {
      pop.webContents.send(channel, payload);
    }
  }
}

function attachWindowSecurity(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Block external top-level navigation inside the Electron shell
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devOrigin = process.env['ELECTRON_RENDERER_URL'];
    const isAllowedLocal =
      targetUrl.startsWith('file://') || (devOrigin ? targetUrl.startsWith(devOrigin) : false);
    if (!isAllowedLocal) {
      event.preventDefault();
      if (targetUrl.startsWith('https://') || targetUrl.startsWith('http://')) {
        void shell.openExternal(targetUrl);
      }
    }
  });
}

function loadRendererWithHash(win: BrowserWindow, hash?: string): void {
  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (rendererUrl) {
    const target = hash ? `${rendererUrl.replace(/#.*$/, '')}${hash}` : rendererUrl;
    void win.loadURL(target);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined);
  }
}

function createPopoutWindow(routeHash: string, title: string, width = 820, height = 700): BrowserWindow {
  const iconPath = resolveAppIconPath();
  const win = new BrowserWindow({
    width,
    height,
    minWidth: 560,
    minHeight: 460,
    show: false,
    ...getWindowChromeOptions(process.platform),
    title,
    backgroundColor: '#090d16',
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  popoutWindows.add(win);
  win.on('ready-to-show', () => win.show());
  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.WINDOW_MAXIMIZED, true);
  });
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.WINDOW_MAXIMIZED, false);
  });
  win.on('closed', () => {
    popoutWindows.delete(win);
  });

  attachWindowSecurity(win);
  loadRendererWithHash(win, routeHash);
  return win;
}

function resolveAppIconPath(): string | undefined {
  const preferred =
    process.platform === 'win32'
      ? ['icon.ico', 'icon.png']
      : process.platform === 'darwin'
        ? ['icon.icns', 'icon.png']
        : ['icon.png', 'icon.ico'];
  const candidates = [
    ...preferred.map((f) => join(app.getAppPath(), 'build', f)),
    ...preferred.map((f) => join(__dirname, '../../build', f))
  ];
  return candidates.find((p) => existsSync(p));
}

function installMacAppMenu(): void {
  if (process.platform !== 'darwin') return;
  const menu = Menu.buildFromTemplate([
    {
      label: 'OneNetwork Mail',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    { role: 'windowMenu' }
  ]);
  Menu.setApplicationMenu(menu);
}

function createMainWindow(startHidden = false): BrowserWindow {
  const iconPath = resolveAppIconPath();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    ...getWindowChromeOptions(process.platform),
    title: 'OneNetwork Mail — Unified Mail & Calendar',
    backgroundColor: '#090d16',
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  win.on('ready-to-show', () => {
    if (!startHidden) {
      win.show();
    }
  });

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.WINDOW_MAXIMIZED, true);
  });
  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send(IPC_EVENTS.WINDOW_MAXIMIZED, false);
  });

  win.on('close', (event) => {
    if (!isQuitting && closeToTrayEnabled) {
      event.preventDefault();
      win.hide();
    }
  });

  attachWindowSecurity(win);
  loadRendererWithHash(win);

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
    installMacAppMenu();
    const { dbPath } = resolveDatabasePathWithMigration(app.getPath('userData'));
    const db = openDatabase(dbPath);
    runMigrations(db);

    const credentialStore = new CredentialStore();
    const accountsRepo = new AccountsRepo(db);
    const messagesRepo = new MessagesRepo(db);
    const calendarsRepo = new CalendarsRepo(db);
    const outboxRepo = new OutboxRepo(db);
    const rulesRepo = new RulesRepo(db);
    const scheduledSendRepo = new ScheduledSendRepo(db);
    const signaturesTemplatesRepo = new SignaturesTemplatesRepo(db);
    const followUpsRepo = new FollowUpsRepo(db);
    const labelsRepo = new LabelsRepo(db);
    const contactsRepo = new ContactsRepo(db);
    const tasksRepo = new TasksRepo(db);
    const mirrorRepo = new BusyMirrorRepo(db);
    const oooRepo = new OooRepo(db);
    const popoutDraftStore = new PopoutDraftStore();
    const settingsRepo = new SettingsRepo(db, credentialStore);
    const appLockService = new AppLockService(settingsRepo);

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
            downloadAttachment: (ctx, msg, att) =>
              imapSmtpProvider.downloadAttachment(ctx, msg, att),
            startIdleWatcher: (ctx, cb) => imapSmtpProvider.startIdleWatcher(ctx, cb),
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
      rulesRepo,
      labelsRepo,
      oooRepo,
      scheduledSendRepo,
      followUpsRepo,
      mirrorRepo,
      settingsRepo,
      credentialStore,
      resolveAdapter,
      onSendScheduledMail: async (payload) => {
        await dispatchSendMail(
          {
            accountsRepo,
            messagesRepo,
            calendarsRepo,
            settingsRepo,
            followUpsRepo,
            credentialStore,
            resolveAdapter,
            notifyMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED)
          },
          payload
        );
      },
      onSendOooReply: async (payload) => {
        await dispatchSendMail(
          {
            accountsRepo,
            messagesRepo,
            calendarsRepo,
            settingsRepo,
            credentialStore,
            resolveAdapter,
            notifyMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED)
          },
          payload
        );
      },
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

    const mobileStaticDir = [
      join(__dirname, '../mobile'),
      join(app.getAppPath(), 'out', 'mobile'),
      join(app.getAppPath(), 'mobile', 'dist')
    ].find((p) => existsSync(p));

    const companionServer = new CompanionSyncServer({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      tasksRepo,
      followUpsRepo,
      settingsRepo,
      appLockService,
      staticDir: mobileStaticDir,
      appVersion: app.getVersion(),
      onSyncNow: async () => {
        await syncManager.syncAll();
      },
      onSendMail: async (payload) =>
        dispatchSendMail(
          {
            accountsRepo,
            messagesRepo,
            calendarsRepo,
            settingsRepo,
            followUpsRepo,
            credentialStore,
            resolveAdapter,
            notifyMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED)
          },
          payload
        ),
      onUpdateThreadFlags: (threadId, patch) => {
        updateThreadFlagsWithSync(
          {
            messagesRepo,
            accountsRepo,
            outboxRepo,
            syncManager,
            notifyMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED)
          },
          threadId,
          patch
        );
      },
      onSaveEvent: (input) =>
        saveCalendarEventWithSync(
          {
            calendarsRepo,
            accountsRepo,
            outboxRepo,
            mirrorRepo,
            syncManager,
            notifyCalendarUpdated: () => broadcast(IPC_EVENTS.CALENDAR_UPDATED)
          },
          input
        ),
      onDataChanged: () => {
        broadcast(IPC_EVENTS.MAIL_UPDATED);
        broadcast(IPC_EVENTS.CALENDAR_UPDATED);
      }
    });

    let cleaned = false;
    cleanupResources = () => {
      if (cleaned) return;
      cleaned = true;
      void companionServer.stop();
      syncManager.stop();
      try {
        db.close();
      } catch {
        // Ignore already-closed DB
      }
    };

    registerIpcHandlers({
      db,
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      rulesRepo,
      scheduledSendRepo,
      signaturesTemplatesRepo,
      followUpsRepo,
      labelsRepo,
      contactsRepo,
      tasksRepo,
      mirrorRepo,
      oooRepo,
      popoutDraftStore,
      settingsRepo,
      appLockService,
      companionServer,
      credentialStore,
      syncManager,
      imapSmtpProvider,
      calDavProvider,
      googleProvider,
      microsoftProvider,
      resolveAdapter,
      getWindow: () => mainWindow,
      openPopoutWindow: (request: PopoutRequest) => {
        if (request.kind === 'composer') {
          const token = popoutDraftStore.put(request.draft ?? {});
          createPopoutWindow(
            `#popout/composer/${encodeURIComponent(token)}`,
            'Compose — OneNetwork Mail',
            780,
            680
          );
        } else {
          createPopoutWindow(
            `#popout/thread/${encodeURIComponent(request.threadId)}`,
            'Message — OneNetwork Mail',
            860,
            720
          );
        }
      },
      notifyUndoSendQueued: (ev) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_EVENTS.UNDO_SEND_QUEUED, ev);
        }
      },
      onSettingsChanged: ({ closeToTray, startWithWindows }) => {
        closeToTrayEnabled = closeToTray;
        if (startWithWindows !== undefined) {
          try {
            if (process.platform === 'win32' || process.platform === 'darwin') {
              app.setLoginItemSettings({ openAtLogin: startWithWindows });
            } else if (process.platform === 'linux') {
              syncLinuxAutostart(startWithWindows, {
                execPath: process.env.APPIMAGE || process.execPath
              });
            }
          } catch {
            // Ignore in unsupported dev shells
          }
        }
      },
      notifyMailUpdated: () => broadcast(IPC_EVENTS.MAIL_UPDATED),
      notifyCalendarUpdated: () => broadcast(IPC_EVENTS.CALENDAR_UPDATED)
    });

    const startHidden = process.argv.includes('--hidden') && closeToTrayEnabled;
    mainWindow = createMainWindow(startHidden);
    createAppTray({
      getWindow: () => mainWindow,
      onSyncNow: () => void syncManager.syncAll(),
      onQuit: () => {
        isQuitting = true;
        app.quit();
      }
    });

    syncManager.start();

    const initialSettings = settingsRepo.getSettings();
    if (initialSettings.mobileCompanionEnabled) {
      try {
        let token = settingsRepo.getCompanionToken();
        if (!token) {
          token = generateCompanionToken();
          settingsRepo.setCompanionToken(token);
        }
        void companionServer
          .start({
            host: '0.0.0.0',
            port: initialSettings.mobileCompanionPort ?? 3847,
            token
          })
          .catch(() => {
            // Ignore port collision on startup; user can change port in Settings
          });
      } catch {
        // Ignore if safeStorage is unavailable on startup
      }
    }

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
    for (const pop of popoutWindows) {
      if (!pop.isDestroyed()) pop.destroy();
    }
    popoutWindows.clear();
    cleanupResources?.();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !closeToTrayEnabled) {
      cleanupResources?.();
      app.quit();
    }
  });
}

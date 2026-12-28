import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { TasksRepo } from '../../src/main/db/tasksRepo';
import { FollowUpsRepo } from '../../src/main/db/followUpsRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { AppLockService } from '../../src/main/security/appLock';
import { seedDemoWorkspace } from '../../src/main/providers/demoProvider';
import { CompanionSyncServer } from '../../src/main/server/companionServer';

describe('OneNetwork Mail Mobile Companion Sync Server (Task 1)', () => {
  let db: DatabaseSync;
  let staticDir: string;
  let server: CompanionSyncServer | null = null;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    staticDir = mkdtempSync(join(tmpdir(), 'onenetwork-mobile-pwa-'));
    writeFileSync(join(staticDir, 'index.html'), '<!doctype html><html><body>OneNetwork Mobile PWA</body></html>');
  });

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
    db.close();
    rmSync(staticDir, { recursive: true, force: true });
  });

  it('enforces constant-time Bearer token auth, rate-limits failed tokens, respects AppLock, and blocks path traversal (Review Focus #1)', async () => {
    const accountsRepo = new AccountsRepo(db);
    const messagesRepo = new MessagesRepo(db);
    const calendarsRepo = new CalendarsRepo(db);
    const tasksRepo = new TasksRepo(db);
    const followUpsRepo = new FollowUpsRepo(db);
    const settingsRepo = new SettingsRepo(db);
    const appLockService = new AppLockService(settingsRepo);
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });

    const syncSpy = vi.fn(async () => {});
    const sendSpy = vi.fn(async () => ({ messageId: 'sent-mobile-1' }));

    server = new CompanionSyncServer({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      tasksRepo,
      followUpsRepo,
      settingsRepo,
      appLockService,
      staticDir,
      onSyncNow: syncSpy,
      onSendMail: sendSpy,
      onDataChanged: () => {}
    });

    const status = await server.start({ host: '127.0.0.1', port: 0, token: 'SuperSecretPairToken123456' });
    expect(status.running).toBe(true);
    expect(status.port).toBeGreaterThan(0);
    const baseUrl = `http://127.0.0.1:${status.port}`;

    // 1. Health endpoint is public and minimal
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { app: string; version: string };
    expect(health.app).toBe('OneNetwork Mail');

    // 2. Unauthenticated bootstrap must fail with 401
    const unauth = await fetch(`${baseUrl}/api/bootstrap`);
    expect(unauth.status).toBe(401);

    // 3. Valid Bearer token succeeds and redacts credentialRef
    const bootRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: 'Bearer SuperSecretPairToken123456' }
    });
    expect(bootRes.status).toBe(200);
    const boot = (await bootRes.json()) as {
      accounts: Array<{ id: string; credentialRef?: string }>;
      threads: Array<{ threadId: string }>;
      briefing: { greeting: string };
    };
    expect(boot.accounts.length).toBeGreaterThan(0);
    expect(boot.accounts[0].credentialRef).toBeFalsy();
    expect(boot.threads.length).toBeGreaterThan(0);
    expect(boot.briefing.greeting).toBeTruthy();

    // 4. Thread detail, flag update, task CRUD, and sendMail work over REST
    const firstThreadId = boot.threads[0].threadId;
    const threadRes = await fetch(`${baseUrl}/api/threads/${encodeURIComponent(firstThreadId)}`, {
      headers: { Authorization: 'Bearer SuperSecretPairToken123456' }
    });
    expect(threadRes.status).toBe(200);
    const msgs = (await threadRes.json()) as Array<{ id: string; sanitizedHtml: string }>;
    expect(msgs.length).toBeGreaterThan(0);

    const taskCreate = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer SuperSecretPairToken123456',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ title: 'Reply from iPhone', priority: 'high' })
    });
    expect(taskCreate.status).toBe(200);
    const createdTask = (await taskCreate.json()) as { id: string; title: string };
    expect(createdTask.title).toBe('Reply from iPhone');

    const sendRes = await fetch(`${baseUrl}/api/mail/send`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer SuperSecretPairToken123456',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        accountId: boot.accounts[0].id,
        to: [{ email: 'friend@example.com' }],
        subject: 'Hello from Android',
        bodyText: 'Sent via OneNetwork Companion'
      })
    });
    expect(sendRes.status).toBe(200);
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // 5. Locking desktop AppLockService immediately returns 423 Locked on Companion API
    appLockService.setPin('4321');
    appLockService.lock();
    const lockedRes = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: 'Bearer SuperSecretPairToken123456' }
    });
    expect(lockedRes.status).toBe(423);
    appLockService.verify('4321');

    // 6. Static PWA serving blocks path traversal
    const pwaRes = await fetch(`${baseUrl}/`);
    expect(pwaRes.status).toBe(200);
    expect(await pwaRes.text()).toContain('OneNetwork Mobile PWA');

    const traversal = await fetch(`${baseUrl}/..%2Fpackage.json`);
    expect([400, 403, 404]).toContain(traversal.status);

    // 7. Brute-force invalid tokens trigger 429 rate-limit lockout
    for (let i = 0; i < 5; i += 1) {
      await fetch(`${baseUrl}/api/bootstrap`, {
        headers: { Authorization: 'Bearer wrong-token' }
      });
    }
    const throttled = await fetch(`${baseUrl}/api/bootstrap`, {
      headers: { Authorization: 'Bearer SuperSecretPairToken123456' }
    });
    expect(throttled.status).toBe(429);
  });

  it('delegates flag/event mutations to outbox-backed hooks, restricts CORS origins, and allowlists thread views (Review Critical #1, Important #3, #5)', async () => {
    const accountsRepo = new AccountsRepo(db);
    const messagesRepo = new MessagesRepo(db);
    const calendarsRepo = new CalendarsRepo(db);
    const tasksRepo = new TasksRepo(db);
    const followUpsRepo = new FollowUpsRepo(db);
    const settingsRepo = new SettingsRepo(db);
    const appLockService = new AppLockService(settingsRepo);
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });

    const flagSpy = vi.fn(async () => {});
    const eventSpy = vi.fn(async (input) => ({
      id: 'ev-synced-1',
      accountId: input.accountId,
      calendarId: input.calendarId,
      remoteUid: null,
      etag: null,
      title: input.title,
      description: '',
      location: '',
      meetingUrl: null,
      startAt: input.startAt,
      endAt: input.endAt,
      isAllDay: false,
      timezone: 'UTC',
      rrule: null,
      exdates: [],
      status: 'confirmed' as const,
      rsvpStatus: 'accepted' as const,
      attendees: [],
      reminderMinutes: 15,
      sourceMessageId: null,
      updatedAt: new Date().toISOString()
    }));

    server = new CompanionSyncServer({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      tasksRepo,
      followUpsRepo,
      settingsRepo,
      appLockService,
      staticDir,
      onSyncNow: async () => {},
      onSendMail: async () => ({ messageId: 'm-1' }),
      onUpdateThreadFlags: flagSpy,
      onSaveEvent: eventSpy,
      onDataChanged: () => {}
    });

    const st = await server.start({ host: '127.0.0.1', port: 0, token: 'TokenReview1234567890' });
    const baseUrl = `http://127.0.0.1:${st.port}`;

    // Arbitrary evil origin must NOT be reflected in Access-Control-Allow-Origin
    const evilOriginRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-site.example' }
    });
    expect(evilOriginRes.headers.get('access-control-allow-origin')).toBeNull();

    // Capacitor origin IS allowed
    const capOriginRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'capacitor://localhost' }
    });
    expect(capOriginRes.headers.get('access-control-allow-origin')).toBe('capacitor://localhost');

    // Invalid view param must be rejected with 400 (cannot leak Trash/Drafts)
    const badView = await fetch(`${baseUrl}/api/threads?view=invalid_view`, {
      headers: { Authorization: 'Bearer TokenReview1234567890' }
    });
    expect(badView.status).toBe(400);

    // Flag mutation and event creation must delegate to outbox-backed callbacks
    const flagRes = await fetch(`${baseUrl}/api/threads/t-1/flags`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer TokenReview1234567890',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ isArchived: true })
    });
    expect(flagRes.status).toBe(200);
    expect(flagSpy).toHaveBeenCalledWith('t-1', { isArchived: true });

    const cal = calendarsRepo.listCalendars()[0];
    const evRes = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer TokenReview1234567890',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        accountId: cal.accountId,
        calendarId: cal.id,
        title: 'Synced Mobile Event',
        startAt: new Date().toISOString(),
        endAt: new Date(Date.now() + 3600_000).toISOString()
      })
    });
    expect(evRes.status).toBe(200);
    expect(eventSpy).toHaveBeenCalledTimes(1);
  });
});

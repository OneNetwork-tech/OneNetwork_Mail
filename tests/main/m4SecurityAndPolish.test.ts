import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations, sanitizeFtsQuery } from '../../src/main/db/migrations';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { LabelsRepo } from '../../src/main/db/labelsRepo';
import { ContactsRepo } from '../../src/main/db/contactsRepo';
import { TasksRepo } from '../../src/main/db/tasksRepo';
import { RulesRepo } from '../../src/main/db/rulesRepo';
import { SignaturesTemplatesRepo } from '../../src/main/db/signaturesTemplatesRepo';
import { executeOneClickUnsubscribe } from '../../src/main/domain/unsubscribe';
import { AppLockService, hashPin, verifyPin } from '../../src/main/security/appLock';
import { createEncryptedBackup, restoreEncryptedBackup } from '../../src/main/security/backupService';
import { checkForAppUpdates, compareSemver } from '../../src/main/domain/updateChecker';

describe('Meridian 2.0 M4 Task 1: v2 Polish, App Lock, Encrypted Backup & Update Checker', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it('preserves non-ASCII Unicode terms in sanitizeFtsQuery and enforces HTTPS-only RFC 8058 POST (Review Focus #3)', async () => {
    expect(sanitizeFtsQuery('café résumé')).toBe('"café"* AND "résumé"*');
    expect(sanitizeFtsQuery('مرحبا 会議')).toBe('"مرحبا"* AND "会議"*');

    const openedUrls: string[] = [];
    const fetchMock = vi.fn(async () => new Response('', { status: 200 })) as unknown as typeof fetch;

    // Plain http:// must NOT send an automatic POST -> falls back to browser
    const httpRes = await executeOneClickUnsubscribe(
      'http://insecure.example.com/unsub',
      true,
      (u) => {
        openedUrls.push(u);
      },
      fetchMock
    );
    expect(httpRes.method).toBe('browser');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(openedUrls).toEqual(['http://insecure.example.com/unsub']);

    // https:// sends RFC 8058 POST
    const httpsRes = await executeOneClickUnsubscribe(
      'https://secure.example.com/unsub',
      true,
      () => {},
      fetchMock
    );
    expect(httpsRes.method).toBe('post');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('hashes and verifies App Lock PINs with salted scrypt, hides hashes from getSettings, and enforces brute-force cooldown (Review Focus #1)', () => {
    const h1 = hashPin('2468');
    const h2 = hashPin('2468');
    expect(h1).not.toBe(h2); // unique random salts
    expect(verifyPin('2468', h1)).toBe(true);
    expect(verifyPin('1111', h1)).toBe(false);

    const settingsRepo = new SettingsRepo(db);
    const lock = new AppLockService(settingsRepo);

    expect(settingsRepo.getSettings().appLockEnabled).toBe(false);
    lock.setPin('9876', 10);
    const publicSettings = settingsRepo.getSettings();
    expect(publicSettings.appLockEnabled).toBe(true);
    expect(publicSettings.appLockIdleMinutes).toBe(10);
    expect(JSON.stringify(publicSettings)).not.toContain('9876');

    // 5 failed attempts trigger temporary cooldown
    for (let i = 0; i < 5; i += 1) {
      expect(lock.verify('0000').ok).toBe(false);
    }
    const lockedOut = lock.verify('9876');
    expect(lockedOut.ok).toBe(false);
    expect(lockedOut.lockedUntilMs).toBeGreaterThan(Date.now());

    // After cooldown expires (simulated via nowMs), correct PIN unlocks
    const unlocked = lock.verify('9876', (lockedOut.lockedUntilMs ?? Date.now()) + 1000);
    expect(unlocked.ok).toBe(true);

    lock.disablePin('9876');
    expect(settingsRepo.getSettings().appLockEnabled).toBe(false);
  });

  it('exports and restores AES-256-GCM encrypted workspace backups atomically without leaking secrets (Review Focus #2)', () => {
    const settingsRepo = new SettingsRepo(db);
    const labelsRepo = new LabelsRepo(db);
    const contactsRepo = new ContactsRepo(db);
    const tasksRepo = new TasksRepo(db);
    const rulesRepo = new RulesRepo(db);
    const sigTplRepo = new SignaturesTemplatesRepo(db);

    settingsRepo.updateSettings({ theme: 'light', secondaryTimezone: 'Europe/London' });
    // Insert a fake secret key in settings to ensure backups NEVER include secret refs
    db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)').run(
      'aiApiKeyRef',
      JSON.stringify('DPAPI_SECRET_BLOB')
    );

    labelsRepo.upsertLabel({ id: 'lbl-1', name: 'Board', color: '#f59e0b' });
    contactsRepo.upsertContact({ email: 'vip@acme.io', name: 'VIP Partner', isVip: true });
    tasksRepo.upsertTask({ title: 'Prepare 2.0 release', priority: 'high', durationMinutes: 60 });
    rulesRepo.upsertRule({
      name: 'Board Rule',
      enabled: true,
      matchField: 'from_domain',
      matchValue: 'acme.io',
      actions: { applyLabelId: 'lbl-1' }
    });
    sigTplRepo.upsertTemplate({
      name: 'Quick Ack',
      shortcut: 'ack',
      bodyText: 'Got it, thanks!',
      bodyHtml: '<p>Got it, thanks!</p>'
    });

    const envelope = createEncryptedBackup(db, 'StrongPass!2026');
    expect(envelope).not.toContain('DPAPI_SECRET_BLOB');
    expect(envelope).not.toContain('Prepare 2.0 release');

    // Restore into a fresh database
    const freshDb = openDatabase(':memory:');
    runMigrations(freshDb);
    try {
      // Wrong password must fail cleanly without corrupting freshDb
      expect(() => restoreEncryptedBackup(freshDb, envelope, 'WrongPass')).toThrow(/password|decrypt/i);

      // Tampered ciphertext must fail authentication
      const tampered = JSON.parse(envelope) as { ciphertext: string };
      tampered.ciphertext = 'AAAA' + tampered.ciphertext.slice(4);
      expect(() => restoreEncryptedBackup(freshDb, JSON.stringify(tampered), 'StrongPass!2026')).toThrow();

      // Valid password restores all tables
      const stats = restoreEncryptedBackup(freshDb, envelope, 'StrongPass!2026');
      expect(stats.restoredCounts.labels).toBe(1);
      expect(stats.restoredCounts.contacts).toBe(1);
      expect(stats.restoredCounts.tasks).toBe(1);
      expect(stats.restoredCounts.rules).toBe(1);
      expect(stats.restoredCounts.templates).toBe(1);

      const restoredSettings = new SettingsRepo(freshDb).getSettings();
      expect(restoredSettings.theme).toBe('light');
      expect(restoredSettings.secondaryTimezone).toBe('Europe/London');
      expect(restoredSettings.aiApiKeyConfigured).toBe(false);
    } finally {
      freshDb.close();
    }
  });

  it('compares SemVer versions and checks update feed safely with offline fallback', async () => {
    expect(compareSemver('2.0.0', '2.1.0')).toBeLessThan(0);
    expect(compareSemver('2.0.0', '2.0.0')).toBe(0);
    expect(compareSemver('2.0.1', '2.0.0')).toBeGreaterThan(0);

    const resAvailable = await checkForAppUpdates({
      currentVersion: '2.0.0',
      feedUrl: 'https://releases.meridian.local/latest.json',
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              tag_name: 'v2.1.0',
              html_url: 'https://releases.meridian.local/v2.1.0',
              body: 'Performance improvements'
            }),
            { status: 200 }
          )
      ) as unknown as typeof fetch
    });
    expect(resAvailable.updateAvailable).toBe(true);
    expect(resAvailable.latestVersion).toBe('2.1.0');

    const resOffline = await checkForAppUpdates({
      currentVersion: '2.0.0',
      feedUrl: 'https://releases.meridian.local/latest.json',
      fetchImpl: vi.fn(async () => {
        throw new Error('Network offline');
      }) as unknown as typeof fetch
    });
    expect(resOffline.updateAvailable).toBe(false);
    expect(resOffline.error).toMatch(/offline|network/i);
  });
});

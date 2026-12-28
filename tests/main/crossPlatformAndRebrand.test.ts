import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCipheriv, randomBytes, scryptSync } from 'crypto';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { restoreEncryptedBackup, createEncryptedBackup } from '../../src/main/security/backupService';
import {
  getWindowChromeOptions,
  resolveDatabasePathWithMigration,
  syncLinuxAutostart
} from '../../src/main/platform';

describe('OneNetwork Mail 2.0.0 Cross-Platform & Rebrand', () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), 'onenetwork-platform-'));
  });

  afterEach(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('migrates legacy meridian-desktop SQLite database on first launch without deleting source or overwriting existing DB', () => {
    const legacyDir = join(tempRoot, 'meridian-desktop');
    const newDir = join(tempRoot, 'onenetwork-mail');
    mkdirSync(legacyDir, { recursive: true });
    writeFileSync(join(legacyDir, 'meridian.sqlite'), 'LEGACY_SQLITE_DATA', 'utf8');

    // First launch migrates from sibling meridian-desktop/meridian.sqlite
    const first = resolveDatabasePathWithMigration(newDir);
    expect(first.dbPath).toBe(join(newDir, 'onenetwork-mail.sqlite'));
    expect(first.migratedFrom).toBe(join(legacyDir, 'meridian.sqlite'));
    expect(readFileSync(first.dbPath, 'utf8')).toBe('LEGACY_SQLITE_DATA');
    expect(existsSync(join(legacyDir, 'meridian.sqlite'))).toBe(true); // preserved safely

    // Second launch never overwrites existing DB
    writeFileSync(first.dbPath, 'NEW_DATA', 'utf8');
    const second = resolveDatabasePathWithMigration(newDir);
    expect(second.migratedFrom).toBeNull();
    expect(readFileSync(second.dbPath, 'utf8')).toBe('NEW_DATA');
  });

  it('creates and removes XDG autostart desktop entry on Ubuntu/Linux and configures native macOS hiddenInset chrome', () => {
    const xdgHome = join(tempRoot, '.config');
    const desktopFile = syncLinuxAutostart(true, {
      execPath: '/opt/OneNetwork Mail/onenetwork-mail',
      configHome: xdgHome
    });
    expect(existsSync(desktopFile)).toBe(true);
    const content = readFileSync(desktopFile, 'utf8');
    expect(content).toContain('[Desktop Entry]');
    expect(content).toContain('Name=OneNetwork Mail');
    expect(content).toContain('Exec="/opt/OneNetwork Mail/onenetwork-mail" --hidden');

    syncLinuxAutostart(false, {
      execPath: '/opt/OneNetwork Mail/onenetwork-mail',
      configHome: xdgHome
    });
    expect(existsSync(desktopFile)).toBe(false);

    expect(getWindowChromeOptions('darwin')).toMatchObject({
      frame: true,
      titleBarStyle: 'hiddenInset'
    });
    expect(getWindowChromeOptions('win32')).toMatchObject({ frame: false });
    expect(getWindowChromeOptions('linux')).toMatchObject({ frame: false });
  });

  it('exports onenetwork-backup-v2 and still restores legacy meridian-backup-v2 envelopes', () => {
    const db = openDatabase(':memory:');
    runMigrations(db);
    try {
      const envJson = createEncryptedBackup(db, 'OneNetPass2026');
      const env = JSON.parse(envJson) as { format: string };
      expect(env.format).toBe('onenetwork-backup-v2');

      // Synthesize a legacy meridian-backup-v2 encrypted envelope
      const salt = randomBytes(16);
      const iv = randomBytes(12);
      const key = scryptSync('LegacyPass2026', salt, 32);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const payload = JSON.stringify({
        format: 'meridian-backup-v2',
        exportedAt: new Date().toISOString(),
        settings: [{ key: 'theme', value_json: JSON.stringify('light') }],
        labels: [],
        thread_labels: [],
        contacts: [],
        signatures: [],
        templates: [],
        mail_rules: [],
        tasks: [],
        busy_mirror_rules: [],
        out_of_office_configs: [],
        trusted_senders: []
      });
      const encrypted = Buffer.concat([cipher.update(Buffer.from(payload, 'utf8')), cipher.final()]);
      const legacyEnv = JSON.stringify({
        format: 'meridian-backup-v2',
        kdf: 'scrypt',
        cipher: 'aes-256-gcm',
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        authTag: cipher.getAuthTag().toString('base64'),
        ciphertext: encrypted.toString('base64')
      });

      const restored = restoreEncryptedBackup(db, legacyEnv, 'LegacyPass2026');
      expect(restored.ok).toBe(true);
      expect(restored.restoredCounts.settings).toBe(1);
    } finally {
      db.close();
    }
  });

  it('ships valid PNG, ICO, and Apple ICNS icons plus Windows/Ubuntu/macOS packaging config', () => {
    const root = join(__dirname, '../..');
    const png = readFileSync(join(root, 'build', 'icon.png'));
    const ico = readFileSync(join(root, 'build', 'icon.ico'));
    const icns = readFileSync(join(root, 'build', 'icon.icns'));

    expect(png.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(512);
    expect(ico.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x00, 0x01, 0x00]));
    expect(icns.subarray(0, 4).toString('ascii')).toBe('icns');

    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      name: string;
      version: string;
      license: string;
      author: { name: string; email: string };
    };
    expect(pkg.name).toBe('onenetwork-mail');
    expect(pkg.version).toBe('2.0.0');
    expect(pkg.license).toBe('MIT');
    expect(pkg.author.name).toContain('Salman Yahya');
    expect(pkg.author.name).toContain('OneNetwork Tech');

    const builderYml = readFileSync(join(root, 'electron-builder.yml'), 'utf8');
    expect(builderYml).toContain('productName: OneNetwork Mail');
    expect(builderYml).toContain('OneNetwork Tech (Sweden)');
    expect(builderYml).toContain('target: deb');
    expect(builderYml).toContain('libasound2t64 | libasound2');
    expect(builderYml).toContain('afterInstall: build/linux/after-install.sh');
    expect(builderYml).toContain('target: AppImage');
    expect(builderYml).toContain('target: zip');
    expect(builderYml).toContain('target: dmg');
    // electron-builder 25 requires flat linux.desktop keys (no nested entry:)
    expect(builderYml).not.toMatch(/desktop:\s*\r?\n\s+entry:/);
    expect(builderYml).toContain('StartupWMClass: onenetwork-mail');
    expect(existsSync(join(root, 'LICENSE'))).toBe(true);
    expect(existsSync(join(root, 'build', 'linux', 'after-install.sh'))).toBe(true);
    expect(existsSync(join(root, '.github', 'workflows', 'release.yml'))).toBe(true);
  });

  it('migrates legacy DB + WAL atomically and never leaves a corrupt target DB on copy failure (Review #3)', () => {
    const legacyDir = join(tempRoot, 'meridian-desktop');
    const newDir = join(tempRoot, 'onenetwork-mail-wal');
    mkdirSync(legacyDir, { recursive: true });
    writeFileSync(join(legacyDir, 'meridian.sqlite'), 'MAIN_DB', 'utf8');
    writeFileSync(join(legacyDir, 'meridian.sqlite-wal'), 'WAL_BYTES', 'utf8');

    const res = resolveDatabasePathWithMigration(newDir);
    expect(res.migratedFrom).toBe(join(legacyDir, 'meridian.sqlite'));
    expect(readFileSync(join(newDir, 'onenetwork-mail.sqlite'), 'utf8')).toBe('MAIN_DB');
    expect(readFileSync(join(newDir, 'onenetwork-mail.sqlite-wal'), 'utf8')).toBe('WAL_BYTES');
    expect(existsSync(join(newDir, 'onenetwork-mail.sqlite.migrating.tmp'))).toBe(false);

    // If -wal is an unreadable directory, migration fails loudly and leaves NO partial target DB
    const brokenRoot = join(tempRoot, 'broken-root');
    const brokenLegacy = join(brokenRoot, 'meridian-desktop');
    const brokenNew = join(brokenRoot, 'onenetwork-mail');
    mkdirSync(join(brokenLegacy, 'meridian.sqlite-wal'), { recursive: true });
    writeFileSync(join(brokenLegacy, 'meridian.sqlite'), 'MAIN_DB', 'utf8');

    expect(() => resolveDatabasePathWithMigration(brokenNew)).toThrow();
    expect(existsSync(join(brokenNew, 'onenetwork-mail.sqlite'))).toBe(false);
  });
});

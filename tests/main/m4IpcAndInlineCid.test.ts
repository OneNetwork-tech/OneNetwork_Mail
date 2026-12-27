import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { autoCacheInlineCidAttachments, isChannelAllowedWhileLocked } from '../../src/main/ipc/handlers';
import { IPC_CHANNELS } from '../../src/shared/ipc';

describe('Meridian 2.0 M4 Task 2: Inline cid: Auto-Cache, Branded Icons & 2.0.0 Version', () => {
  let db: DatabaseSync;
  let tempDir: string;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    tempDir = mkdtempSync(join(tmpdir(), 'meridian-cid-'));
  });

  afterEach(() => {
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('auto-downloads small image/* inline cid: attachments while skipping oversized or non-image attachments (Review Focus #3)', async () => {
    const accountsRepo = new AccountsRepo(db);
    const messagesRepo = new MessagesRepo(db);
    const calendarsRepo = new CalendarsRepo(db);
    const settingsRepo = new SettingsRepo(db);

    const acc = accountsRepo.upsertAccount({
      id: 'acc-g',
      name: 'Work',
      email: 'alex@corp.io',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-in',
      accountId: acc.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 1,
      totalCount: 1,
      syncCursor: null
    });

    const msg = messagesRepo.upsertMessage({
      id: 'm-cid',
      accountId: acc.id,
      folderId: inbox.id,
      remoteUid: 'rm-1',
      messageIdHeader: '<rm-1@corp.io>',
      threadId: 't-cid',
      subject: 'Logo',
      fromName: 'Design',
      fromEmail: 'design@corp.io',
      to: [{ email: acc.email }],
      cc: [],
      bcc: [],
      snippet: 'Inline logo',
      bodyText: 'Inline logo',
      bodyHtml: '<p><img src="cid:logo@corp.io" /></p>',
      date: new Date().toISOString(),
      isRead: false,
      isStarred: false,
      isPinned: false,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: true,
      icsPayload: null,
      icsRsvpStatus: null,
      createdAt: new Date().toISOString()
    });

    // Small valid inline PNG (should auto-download)
    messagesRepo.upsertAttachment({
      id: 'att-ok',
      messageId: msg.id,
      filename: 'logo.png',
      mimeType: 'image/png',
      sizeBytes: 2048,
      localPath: null,
      contentId: '<logo@corp.io>',
      remotePartId: 'part-1',
      isDownloaded: false
    });
    // Oversized > 5MB inline image (must be skipped)
    messagesRepo.upsertAttachment({
      id: 'att-huge',
      messageId: msg.id,
      filename: 'huge.png',
      mimeType: 'image/png',
      sizeBytes: 8 * 1024 * 1024,
      localPath: null,
      contentId: '<huge@corp.io>',
      remotePartId: 'part-2',
      isDownloaded: false
    });
    // Non-image inline cid (must be skipped)
    messagesRepo.upsertAttachment({
      id: 'att-pdf',
      messageId: msg.id,
      filename: 'doc.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 4096,
      localPath: null,
      contentId: '<doc@corp.io>',
      remotePartId: 'part-3',
      isDownloaded: false
    });

    const downloadSpy = vi.fn(async () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));

    const assets = await autoCacheInlineCidAttachments(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        credentialStore: { decryptBundle: () => ({}), encryptBundle: () => '' } as never,
        resolveAdapter: () => ({ downloadAttachment: downloadSpy })
      },
      msg,
      tempDir
    );

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(assets).toHaveLength(1);
    expect(assets[0].contentId).toBe('<logo@corp.io>');
    expect(messagesRepo.getAttachment('att-ok')?.isDownloaded).toBe(true);
    expect(messagesRepo.getAttachment('att-huge')?.isDownloaded).toBe(false);
    expect(messagesRepo.getAttachment('att-pdf')?.isDownloaded).toBe(false);
  });

  it('ships valid branded PNG and ICO icons in build/ and sets package.json version to 2.0.0', () => {
    const root = join(__dirname, '../..');
    const pngPath = join(root, 'build', 'icon.png');
    const icoPath = join(root, 'build', 'icon.ico');
    expect(existsSync(pngPath)).toBe(true);
    expect(existsSync(icoPath)).toBe(true);

    const png = readFileSync(pngPath);
    const ico = readFileSync(icoPath);
    // PNG magic bytes: 89 50 4E 47
    expect(png[0]).toBe(0x89);
    expect(png[1]).toBe(0x50);
    expect(png[2]).toBe(0x4e);
    expect(png[3]).toBe(0x47);
    // ICO header: 00 00 01 00
    expect(ico[0]).toBe(0x00);
    expect(ico[1]).toBe(0x00);
    expect(ico[2]).toBe(0x01);
    expect(ico[3]).toBe(0x00);

    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe('2.0.0');
  });

  it('enforces IPC lock allowlist when workspace is locked and guards inline cid cache-hits & unknown-size IMAP parts (Review #1, #7)', async () => {
    // Lock gate: allow unlock/window/minimal status channels, block sensitive mail/calendar/backup/setPin channels
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.SECURITY_VERIFY_PIN)).toBe(true);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.SECURITY_STATUS)).toBe(true);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.WINDOW_CLOSE)).toBe(true);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.MAIL_LIST_THREADS)).toBe(false);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.MAIL_SEND)).toBe(false);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.SECURITY_SET_PIN)).toBe(false);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.BACKUP_EXPORT)).toBe(false);
    expect(isChannelAllowedWhileLocked(IPC_CHANNELS.WINDOW_OPEN_POPOUT)).toBe(false);

    const accountsRepo = new AccountsRepo(db);
    const messagesRepo = new MessagesRepo(db);
    const calendarsRepo = new CalendarsRepo(db);
    const settingsRepo = new SettingsRepo(db);

    const imapAcc = accountsRepo.upsertAccount({
      id: 'acc-imap',
      name: 'IMAP',
      email: 'me@imap.example',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#10b981',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-imap-in',
      accountId: imapAcc.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 1,
      totalCount: 1,
      syncCursor: null
    });
    const msg = messagesRepo.upsertMessage({
      id: 'm-imap-cid',
      accountId: imapAcc.id,
      folderId: inbox.id,
      remoteUid: '99',
      messageIdHeader: '<99@imap.example>',
      threadId: 't-imap-cid',
      subject: 'IMAP Inline',
      fromName: 'Sender',
      fromEmail: 'sender@imap.example',
      to: [{ email: imapAcc.email }],
      cc: [],
      bcc: [],
      snippet: 'Inline',
      bodyText: 'Inline',
      bodyHtml: '<p><img src="cid:unknown@imap.example" /></p>',
      date: new Date().toISOString(),
      isRead: false,
      isStarred: false,
      isPinned: false,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: true,
      icsPayload: null,
      icsRsvpStatus: null,
      createdAt: new Date().toISOString()
    });

    // IMAP attachment with unknown size (0) must NOT trigger full raw message fetch
    messagesRepo.upsertAttachment({
      id: 'att-imap-zero',
      messageId: msg.id,
      filename: 'unknown.png',
      mimeType: 'image/png',
      sizeBytes: 0,
      localPath: null,
      contentId: '<unknown@imap.example>',
      remotePartId: '1',
      isDownloaded: false
    });
    // Cached path outside cacheDir must NOT be read (path traversal / cache-hit guard)
    messagesRepo.upsertAttachment({
      id: 'att-outside',
      messageId: msg.id,
      filename: 'secret.png',
      mimeType: 'image/png',
      sizeBytes: 128,
      localPath: join(__dirname, '../../package.json'),
      contentId: '<outside@imap.example>',
      remotePartId: '2',
      isDownloaded: true
    });

    const downloadSpy = vi.fn(async () => Buffer.from([1, 2, 3]));
    const assets = await autoCacheInlineCidAttachments(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        credentialStore: { decryptBundle: () => ({}), encryptBundle: () => '' } as never,
        resolveAdapter: () => ({ downloadAttachment: downloadSpy })
      },
      msg,
      tempDir
    );
    expect(downloadSpy).not.toHaveBeenCalled();
    expect(assets).toHaveLength(0);
  });
});

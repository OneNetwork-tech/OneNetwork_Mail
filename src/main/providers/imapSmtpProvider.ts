import { randomUUID } from 'crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import type {
  AccountInput,
  Attachment,
  ConnectionTestResult,
  EmailAddress,
  FolderRole,
  OutboxMutation,
  RsvpStatus,
  SendMailInput
} from '../../shared/types';
import { classifyFocused } from '../domain/focusedClassifier';
import { buildItipReplyIcs } from '../domain/icsService';
import { parseListUnsubscribeHeader } from '../domain/unsubscribe';
import type { ProviderAdapter, ProviderContext, SyncResult } from './types';

export interface SmtpTransportLike {
  sendMail(mailOptions: nodemailer.SendMailOptions): Promise<{ messageId?: string }>;
  verify(): Promise<boolean>;
  close(): void;
}

export interface ImapSmtpDeps {
  createTransport?: (options: Record<string, unknown>) => SmtpTransportLike;
  createImapClient?: (options: ConstructorParameters<typeof ImapFlow>[0]) => ImapFlow;
}

function mapFolderRole(specialUse?: string, path?: string): FolderRole {
  const s = (specialUse ?? '').toLowerCase();
  const p = (path ?? '').toLowerCase();
  if (s === '\\inbox' || p === 'inbox') return 'inbox';
  if (s === '\\sent' || p.includes('sent')) return 'sent';
  if (s === '\\drafts' || p.includes('draft')) return 'drafts';
  if (s === '\\archive' || p.includes('archive')) return 'archive';
  if (s === '\\trash' || p.includes('trash') || p.includes('deleted')) return 'trash';
  if (s === '\\junk' || p.includes('spam') || p.includes('junk')) return 'spam';
  return 'custom';
}

function normalizeAddresses(
  list: Array<{ name?: string; address?: string }> | undefined
): EmailAddress[] {
  if (!list) return [];
  return list
    .filter((a) => Boolean(a.address))
    .map((a) => ({ name: a.name || undefined, email: a.address! }));
}

export class ImapSmtpProvider implements ProviderAdapter {
  private readonly createTransportFn: (options: Record<string, unknown>) => SmtpTransportLike;
  private readonly createImapFn: (opts: ConstructorParameters<typeof ImapFlow>[0]) => ImapFlow;

  constructor(deps?: ImapSmtpDeps) {
    this.createTransportFn =
      deps?.createTransport ??
      ((opts) => nodemailer.createTransport(opts) as unknown as SmtpTransportLike);
    this.createImapFn = deps?.createImapClient ?? ((opts) => new ImapFlow(opts));
  }

  private createImap(ctx: ProviderContext): ImapFlow | null {
    const imap = ctx.account.config.imap;
    const pass = ctx.secrets.imapPassword;
    if (!imap || !pass) return null;
    return this.createImapFn({
      host: imap.host,
      port: imap.port,
      secure: imap.secure,
      auth: { user: imap.username || ctx.account.email, pass },
      logger: false
    });
  }

  async testConnection(input: AccountInput): Promise<ConnectionTestResult> {
    let mailOk = true;
    const errors: string[] = [];

    if (input.capabilities.mail && input.config.imap && input.secrets?.imapPassword) {
      const client = this.createImapFn({
        host: input.config.imap.host,
        port: input.config.imap.port,
        secure: input.config.imap.secure,
        auth: {
          user: input.config.imap.username || input.email,
          pass: input.secrets.imapPassword
        },
        logger: false
      });
      try {
        await client.connect();
        await client.logout();
      } catch (err) {
        mailOk = false;
        errors.push(`IMAP: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (input.capabilities.mail && input.config.smtp && (input.secrets?.smtpPassword || input.secrets?.imapPassword)) {
      const transport = this.createTransportFn({
        host: input.config.smtp.host,
        port: input.config.smtp.port,
        secure: input.config.smtp.secure,
        auth: {
          user: input.config.smtp.username || input.email,
          pass: input.secrets.smtpPassword || input.secrets.imapPassword
        }
      });
      try {
        await transport.verify();
      } catch (err) {
        mailOk = false;
        errors.push(`SMTP: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        transport.close();
      }
    }

    return {
      ok: mailOk && errors.length === 0,
      mailOk,
      error: errors.length > 0 ? errors.join(' | ') : undefined
    };
  }

  async syncMail(ctx: ProviderContext): Promise<SyncResult> {
    const client = this.createImap(ctx);
    if (!client) return { added: 0 };

    const settings = ctx.settingsRepo.getSettings();
    const maxMessages = settings.syncMaxMessagesPerFolder;
    const sinceDate = new Date(Date.now() - settings.syncWindowDays * 86_400_000);
    let added = 0;

    await client.connect();
    try {
      const boxes = await client.list();
      const targetBoxes = boxes.filter((b) => {
        const role = mapFolderRole(b.specialUse, b.path);
        return role !== 'custom' || b.path.toLowerCase() === 'inbox';
      });

      for (const box of targetBoxes) {
        const role = mapFolderRole(box.specialUse, box.path);
        const folder = ctx.accountsRepo.upsertFolder({
          id: `${ctx.account.id}-${box.path.replace(/[^a-zA-Z0-9]/g, '_')}`,
          accountId: ctx.account.id,
          remoteId: box.path,
          name: box.name || box.path,
          role,
          unreadCount: 0,
          totalCount: 0,
          syncCursor: null
        });

        const lock = await client.getMailboxLock(box.path);
        try {
          const uids = await client.search({ since: sinceDate }, { uid: true });
          const sortedUids = Array.isArray(uids) ? [...uids].sort((a, b) => a - b) : [];
          const slice = sortedUids.slice(-maxMessages);
          if (slice.length === 0) continue;

          const oldestUid = slice[0];
          const existingCursor = folder.syncCursor ? Number(folder.syncCursor) : null;
          if (!existingCursor || Number.isNaN(existingCursor) || oldestUid < existingCursor) {
            ctx.accountsRepo.updateFolderCursor(folder.id, String(oldestUid));
          }

          for await (const fetched of client.fetch(slice, { uid: true, flags: true, source: true }, { uid: true })) {
            const remoteUid = String(fetched.uid);
            const existing = ctx.messagesRepo.getMessageByRemoteUid(ctx.account.id, folder.id, remoteUid);
            if (existing || !fetched.source) continue;

            const parsed = await simpleParser(fetched.source);
            const fromEntry = parsed.from?.value?.[0];
            const headersObj: Record<string, string> = {};
            parsed.headers.forEach((val, key) => {
              headersObj[key] = typeof val === 'string' ? val : String(val);
            });

            const icsAtt = parsed.attachments.find(
              (a) => a.contentType?.includes('text/calendar') || a.filename?.toLowerCase().endsWith('.ics')
            );
            const icsPayload = icsAtt ? icsAtt.content.toString('utf8') : null;
            const bodyText = parsed.text ?? '';
            const bodyHtml = typeof parsed.html === 'string' ? parsed.html : `<pre>${bodyText}</pre>`;
            const threadId =
              parsed.inReplyTo ||
              (Array.isArray(parsed.references) ? parsed.references[0] : parsed.references) ||
              parsed.messageId ||
              `${ctx.account.id}-${remoteUid}`;

            const unsub = parseListUnsubscribeHeader(
              headersObj['list-unsubscribe'],
              headersObj['list-unsubscribe-post']
            );
            const msgId = randomUUID();
            ctx.messagesRepo.upsertMessage({
              id: msgId,
              accountId: ctx.account.id,
              folderId: folder.id,
              remoteUid,
              messageIdHeader: parsed.messageId ?? null,
              threadId,
              subject: parsed.subject || '(No Subject)',
              fromName: fromEntry?.name || fromEntry?.address || 'Unknown',
              fromEmail: fromEntry?.address || '',
              to: normalizeAddresses(Array.isArray(parsed.to) ? parsed.to.flatMap((x) => x.value) : parsed.to?.value),
              cc: normalizeAddresses(Array.isArray(parsed.cc) ? parsed.cc.flatMap((x) => x.value) : parsed.cc?.value),
              bcc: [],
              snippet: bodyText.replace(/\s+/g, ' ').trim().slice(0, 140),
              bodyText,
              bodyHtml,
              date: (parsed.date ?? new Date()).toISOString(),
              isRead: fetched.flags?.has('\\Seen') ?? false,
              isStarred: fetched.flags?.has('\\Flagged') ?? false,
              isPinned: false,
              isFocused: classifyFocused({
                headers: headersObj,
                fromEmail: fromEntry?.address || ''
              }),
              isArchived: role === 'archive',
              isTrashed: role === 'trash',
              isDraft: role === 'drafts',
              snoozedUntil: null,
              hasAttachments: parsed.attachments.length > 0,
              icsPayload,
              icsRsvpStatus: icsPayload ? 'needs_action' : null,
              listUnsubscribeUrl: unsub.url,
              listUnsubscribePost: unsub.oneClickPost,
              createdAt: new Date().toISOString()
            });

            for (let attIdx = 0; attIdx < parsed.attachments.length; attIdx += 1) {
              const att = parsed.attachments[attIdx];
              ctx.messagesRepo.upsertAttachment({
                id: randomUUID(),
                messageId: msgId,
                filename: att.filename || `attachment-${attIdx + 1}`,
                mimeType: att.contentType || 'application/octet-stream',
                sizeBytes: att.size ?? att.content.length,
                localPath: null,
                contentId: att.cid ?? null,
                remotePartId: String(attIdx),
                isDownloaded: false
              });
            }

            added += 1;
          }
        } finally {
          lock.release();
        }
      }
    } finally {
      await client.logout().catch(() => {});
    }

    return { added };
  }

  async loadOlderMail(ctx: ProviderContext, folderId: string): Promise<SyncResult> {
    const folder = ctx.accountsRepo.getFolder(folderId);
    const client = this.createImap(ctx);
    if (!folder || !client) return { added: 0 };

    const cursorUid = folder.syncCursor ? Number(folder.syncCursor) : null;
    if (!cursorUid || cursorUid <= 1) return { added: 0 };

    const startUid = Math.max(1, cursorUid - 100);
    const endUid = cursorUid - 1;
    let added = 0;

    await client.connect();
    try {
      const lock = await client.getMailboxLock(folder.remoteId);
      try {
        for await (const fetched of client.fetch(`${startUid}:${endUid}`, { uid: true, flags: true, source: true }, { uid: true })) {
          const remoteUid = String(fetched.uid);
          if (ctx.messagesRepo.getMessageByRemoteUid(ctx.account.id, folder.id, remoteUid) || !fetched.source) {
            continue;
          }
          const parsed = await simpleParser(fetched.source);
          const fromEntry = parsed.from?.value?.[0];
          const headersObj: Record<string, string> = {};
          parsed.headers.forEach((val, key) => {
            headersObj[key] = typeof val === 'string' ? val : String(val);
          });
          const icsAtt = parsed.attachments.find(
            (a) => a.contentType?.includes('text/calendar') || a.filename?.toLowerCase().endsWith('.ics')
          );
          const icsPayload = icsAtt ? icsAtt.content.toString('utf8') : null;
          const unsub = parseListUnsubscribeHeader(
            headersObj['list-unsubscribe'],
            headersObj['list-unsubscribe-post']
          );
          const bodyText = parsed.text ?? '';
          const msgId = randomUUID();
          ctx.messagesRepo.upsertMessage({
            id: msgId,
            accountId: ctx.account.id,
            folderId: folder.id,
            remoteUid,
            messageIdHeader: parsed.messageId ?? null,
            threadId: parsed.inReplyTo || parsed.messageId || `${ctx.account.id}-${remoteUid}`,
            subject: parsed.subject || '(No Subject)',
            fromName: fromEntry?.name || fromEntry?.address || 'Unknown',
            fromEmail: fromEntry?.address || '',
            to: normalizeAddresses(Array.isArray(parsed.to) ? parsed.to.flatMap((x) => x.value) : parsed.to?.value),
            cc: normalizeAddresses(Array.isArray(parsed.cc) ? parsed.cc.flatMap((x) => x.value) : parsed.cc?.value),
            bcc: [],
            snippet: bodyText.replace(/\s+/g, ' ').trim().slice(0, 140),
            bodyText,
            bodyHtml: typeof parsed.html === 'string' ? parsed.html : `<pre>${bodyText}</pre>`,
            date: (parsed.date ?? new Date()).toISOString(),
            isRead: fetched.flags?.has('\\Seen') ?? false,
            isStarred: fetched.flags?.has('\\Flagged') ?? false,
            isPinned: false,
            isFocused: classifyFocused({ headers: headersObj, fromEmail: fromEntry?.address || '' }),
            isArchived: folder.role === 'archive',
            isTrashed: folder.role === 'trash',
            isDraft: folder.role === 'drafts',
            snoozedUntil: null,
            hasAttachments: parsed.attachments.length > 0,
            icsPayload,
            icsRsvpStatus: icsPayload ? 'needs_action' : null,
            listUnsubscribeUrl: unsub.url,
            listUnsubscribePost: unsub.oneClickPost,
            createdAt: new Date().toISOString()
          });
          for (let attIdx = 0; attIdx < parsed.attachments.length; attIdx += 1) {
            const att = parsed.attachments[attIdx];
            ctx.messagesRepo.upsertAttachment({
              id: randomUUID(),
              messageId: msgId,
              filename: att.filename || `attachment-${attIdx + 1}`,
              mimeType: att.contentType || 'application/octet-stream',
              sizeBytes: att.size ?? att.content.length,
              localPath: null,
              contentId: att.cid ?? null,
              remotePartId: String(attIdx),
              isDownloaded: false
            });
          }
          added += 1;
        }
        ctx.accountsRepo.updateFolderCursor(folder.id, String(startUid));
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => {});
    }

    return { added };
  }

  async downloadAttachment(
    ctx: ProviderContext,
    message: { remoteUid: string | null; folderId?: string },
    attachment: Attachment
  ): Promise<Buffer | null> {
    const client = this.createImap(ctx);
    if (!client || !message.remoteUid) return null;
    const folder = message.folderId ? ctx.accountsRepo.getFolder(message.folderId) : null;
    const mailbox = folder?.remoteId || 'INBOX';

    await client.connect();
    try {
      const lock = await client.getMailboxLock(mailbox);
      try {
        for await (const fetched of client.fetch(message.remoteUid, { source: true }, { uid: true })) {
          if (!fetched.source) continue;
          const parsed = await simpleParser(fetched.source);
          const byIdx =
            attachment.remotePartId !== null && attachment.remotePartId !== undefined
              ? parsed.attachments[Number(attachment.remotePartId)]
              : undefined;
          const match =
            byIdx ??
            parsed.attachments.find(
              (a) =>
                (attachment.contentId && a.cid === attachment.contentId) ||
                a.filename === attachment.filename
            );
          if (match) return match.content;
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => {});
    }
    return null;
  }

  startIdleWatcher(ctx: ProviderContext, onNewMail: () => void): () => void {
    const client = this.createImap(ctx);
    if (!client) return () => {};
    let stopped = false;

    // Attach error listener before connecting so dropped sockets never crash the main process
    client.on('error', () => {
      // Silent fallback to interval polling when IMAP IDLE socket drops
    });

    const run = async (): Promise<void> => {
      try {
        await client.connect();
        await client.mailboxOpen('INBOX');
        client.on('exists', () => {
          if (!stopped) onNewMail();
        });
      } catch {
        // Silent fallback to interval polling when IMAP IDLE drops
      }
    };
    void run();

    return () => {
      stopped = true;
      void client.logout().catch(() => {});
    };
  }

  async sendMail(
    ctx: ProviderContext,
    input: SendMailInput
  ): Promise<{ remoteId?: string; threadId?: string; messageIdHeader?: string }> {
    const smtp = ctx.account.config.smtp;
    const pass = ctx.secrets.smtpPassword || ctx.secrets.imapPassword;
    if (!smtp || !pass) {
      throw new Error('SMTP server configuration or password is missing.');
    }

    const generatedMessageId = `<${randomUUID()}@meridian.local>`;
    let inReplyTo: string | undefined;
    let references: string[] | undefined;
    if (input.inReplyToThreadId) {
      const threadMsgs = ctx.messagesRepo.getThreadMessages(input.inReplyToThreadId);
      const refIds = threadMsgs
        .map((m) => m.messageIdHeader)
        .filter((h): h is string => Boolean(h));
      if (refIds.length > 0) {
        inReplyTo = refIds[refIds.length - 1];
        references = refIds;
      }
    }

    const transport = this.createTransportFn({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.username || ctx.account.email, pass }
    });

    try {
      const info = await transport.sendMail({
        messageId: generatedMessageId,
        inReplyTo,
        references,
        from: `"${ctx.account.name}" <${ctx.account.email}>`,
        to: input.to.map((a) => (a.name ? `"${a.name}" <${a.email}>` : a.email)).join(', '),
        cc: input.cc?.map((a) => a.email).join(', '),
        bcc: input.bcc?.map((a) => a.email).join(', '),
        subject: input.subject,
        text: input.bodyText,
        html: input.bodyHtml,
        headers: input.autoSubmitted
          ? {
              'Auto-Submitted': 'auto-replied',
              'X-Auto-Response-Suppress': 'All'
            }
          : undefined,
        attachments: input.attachments?.map((a) => ({
          filename: a.filename,
          path: a.path,
          contentType: a.mimeType
        }))
      });
      const finalMsgId = info.messageId || generatedMessageId;
      return { remoteId: finalMsgId, messageIdHeader: finalMsgId };
    } finally {
      transport.close();
    }
  }

  async rsvpInvite(
    ctx: ProviderContext,
    payload: {
      messageId: string;
      status: RsvpStatus;
      uid: string;
      organizerEmail: string;
      title: string;
      startAt: string;
      endAt: string;
      sequence: number;
    }
  ): Promise<void> {
    const smtp = ctx.account.config.smtp;
    const pass = ctx.secrets.smtpPassword || ctx.secrets.imapPassword;
    if (!smtp || !pass) return;

    const replyIcs = buildItipReplyIcs({
      uid: payload.uid,
      sequence: payload.sequence,
      title: payload.title,
      startAt: payload.startAt,
      endAt: payload.endAt,
      organizerEmail: payload.organizerEmail,
      attendeeEmail: ctx.account.email,
      attendeeName: ctx.account.name,
      status: payload.status
    });

    const label =
      payload.status === 'accepted'
        ? 'Accepted'
        : payload.status === 'tentative'
          ? 'Tentative'
          : 'Declined';

    const transport = this.createTransportFn({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.username || ctx.account.email, pass }
    });

    try {
      await transport.sendMail({
        from: `"${ctx.account.name}" <${ctx.account.email}>`,
        to: payload.organizerEmail,
        subject: `${label}: ${payload.title}`,
        text: `${ctx.account.name} responded ${label} to "${payload.title}".`,
        icalEvent: {
          method: 'REPLY',
          content: replyIcs
        }
      });
    } finally {
      transport.close();
    }
  }

  async applyOutboxMutation(mutation: OutboxMutation, ctx: ProviderContext): Promise<void> {
    if (mutation.entityType === 'mail' && mutation.action === 'flag_update') {
      const client = this.createImap(ctx);
      if (!client) return;
      const threadId = String(mutation.payload.threadId ?? '');
      const msgs = ctx.messagesRepo.getThreadMessages(threadId).filter((m) => Boolean(m.remoteUid));
      if (msgs.length === 0) return;

      await client.connect();
      try {
        for (const msg of msgs) {
          const folder = ctx.accountsRepo.getFolder(msg.folderId);
          if (!folder || !msg.remoteUid) continue;
          const lock = await client.getMailboxLock(folder.remoteId);
          try {
            if (mutation.payload.isRead === true) {
              await client.messageFlagsAdd(msg.remoteUid, ['\\Seen'], { uid: true });
            } else if (mutation.payload.isRead === false) {
              await client.messageFlagsRemove(msg.remoteUid, ['\\Seen'], { uid: true });
            }
            if (mutation.payload.isStarred === true) {
              await client.messageFlagsAdd(msg.remoteUid, ['\\Flagged'], { uid: true });
            } else if (mutation.payload.isStarred === false) {
              await client.messageFlagsRemove(msg.remoteUid, ['\\Flagged'], { uid: true });
            }
            if (mutation.payload.isTrashed === true) {
              const trashFolder = ctx.accountsRepo.getFolderByRole(ctx.account.id, 'trash');
              if (trashFolder && trashFolder.remoteId !== folder.remoteId) {
                await client.messageMove(msg.remoteUid, trashFolder.remoteId, { uid: true });
              }
            } else if (mutation.payload.isArchived === true) {
              const archiveFolder = ctx.accountsRepo.getFolderByRole(ctx.account.id, 'archive');
              if (archiveFolder && archiveFolder.remoteId !== folder.remoteId) {
                await client.messageMove(msg.remoteUid, archiveFolder.remoteId, { uid: true });
              }
            }
          } finally {
            lock.release();
          }
        }
      } finally {
        await client.logout().catch(() => {});
      }
    } else if (mutation.entityType === 'rsvp' && mutation.action === 'rsvp_reply') {
      await this.rsvpInvite(ctx, mutation.payload as Parameters<ImapSmtpProvider['rsvpInvite']>[1]);
    }
  }
}

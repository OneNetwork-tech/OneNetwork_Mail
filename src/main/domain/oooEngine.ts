import type { Account, Message, OutOfOfficeConfig, SendMailInput } from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { OooRepo } from '../db/oooRepo';

export interface OooEngineDeps {
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  oooRepo: OooRepo;
  sendAutoReply: (input: SendMailInput) => Promise<void>;
}

const AUTOMATED_SENDER_REGEX =
  /(no-?reply|donotreply|do-not-reply|mailer-daemon|postmaster|bounce|auto-?reply|notifications?@|daemon@|newsletter@)/i;

function getDomain(email: string): string {
  const idx = email.lastIndexOf('@');
  return idx >= 0 ? email.slice(idx + 1).trim().toLowerCase() : '';
}

export function shouldSkipOooReply(
  msg: Message,
  account: Account,
  ownEmails: Set<string>,
  config: OutOfOfficeConfig
): boolean {
  const sender = (msg.fromEmail ?? '').trim().toLowerCase();
  if (!sender || !sender.includes('@')) return true;
  if (ownEmails.has(sender)) return true;
  if (AUTOMATED_SENDER_REGEX.test(sender)) return true;
  if (msg.listUnsubscribeUrl) return true;
  if (msg.isDraft || msg.isTrashed || msg.isArchived) return true;

  if (config.internalOnly) {
    const accDomain = getDomain(account.email);
    const senderDomain = getDomain(sender);
    if (!accDomain || senderDomain !== accDomain) return true;
  }

  return false;
}

export async function processOooAutoReplies(
  deps: OooEngineDeps,
  accountId: string,
  nowIso = new Date().toISOString()
): Promise<{ sent: number }> {
  const config = deps.oooRepo.getConfig(accountId);
  if (!config || !config.enabled) return { sent: 0 };

  // When native Gmail/Microsoft server-side OOO is synced and active, suppress duplicate local replies
  if (config.remoteSyncedAt) return { sent: 0 };

  const nowMs = new Date(nowIso).getTime();
  const startMs = new Date(config.startAt).getTime();
  const endMs = new Date(config.endAt).getTime();
  if (Number.isNaN(nowMs) || Number.isNaN(startMs) || Number.isNaN(endMs)) return { sent: 0 };
  if (nowMs < startMs || nowMs > endMs) return { sent: 0 };

  const account = deps.accountsRepo.getAccount(accountId);
  if (!account) return { sent: 0 };

  const enabledMs = new Date(config.enabledAt).getTime();
  const cutoffMs = Number.isNaN(enabledMs) ? startMs : Math.max(startMs, enabledMs);

  const ownEmails = new Set(
    deps.accountsRepo
      .listAccounts()
      .map((a) => a.email.trim().toLowerCase())
      .filter(Boolean)
  );

  const recentInbox = deps.messagesRepo
    .listRecentInboxMessages(100)
    .filter((m) => m.accountId === accountId);

  let sent = 0;
  for (const msg of recentInbox) {
    const msgMs = new Date(msg.date).getTime();
    if (Number.isNaN(msgMs) || msgMs < cutoffMs || msgMs > endMs) continue;
    if (shouldSkipOooReply(msg, account, ownEmails, config)) continue;

    const senderEmail = msg.fromEmail.trim().toLowerCase();
    if (deps.oooRepo.hasSentInWindow(accountId, senderEmail, config.sessionId)) continue;

    const replySubject = config.subject.trim()
      ? `${config.subject.trim()}: ${msg.subject}`
      : `Out of Office: ${msg.subject}`;
    const bodyText = config.bodyText.trim() || 'I am currently out of office and will respond upon my return.';
    const bodyHtml = `<p>${bodyText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</p>`;

    try {
      await deps.sendAutoReply({
        accountId,
        to: [{ name: msg.fromName, email: senderEmail }],
        subject: replySubject,
        bodyText,
        bodyHtml,
        inReplyToThreadId: msg.threadId,
        autoSubmitted: true
      });
      deps.oooRepo.recordSent(accountId, senderEmail, config.sessionId, nowIso);
      sent += 1;
    } catch {
      // Never block mail sync if a single auto-reply send fails
    }
  }

  return { sent };
}

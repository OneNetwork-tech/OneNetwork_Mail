import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Archive,
  BellRing,
  CalendarPlus,
  Check,
  CheckSquare,
  Clock,
  Download,
  ExternalLink,
  FolderOpen,
  Forward,
  HelpCircle,
  MailOpen,
  MailX,
  Paperclip,
  Pin,
  Reply,
  ReplyAll,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import type { AiSummaryResult } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';
import { SnoozePopover } from './SnoozePopover';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ThreadReaderProps {
  isPopout?: boolean;
  onClosePopout?: () => void;
}

export function ThreadReader({ isPopout = false, onClosePopout }: ThreadReaderProps = {}): React.ReactElement {
  const activeMessages = useAppStore((s) => s.activeMessages);
  const activeThreadId = useAppStore((s) => s.activeThreadId);
  const activeThreadLabels = useAppStore((s) => s.activeThreadLabels);
  const labels = useAppStore((s) => s.labels);
  const followUps = useAppStore((s) => s.followUps);
  const accounts = useAppStore((s) => s.accounts);
  const updateThreadFlags = useAppStore((s) => s.updateThreadFlags);
  const snoozeThread = useAppStore((s) => s.snoozeThread);
  const loadRemoteImagesForActiveThread = useAppStore((s) => s.loadRemoteImagesForActiveThread);
  const trustSender = useAppStore((s) => s.trustSender);
  const rsvpInvite = useAppStore((s) => s.rsvpInvite);
  const openComposer = useAppStore((s) => s.openComposer);
  const openPopout = useAppStore((s) => s.openPopout);
  const openEventFromMessage = useAppStore((s) => s.openEventFromMessage);
  const saveTask = useAppStore((s) => s.saveTask);
  const sendComposedMail = useAppStore((s) => s.sendComposedMail);
  const setThreadLabels = useAppStore((s) => s.setThreadLabels);
  const dismissFollowUp = useAppStore((s) => s.dismissFollowUp);
  const snoozeFollowUp = useAppStore((s) => s.snoozeFollowUp);
  const pushToast = useAppStore((s) => s.pushToast);

  const [showSnooze, setShowSnooze] = useState(false);
  const [showLabelPopover, setShowLabelPopover] = useState(false);
  const [quickReplyText, setQuickReplyText] = useState('');
  const [sendingQuickReply, setSendingQuickReply] = useState(false);
  const [aiSummary, setAiSummary] = useState<AiSummaryResult | null>(null);
  const [aiSummaryThreadId, setAiSummaryThreadId] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);

  const latest = activeMessages[activeMessages.length - 1];
  const account = useMemo(
    () => accounts.find((a) => a.id === latest?.accountId),
    [accounts, latest?.accountId]
  );

  if (!activeThreadId || !latest) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
        style={{ backgroundColor: 'var(--bg-panel)' }}
      >
        <div className="rounded-2xl border p-6 text-slate-400">
          <MailOpen className="mx-auto h-8 w-8 text-indigo-400/70" />
          <p className="mt-3 text-sm font-medium">Select a conversation to read</p>
          <p className="mt-1 text-xs text-slate-500">
            Use <kbd className="rounded border px-1">J</kbd> / <kbd className="rounded border px-1">K</kbd> to navigate or{' '}
            <kbd className="rounded border px-1">Ctrl+K</kbd> for Command Palette.
          </p>
        </div>
      </main>
    );
  }

  const totalBlockedRemote = activeMessages.reduce((sum, m) => sum + m.blockedRemoteCount, 0);
  const firstBlockedSender =
    activeMessages.find((m) => m.blockedRemoteCount > 0)?.fromEmail ?? latest.fromEmail;
  const unsubscribeMsg = activeMessages.find((m) => Boolean(m.listUnsubscribeUrl));
  const currentSummary = aiSummaryThreadId === activeThreadId ? aiSummary : null;
  const threadLabels = activeThreadLabels;
  const activeFollowUp = followUps.find(
    (f) => f.threadId === activeThreadId && (f.status === 'due' || f.status === 'pending')
  );

  const openReplyOrForward = (draft: Parameters<typeof openComposer>[0]): void => {
    if (isPopout) {
      void openPopout({ kind: 'composer', draft });
    } else {
      openComposer(draft);
    }
  };

  const handleToggleThreadLabel = async (labelId: string): Promise<void> => {
    const currentIds = threadLabels.map((l) => l.id);
    const nextIds = currentIds.includes(labelId)
      ? currentIds.filter((id) => id !== labelId)
      : [...currentIds, labelId];
    await setThreadLabels(activeThreadId, nextIds);
  };

  const handleSummarize = async (): Promise<void> => {
    if (!window.meridian?.summarizeThread) return;
    setSummarizing(true);
    try {
      const res = await window.meridian.summarizeThread(activeThreadId);
      setAiSummary(res);
      setAiSummaryThreadId(activeThreadId);
    } finally {
      setSummarizing(false);
    }
  };

  const handleUnsubscribe = async (messageId: string): Promise<void> => {
    const res = await window.meridian?.unsubscribeMessage?.(messageId);
    if (res) {
      pushToast({ tone: res.ok ? 'success' : 'error', title: res.message });
    }
  };

  const handleQuickReply = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!quickReplyText.trim()) return;
    setSendingQuickReply(true);
    try {
      await sendComposedMail({
        accountId: latest.accountId,
        to: [{ name: latest.fromName, email: latest.fromEmail }],
        subject: latest.subject.startsWith('Re:') ? latest.subject : `Re: ${latest.subject}`,
        bodyText: quickReplyText.trim(),
        bodyHtml: `<p>${quickReplyText.trim().replace(/\n/g, '<br/>')}</p>`,
        inReplyToThreadId: latest.threadId
      });
      setQuickReplyText('');
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Failed to send reply',
        detail: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setSendingQuickReply(false);
    }
  };

  return (
    <main
      aria-label="Conversation Reader"
      className="flex min-w-0 flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-panel)' }}
    >
      {/* Clean Action Header */}
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {account && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: `${account.color}20`,
                  color: account.color
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: account.color }} />
                {account.name}
              </span>
            )}
            <span className="text-xs text-slate-500">
              {activeMessages.length} message{activeMessages.length > 1 ? 's' : ''}
            </span>
          </div>
          <h1 className="mt-1 truncate text-base font-semibold">{latest.subject}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {threadLabels.map((lbl) => (
              <span
                key={lbl.id}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                style={{ borderColor: `${lbl.color}66`, color: lbl.color }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: lbl.color }} />
                {lbl.name}
              </span>
            ))}
            {labels.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Manage labels"
                  onClick={() => setShowLabelPopover((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[10px] text-slate-400 hover:border-indigo-500/50 hover:text-indigo-300"
                >
                  <Tag className="h-2.5 w-2.5" />+ Label
                </button>
                {showLabelPopover && (
                  <div
                    className="absolute left-0 top-6 z-30 w-44 rounded-lg border p-1 shadow-xl"
                    style={{ backgroundColor: 'var(--bg-elevated)' }}
                  >
                    {labels.map((lbl) => {
                      const applied = threadLabels.some((t) => t.id === lbl.id);
                      return (
                        <button
                          key={lbl.id}
                          type="button"
                          onClick={() => void handleToggleThreadLabel(lbl.id)}
                          className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs hover:bg-slate-500/15"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: lbl.color }}
                            />
                            {lbl.name}
                          </span>
                          {applied && <Check className="h-3 w-3 text-indigo-400" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-1">
          {!isPopout && (
            <button
              type="button"
              title="Pop out thread into separate window"
              aria-label="Pop out thread"
              onClick={() => void openPopout({ kind: 'thread', threadId: activeThreadId })}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-500/10 hover:text-indigo-400"
            >
              <ExternalLink className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            disabled={summarizing}
            onClick={() => void handleSummarize()}
            className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-indigo-400 transition hover:border-indigo-500/60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {summarizing ? 'Summarizing...' : 'AI Summary'}
          </button>

          {unsubscribeMsg && (
            <button
              type="button"
              onClick={() => void handleUnsubscribe(unsubscribeMsg.id)}
              className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
            >
              <MailX className="h-3.5 w-3.5" />
              Unsubscribe
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              void saveTask({
                title: latest.subject.replace(/^(Re:|Fwd:)\s*/i, '') || 'Follow up email',
                notes: latest.snippet,
                durationMinutes: 30,
                priority: 'medium',
                sourceMessageId: latest.id
              })
            }
            className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-emerald-400 transition hover:border-emerald-500/60"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            Turn into Task
          </button>

          <button
            type="button"
            onClick={() => openEventFromMessage(latest)}
            className="mr-1 flex items-center gap-1.5 rounded-lg bg-indigo-600/15 px-2.5 py-1.5 text-xs font-medium text-indigo-400 transition hover:bg-indigo-600 hover:text-white"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Schedule from Email
          </button>

          <button
            type="button"
            title="Archive (E)"
            aria-label="Archive"
            onClick={async () => {
              await updateThreadFlags(latest.threadId, { isArchived: true });
              if (isPopout) onClosePopout?.();
            }}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-500/10 hover:text-emerald-400"
          >
            <Archive className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Snooze (H)"
            aria-label="Snooze"
            onClick={() => setShowSnooze((v) => !v)}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-500/10 hover:text-amber-400"
          >
            <Clock className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Pin"
            aria-label="Pin"
            onClick={() => void updateThreadFlags(latest.threadId, { isPinned: !latest.isPinned })}
            className={`rounded-lg p-2 hover:bg-slate-500/10 ${
              latest.isPinned ? 'text-indigo-400' : 'text-slate-400'
            }`}
          >
            <Pin className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Star (S)"
            aria-label="Star"
            onClick={() =>
              void updateThreadFlags(latest.threadId, { isStarred: !latest.isStarred })
            }
            className={`rounded-lg p-2 hover:bg-slate-500/10 ${
              latest.isStarred ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <Star className={`h-4 w-4 ${latest.isStarred ? 'fill-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            title="Delete (#)"
            aria-label="Delete"
            onClick={async () => {
              await updateThreadFlags(latest.threadId, { isTrashed: true });
              if (isPopout) onClosePopout?.();
            }}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-500/10 hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>

          {showSnooze && (
            <SnoozePopover
              onSelect={async (until) => {
                await snoozeThread(latest.threadId, until);
                if (isPopout) onClosePopout?.();
              }}
              onClose={() => setShowSnooze(false)}
            />
          )}
        </div>
      </div>

      {/* Active Follow-Up Banner */}
      {activeFollowUp && (
        <div className="flex items-center justify-between gap-3 border-b bg-amber-500/15 px-5 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              {activeFollowUp.status === 'due'
                ? `Follow-up reminder due — no reply yet from ${activeFollowUp.recipientEmail}.`
                : `Waiting for reply from ${activeFollowUp.recipientEmail} (reminds ${new Date(
                    activeFollowUp.remindAt
                  ).toLocaleDateString()}).`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void snoozeFollowUp(activeFollowUp.id, 2)}
              className="rounded-md border border-amber-400/40 px-2 py-1 font-medium hover:bg-amber-500/20"
            >
              Snooze +2d
            </button>
            <button
              type="button"
              aria-label="Dismiss follow-up"
              onClick={() => void dismissFollowUp(activeFollowUp.id)}
              className="rounded-md bg-amber-500/25 px-2.5 py-1 font-medium hover:bg-amber-500/35"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Privacy Shield Banner */}
      {totalBlockedRemote > 0 && (
        <div className="flex items-center justify-between gap-3 border-b bg-amber-500/10 px-5 py-2 text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              {totalBlockedRemote} remote image{totalBlockedRemote > 1 ? 's' : ''} / tracking pixel
              {totalBlockedRemote > 1 ? 's' : ''} blocked for your privacy.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadRemoteImagesForActiveThread()}
              className="rounded-md bg-amber-500/20 px-2.5 py-1 font-medium hover:bg-amber-500/30"
            >
              Load images
            </button>
            <button
              type="button"
              onClick={() => void trustSender(firstBlockedSender, true)}
              className="rounded-md border border-amber-400/40 px-2.5 py-1 font-medium hover:bg-amber-500/20"
            >
              Always trust sender
            </button>
          </div>
        </div>
      )}

      {/* AI Thread Summary Card */}
      {currentSummary && (
        <div className="border-b bg-indigo-500/10 px-5 py-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              Thread Brief {currentSummary.usedLocalFallback ? '(Offline Local)' : '(AI)'}
            </span>
            <button
              type="button"
              onClick={() => setAiSummaryThreadId(null)}
              className="text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-slate-200">{currentSummary.summary}</p>
          {currentSummary.actionItems.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-slate-300">
              {currentSummary.actionItems.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Messages Stack */}
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {activeMessages.map((msg) => {
          // Never fall back to raw unsanitized msg.bodyHtml when sanitizedHtml is empty
          const rawSafe = msg.sanitizedHtml ?? '';
          const safeHtml = DOMPurify.sanitize(rawSafe, {
            USE_PROFILES: { html: true },
            FORBID_TAGS: ['style', 'form', 'iframe', 'object', 'embed', 'video', 'audio']
          });

          return (
            <article
              key={msg.id}
              className="rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600/20 text-xs font-semibold text-indigo-400">
                    {(msg.fromName || msg.fromEmail).slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{msg.fromName}</span>
                      <span className="text-xs text-slate-500">&lt;{msg.fromEmail}&gt;</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      To: {msg.to.map((r) => r.name || r.email).join(', ') || 'Me'}
                      {msg.cc.length > 0 && ` · Cc: ${msg.cc.map((r) => r.email).join(', ')}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">
                    {new Date(msg.date).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit'
                    })}
                  </span>
                  <button
                    type="button"
                    title="Reply (R)"
                    onClick={() =>
                      openReplyOrForward({
                        accountId: msg.accountId,
                        to: msg.fromEmail,
                        subject: msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`,
                        inReplyToThreadId: msg.threadId,
                        mode: 'reply'
                      })
                    }
                    className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
                  >
                    <Reply className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Reply All (A)"
                    onClick={() =>
                      openReplyOrForward({
                        accountId: msg.accountId,
                        to: msg.fromEmail,
                        cc: msg.cc.map((c) => c.email).join(', '),
                        subject: msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`,
                        inReplyToThreadId: msg.threadId,
                        mode: 'reply_all'
                      })
                    }
                    className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
                  >
                    <ReplyAll className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Forward (F)"
                    onClick={() =>
                      openReplyOrForward({
                        accountId: msg.accountId,
                        to: '',
                        subject: msg.subject.startsWith('Fwd:')
                          ? msg.subject
                          : `Fwd: ${msg.subject}`,
                        bodyText: `\n\n--- Forwarded message ---\nFrom: ${msg.fromName} <${msg.fromEmail}>\n\n${msg.bodyText}`,
                        mode: 'forward'
                      })
                    }
                    className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-slate-200"
                  >
                    <Forward className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline ICS Meeting Invite RSVP Card */}
              {msg.icsPayload && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                      Calendar Invitation
                    </div>
                    <div className="mt-0.5 text-sm font-medium">{msg.subject}</div>
                    <div className="text-xs text-slate-400">
                      Current response:{' '}
                      <span className="font-semibold capitalize">
                        {(msg.icsRsvpStatus ?? 'needs_action').replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void rsvpInvite(msg.id, 'accepted')}
                      className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        msg.icsRsvpStatus === 'accepted'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-600/15 text-emerald-400 hover:bg-emerald-600 hover:text-white'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void rsvpInvite(msg.id, 'tentative')}
                      className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        msg.icsRsvpStatus === 'tentative'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-500/15 text-amber-400 hover:bg-amber-600 hover:text-white'
                      }`}
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      Tentative
                    </button>
                    <button
                      type="button"
                      onClick={() => void rsvpInvite(msg.id, 'declined')}
                      className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        msg.icsRsvpStatus === 'declined'
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-500/15 text-rose-400 hover:bg-rose-600 hover:text-white'
                      }`}
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {/* Sanitized Email Content */}
              <div
                className="meridian-email-prose mt-4"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />

              {/* Lazy-Download & Native Open Attachments */}
              {msg.attachments.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
                  {msg.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs"
                      style={{ backgroundColor: 'var(--bg-panel)' }}
                    >
                      <Paperclip className="h-3.5 w-3.5 text-indigo-400" />
                      <span className="font-medium">{att.filename}</span>
                      <span className="text-slate-500">{formatBytes(att.sizeBytes)}</span>
                      <button
                        type="button"
                        title="Download attachment"
                        onClick={async () => {
                          const downloaded = await window.meridian.downloadAttachment(att.id);
                          await useAppStore.getState().selectThread(activeThreadId);
                          pushToast({
                            tone: 'success',
                            title: `Saved ${downloaded.filename}`,
                            detail: downloaded.localPath ?? undefined
                          });
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-indigo-400"
                      >
                        <Download className="h-3 w-3" />
                      </button>
                      {att.isDownloaded && (
                        <>
                          <button
                            type="button"
                            title="Open file"
                            onClick={() => void window.meridian?.openAttachment?.(att.id)}
                            className="rounded p-1 text-emerald-400 hover:bg-emerald-500/15"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Show in Explorer"
                            onClick={() => void window.meridian?.revealAttachment?.(att.id)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-500/15"
                          >
                            <FolderOpen className="h-3 w-3" />
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Inline Quick Reply Bar */}
      <form
        onSubmit={(e) => void handleQuickReply(e)}
        className="border-t p-3"
        style={{ backgroundColor: 'var(--bg-sidebar)' }}
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={quickReplyText}
            onChange={(e) => setQuickReplyText(e.target.value)}
            placeholder={`Quick reply to ${latest.fromName} from ${account?.email ?? 'account'}...`}
            className="h-9 flex-1 rounded-lg border px-3 text-xs outline-none focus:border-indigo-500"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          />
          <button
            type="submit"
            disabled={sendingQuickReply || !quickReplyText.trim()}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Reply
          </button>
        </div>
      </form>
    </main>
  );
}

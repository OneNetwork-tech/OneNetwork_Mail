import React, { useState } from 'react';
import {
  Archive,
  Calendar,
  Clock,
  Paperclip,
  Pin,
  Search,
  Star,
  Trash2
} from 'lucide-react';
import type { MailFilterMode } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';
import { SnoozePopover } from './SnoozePopover';

const FILTER_CHIPS: Array<{ id: MailFilterMode; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'focused', label: 'Focused' },
  { id: 'other', label: 'Other' },
  { id: 'unread', label: 'Unread' },
  { id: 'attachments', label: 'Attachments' }
];

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ThreadList(): React.ReactElement {
  const threads = useAppStore((s) => s.threads);
  const folders = useAppStore((s) => s.folders);
  const activeThreadId = useAppStore((s) => s.activeThreadId);
  const selectThread = useAppStore((s) => s.selectThread);
  const resumeDraftInComposer = useAppStore((s) => s.resumeDraftInComposer);
  const filterMode = useAppStore((s) => s.filterMode);
  const setFilterMode = useAppStore((s) => s.setFilterMode);
  const inlineSearch = useAppStore((s) => s.inlineSearch);
  const setInlineSearch = useAppStore((s) => s.setInlineSearch);
  const updateThreadFlags = useAppStore((s) => s.updateThreadFlags);
  const snoozeThread = useAppStore((s) => s.snoozeThread);
  const refreshAccountsAndMeta = useAppStore((s) => s.refreshAccountsAndMeta);
  const pushToast = useAppStore((s) => s.pushToast);
  const smartView = useAppStore((s) => s.smartView);
  const selectedFolderId = useAppStore((s) => s.selectedFolderId);
  const selectedAccountIds = useAppStore((s) => s.selectedAccountIds);

  const [snoozeTargetId, setSnoozeTargetId] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const handleLoadOlder = async (): Promise<void> => {
    const targetFolder =
      (selectedFolderId ? folders.find((f) => f.id === selectedFolderId && f.syncCursor) : undefined) ??
      (selectedAccountIds.length > 0
        ? folders.find((f) => f.role === 'inbox' && selectedAccountIds.includes(f.accountId) && f.syncCursor)
        : undefined) ??
      folders.find((f) => f.role === 'inbox' && f.syncCursor);
    if (!targetFolder) {
      pushToast({ tone: 'info', title: 'All local messages are already loaded' });
      return;
    }
    setLoadingOlder(true);
    try {
      const res = await window.meridian.loadOlderMessages(targetFolder.accountId, targetFolder.id);
      await refreshAccountsAndMeta();
      pushToast({ tone: 'info', title: `Loaded ${res.added} older message(s)` });
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <section
      aria-label="Thread List"
      className="flex h-full w-[360px] shrink-0 flex-col border-r"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      <div className="border-b p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={inlineSearch}
            onChange={(e) => void setInlineSearch(e.target.value)}
            placeholder={`Filter ${smartView.replace('_', ' ')}...`}
            className="h-8 w-full rounded-lg border pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1">
          {FILTER_CHIPS.map((chip) => {
            const active = filterMode === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => void setFilterMode(chip.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:bg-slate-500/10 hover:text-slate-200'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y">
        {threads.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center p-6 text-center text-xs text-slate-500">
            <p className="font-medium text-slate-400">Inbox Zero</p>
            <p className="mt-1">No conversations match this filter.</p>
          </div>
        ) : (
          threads.map((thread) => {
            const selected = thread.threadId === activeThreadId;
            const unread = thread.unreadCount > 0;
            const primarySender = thread.participants[thread.participants.length - 1];

            return (
              <div
                key={thread.threadId}
                role="button"
                tabIndex={0}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/x-meridian-thread',
                    JSON.stringify({
                      threadId: thread.threadId,
                      accountId: thread.accountId,
                      subject: thread.subject,
                      snippet: thread.snippet,
                      fromName: primarySender?.name || '',
                      fromEmail: primarySender?.email || '',
                      latestMessageId: thread.latestMessageId
                    })
                  );
                }}
                onClick={() => {
                  if (smartView === 'drafts' && thread.isDraft) {
                    void resumeDraftInComposer(thread.threadId);
                  } else {
                    void selectThread(thread.threadId);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (smartView === 'drafts' && thread.isDraft) {
                      void resumeDraftInComposer(thread.threadId);
                    } else {
                      void selectThread(thread.threadId);
                    }
                  }
                }}
                className={`group relative cursor-pointer px-3 py-3 transition ${
                  selected ? 'border-l-2 border-l-indigo-500' : 'hover:bg-slate-500/5'
                }`}
                style={selected ? { backgroundColor: 'var(--bg-selected)' } : undefined}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      title={thread.accountEmail}
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: thread.accountColor }}
                    />
                    <span
                      className={`truncate text-xs ${
                        unread ? 'font-semibold' : 'font-medium text-slate-400'
                      }`}
                    >
                      {primarySender?.name || primarySender?.email || 'Unknown'}
                    </span>
                    {thread.messageCount > 1 && (
                      <span className="rounded bg-slate-500/15 px-1 text-[10px] text-slate-400">
                        {thread.messageCount}
                      </span>
                    )}
                  </div>

                  <span className="shrink-0 text-[11px] text-slate-500 group-hover:hidden">
                    {formatShortDate(thread.latestDate)}
                  </span>

                  <div
                    className="hidden items-center gap-0.5 group-hover:flex"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="Archive (E)"
                      aria-label="Archive thread"
                      onClick={() =>
                        void updateThreadFlags(thread.threadId, { isArchived: true })
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-emerald-400"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Snooze (H)"
                      aria-label="Snooze thread"
                      onClick={() =>
                        setSnoozeTargetId(
                          snoozeTargetId === thread.threadId ? null : thread.threadId
                        )
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-amber-400"
                    >
                      <Clock className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Pin"
                      aria-label="Pin thread"
                      onClick={() =>
                        void updateThreadFlags(thread.threadId, { isPinned: !thread.isPinned })
                      }
                      className={`rounded p-1 hover:bg-slate-500/15 ${
                        thread.isPinned ? 'text-indigo-400' : 'text-slate-400'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Trash (#)"
                      aria-label="Trash thread"
                      onClick={() =>
                        void updateThreadFlags(thread.threadId, { isTrashed: true })
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-1 flex items-center gap-1.5">
                  {unread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />}
                  <p
                    className={`truncate text-xs ${
                      unread ? 'font-semibold' : 'text-slate-300'
                    }`}
                  >
                    {thread.subject}
                  </p>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="truncate text-[11px] text-slate-500">{thread.snippet}</p>
                  <div className="flex shrink-0 items-center gap-1 text-slate-400">
                    {thread.hasInvite && (
                      <Calendar className="h-3 w-3 text-indigo-400" aria-label="Meeting invite" />
                    )}
                    {thread.hasAttachments && <Paperclip className="h-3 w-3" />}
                    {thread.isStarred && <Star className="h-3 w-3 fill-amber-400 text-amber-400" />}
                    {thread.isPinned && <Pin className="h-3 w-3 text-indigo-400" />}
                  </div>
                </div>

                {snoozeTargetId === thread.threadId && (
                  <SnoozePopover
                    onSelect={(until) => void snoozeThread(thread.threadId, until)}
                    onClose={() => setSnoozeTargetId(null)}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="border-t p-2">
        <button
          type="button"
          disabled={loadingOlder}
          onClick={() => void handleLoadOlder()}
          className="w-full rounded-lg border py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-indigo-500/50 hover:text-indigo-400 disabled:opacity-50"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
        </button>
      </div>
    </section>
  );
}

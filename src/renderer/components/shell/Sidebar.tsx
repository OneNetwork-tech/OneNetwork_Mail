import React, { useState } from 'react';
import {
  Archive,
  BellRing,
  Clock,
  FileEdit,
  Inbox,
  Pin,
  Plus,
  Send,
  SendHorizonal,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import type { MailSmartView } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

const SMART_VIEWS: Array<{
  id: MailSmartView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'unified_inbox', label: 'Unified Inbox', icon: Inbox },
  { id: 'follow_ups', label: 'Follow-Ups', icon: BellRing },
  { id: 'pinned', label: 'Pinned', icon: Pin },
  { id: 'snoozed', label: 'Snoozed', icon: Clock },
  { id: 'scheduled', label: 'Scheduled & Queue', icon: SendHorizonal },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileEdit },
  { id: 'archive', label: 'Archive', icon: Archive },
  { id: 'trash', label: 'Trash', icon: Trash2 }
];

const LABEL_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ec4899', '#06b6d4', '#ef4444'];

export function Sidebar(): React.ReactElement {
  const smartView = useAppStore((s) => s.smartView);
  const selectedLabelId = useAppStore((s) => s.selectedLabelId);
  const setSmartView = useAppStore((s) => s.setSmartView);
  const accounts = useAppStore((s) => s.accounts);
  const folders = useAppStore((s) => s.folders);
  const labels = useAppStore((s) => s.labels);
  const followUps = useAppStore((s) => s.followUps);
  const scheduledSends = useAppStore((s) => s.scheduledSends);
  const outboxMutations = useAppStore((s) => s.outboxMutations);
  const saveLabel = useAppStore((s) => s.saveLabel);
  const deleteLabel = useAppStore((s) => s.deleteLabel);
  const selectedAccountIds = useAppStore((s) => s.selectedAccountIds);
  const toggleAccountFilter = useAppStore((s) => s.toggleAccountFilter);
  const clearAccountFilter = useAppStore((s) => s.clearAccountFilter);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const [addingLabel, setAddingLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState(LABEL_COLORS[0]);

  const mailAccounts = accounts.filter((a) => a.capabilities.mail);
  const totalUnread = folders
    .filter((f) => f.role === 'inbox')
    .reduce((sum, f) => sum + f.unreadCount, 0);
  const activeFollowUpCount = followUps.filter((f) => f.status === 'due' || f.status === 'pending').length;
  const dueFollowUpCount = followUps.filter((f) => f.status === 'due').length;
  const queueCount = scheduledSends.length + outboxMutations.length;

  const handleCreateLabel = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    await saveLabel({ name: newLabelName.trim(), color: newLabelColor });
    setNewLabelName('');
    setAddingLabel(false);
  };

  return (
    <aside
      className="flex h-full w-60 shrink-0 flex-col border-r p-3"
      style={{ backgroundColor: 'var(--bg-sidebar)' }}
    >
      <div className="space-y-0.5">
        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Smart Views
        </p>
        {SMART_VIEWS.map((item) => {
          const Icon = item.icon;
          const active = smartView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => void setSmartView(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition ${
                active
                  ? 'bg-indigo-600/15 font-medium text-indigo-400'
                  : 'text-slate-400 hover:bg-slate-500/10 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              {item.id === 'unified_inbox' && totalUnread > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {totalUnread}
                </span>
              )}
              {item.id === 'follow_ups' && activeFollowUpCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    dueFollowUpCount > 0
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-500/25 text-slate-300'
                  }`}
                >
                  {activeFollowUpCount}
                </span>
              )}
              {item.id === 'scheduled' && queueCount > 0 && (
                <span className="rounded-full bg-slate-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                  {queueCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Custom Labels */}
      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between px-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Labels
          </p>
          <button
            type="button"
            aria-label="New label"
            title="New label"
            onClick={() => setAddingLabel((v) => !v)}
            className="text-slate-400 hover:text-indigo-400"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {addingLabel && (
          <form onSubmit={(e) => void handleCreateLabel(e)} className="mb-2 space-y-1.5 rounded-lg border p-2 text-xs">
            <input
              type="text"
              value={newLabelName}
              onChange={(e) => setNewLabelName(e.target.value)}
              placeholder="Label name..."
              autoFocus
              className="h-7 w-full rounded border px-2 text-xs outline-none focus:border-indigo-500"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                {LABEL_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Color ${color}`}
                    onClick={() => setNewLabelColor(color)}
                    className={`h-4 w-4 rounded-full ${
                      newLabelColor === color ? 'ring-2 ring-white ring-offset-1 ring-offset-slate-900' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <button
                type="submit"
                aria-label="Create label"
                className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="space-y-0.5">
          {labels.map((lbl) => {
            const active = smartView === 'label' && selectedLabelId === lbl.id;
            return (
              <div
                key={lbl.id}
                className={`group flex items-center justify-between rounded-lg px-2 py-1 text-xs transition ${
                  active
                    ? 'bg-indigo-600/15 font-medium text-indigo-400'
                    : 'text-slate-400 hover:bg-slate-500/10 hover:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void setSmartView('label', null, lbl.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Tag className="h-3.5 w-3.5 shrink-0" style={{ color: lbl.color }} />
                  <span className="truncate">{lbl.name}</span>
                </button>
                <div className="flex items-center gap-1">
                  {Boolean(lbl.threadCount) && (
                    <span className="text-[10px] text-slate-500">{lbl.threadCount}</span>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete label ${lbl.name}`}
                    onClick={() => void deleteLabel(lbl.id)}
                    className="hidden rounded p-0.5 text-slate-500 hover:text-rose-400 group-hover:block"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Accounts */}
      <div className="mt-4 flex-1 overflow-y-auto">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Accounts
          </p>
          {selectedAccountIds.length > 0 ? (
            <button
              type="button"
              onClick={() => void clearAccountFilter()}
              className="text-[11px] text-indigo-400 hover:underline"
            >
              Show all
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveView('accounts')}
              title="Add account"
              className="text-slate-400 hover:text-indigo-400"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="space-y-1">
          {mailAccounts.map((acc) => {
            const active = selectedAccountIds.includes(acc.id);
            const inboxUnread = folders
              .filter((f) => f.accountId === acc.id && f.role === 'inbox')
              .reduce((sum, f) => sum + f.unreadCount, 0);

            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => void toggleAccountFilter(acc.id)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition ${
                  active ? 'ring-1 ring-indigo-500/60' : 'hover:bg-slate-500/10'
                }`}
                style={active ? { backgroundColor: 'var(--bg-selected)' } : undefined}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: acc.color }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{acc.name}</div>
                    <div className="truncate text-[11px] text-slate-500">{acc.email}</div>
                  </div>
                </div>
                {inboxUnread > 0 && (
                  <span className="ml-2 rounded-full bg-slate-500/20 px-1.5 py-0.5 text-[10px] font-medium">
                    {inboxUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

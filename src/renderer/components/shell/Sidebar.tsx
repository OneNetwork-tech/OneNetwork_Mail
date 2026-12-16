import React from 'react';
import {
  Archive,
  Clock,
  FileEdit,
  Inbox,
  Pin,
  Plus,
  Send,
  Trash2
} from 'lucide-react';
import type { MailSmartView } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

const SMART_VIEWS: Array<{
  id: MailSmartView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'unified_inbox', label: 'Unified Inbox', icon: Inbox },
  { id: 'pinned', label: 'Pinned', icon: Pin },
  { id: 'snoozed', label: 'Snoozed', icon: Clock },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileEdit },
  { id: 'archive', label: 'Archive', icon: Archive },
  { id: 'trash', label: 'Trash', icon: Trash2 }
];

export function Sidebar(): React.ReactElement {
  const smartView = useAppStore((s) => s.smartView);
  const setSmartView = useAppStore((s) => s.setSmartView);
  const accounts = useAppStore((s) => s.accounts);
  const folders = useAppStore((s) => s.folders);
  const selectedAccountIds = useAppStore((s) => s.selectedAccountIds);
  const toggleAccountFilter = useAppStore((s) => s.toggleAccountFilter);
  const clearAccountFilter = useAppStore((s) => s.clearAccountFilter);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const mailAccounts = accounts.filter((a) => a.capabilities.mail);
  const totalUnread = folders
    .filter((f) => f.role === 'inbox')
    .reduce((sum, f) => sum + f.unreadCount, 0);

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
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition ${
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
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex-1 overflow-y-auto">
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
                  active
                    ? 'ring-1 ring-indigo-500/60'
                    : 'hover:bg-slate-500/10'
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

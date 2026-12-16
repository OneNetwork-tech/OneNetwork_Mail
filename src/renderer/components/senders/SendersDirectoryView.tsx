import React, { useEffect, useState } from 'react';
import { CalendarPlus, Mail, Search, ShieldCheck, ShieldOff } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

export function SendersDirectoryView(): React.ReactElement {
  const senders = useAppStore((s) => s.senders);
  const refreshSenders = useAppStore((s) => s.refreshSenders);
  const trustSender = useAppStore((s) => s.trustSender);
  const openComposer = useAppStore((s) => s.openComposer);
  const openEventEditor = useAppStore((s) => s.openEventEditor);

  const [query, setQuery] = useState('');

  useEffect(() => {
    void refreshSenders(query);
  }, [query, refreshSenders]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden p-6" style={{ backgroundColor: 'var(--bg-app)' }}>
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 pb-4">
          <div>
            <h1 className="text-lg font-semibold">Senders Directory</h1>
            <p className="text-xs text-slate-400">
              Automatically derived from your synced emails — manage remote-image trust or jump straight to email/scheduling.
            </p>
          </div>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter senders..."
              className="h-9 w-full rounded-lg border pl-8 pr-3 text-xs outline-none focus:border-indigo-500"
              style={{ backgroundColor: 'var(--bg-panel)' }}
            />
          </div>
        </div>

        <div
          className="flex-1 overflow-y-auto rounded-2xl border divide-y"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          {senders.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No senders found.</p>
          ) : (
            senders.map((sender) => (
              <div
                key={sender.email}
                className="flex items-center justify-between gap-4 px-4 py-3 text-xs"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600/20 font-semibold text-indigo-400">
                    {(sender.name || sender.email).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{sender.name}</div>
                    <div className="truncate text-slate-400">
                      {sender.email} · {sender.messageCount} message{sender.messageCount > 1 ? 's' : ''}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void trustSender(sender.email, !sender.isTrusted)}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                      sender.isTrusted
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                        : 'text-slate-400 hover:border-indigo-500/40'
                    }`}
                  >
                    {sender.isTrusted ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Images Trusted
                      </>
                    ) : (
                      <>
                        <ShieldOff className="h-3.5 w-3.5" />
                        Images Blocked
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openComposer({ to: sender.email })}
                    className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium hover:border-indigo-500/50"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openEventEditor({
                        title: `Meeting with ${sender.name}`,
                        attendees: [{ name: sender.name, email: sender.email, status: 'needs_action' }]
                      })
                    }
                    className="flex items-center gap-1 rounded-lg bg-indigo-600/15 px-2.5 py-1.5 font-medium text-indigo-400 hover:bg-indigo-600 hover:text-white"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Schedule
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Edit3,
  RefreshCw,
  Send,
  Trash2,
  XCircle
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function QueueView(): React.ReactElement {
  const scheduledSends = useAppStore((s) => s.scheduledSends);
  const outboxMutations = useAppStore((s) => s.outboxMutations);
  const accounts = useAppStore((s) => s.accounts);
  const sendScheduledNow = useAppStore((s) => s.sendScheduledNow);
  const rescheduleScheduled = useAppStore((s) => s.rescheduleScheduled);
  const cancelScheduledItem = useAppStore((s) => s.cancelScheduledItem);
  const editScheduledInComposer = useAppStore((s) => s.editScheduledInComposer);
  const retryOutboxItem = useAppStore((s) => s.retryOutboxItem);
  const discardOutboxItem = useAppStore((s) => s.discardOutboxItem);

  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');

  const accountName = (accountId: string): string =>
    accounts.find((a) => a.id === accountId)?.email ?? accountId;

  return (
    <div
      className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div>
          <h1 className="text-lg font-semibold">Scheduled Sends &amp; Sync Outbox</h1>
          <p className="text-xs text-slate-400">
            Manage emails waiting in your Send Later queue and retry or clear pending remote sync mutations.
          </p>
        </div>

        {/* Scheduled & Pending Sends */}
        <section
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Scheduled Sends ({scheduledSends.length})
            </h2>
          </div>

          {scheduledSends.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No scheduled or pending sends in queue.
            </p>
          ) : (
            <div className="divide-y">
              {scheduledSends.map((item) => (
                <div key={item.id} className="space-y-2 py-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{item.payload.subject || '(No Subject)'}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            item.status === 'failed'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-indigo-500/20 text-indigo-300'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <div className="mt-0.5 text-slate-400">
                        To: {item.payload.to.map((r) => r.email).join(', ')} · From:{' '}
                        {accountName(item.accountId)}
                      </div>
                      <div className="mt-0.5 text-slate-400">
                        Scheduled for: {new Date(item.sendAt).toLocaleString()}
                      </div>
                      {item.lastError && (
                        <div className="mt-1 flex items-center gap-1 text-rose-400">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.lastError}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void sendScheduledNow(item.id)}
                        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 font-medium text-white hover:bg-indigo-500"
                      >
                        <Send className="h-3 w-3" />
                        Send Now
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleId(rescheduleId === item.id ? null : item.id);
                          setRescheduleValue(toLocalDateTimeInput(item.sendAt));
                        }}
                        className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium hover:border-indigo-500/50"
                      >
                        <CalendarClock className="h-3 w-3" />
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => void editScheduledInComposer(item)}
                        className="flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium hover:border-indigo-500/50"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit in Composer
                      </button>
                      <button
                        type="button"
                        onClick={() => void cancelScheduledItem(item.id)}
                        className="flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 font-medium text-rose-400 hover:bg-rose-500/15"
                      >
                        <XCircle className="h-3 w-3" />
                        Cancel
                      </button>
                    </div>
                  </div>

                  {rescheduleId === item.id && (
                    <div className="flex items-center gap-2 rounded-lg border bg-indigo-500/10 p-2">
                      <input
                        type="datetime-local"
                        aria-label="New scheduled send time"
                        value={rescheduleValue}
                        onChange={(e) => setRescheduleValue(e.target.value)}
                        className="rounded border px-2 py-1 text-xs"
                        style={{ backgroundColor: 'var(--bg-app)' }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!rescheduleValue) return;
                          void rescheduleScheduled(item.id, new Date(rescheduleValue).toISOString());
                          setRescheduleId(null);
                        }}
                        className="rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-500"
                      >
                        Save Time
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Sync Outbox Mutations */}
        <section
          className="rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Sync Outbox ({outboxMutations.length})
            </h2>
          </div>

          {outboxMutations.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              All remote changes are synced cleanly.
            </p>
          ) : (
            <div className="divide-y">
              {outboxMutations.map((mut) => (
                <div
                  key={mut.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {mut.entityType.toUpperCase()} · {mut.action}
                    </div>
                    <div className="mt-0.5 text-slate-400">
                      {accountName(mut.accountId)} · Attempts: {mut.attempts} · Next retry:{' '}
                      {new Date(mut.nextRetryAt).toLocaleTimeString()}
                    </div>
                    {mut.lastError && (
                      <div className="mt-1 flex items-center gap-1 text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{mut.lastError}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void retryOutboxItem(mut.id)}
                      className="flex items-center gap-1 rounded-lg bg-indigo-600/20 px-2.5 py-1.5 font-medium text-indigo-300 hover:bg-indigo-600 hover:text-white"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void discardOutboxItem(mut.id)}
                      className="flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 font-medium text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3 w-3" />
                      Discard
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

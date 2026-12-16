import React from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Upload } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function CalendarSidebar(): React.ReactElement {
  const accounts = useAppStore((s) => s.accounts);
  const calendars = useAppStore((s) => s.calendars);
  const calendarAnchorDate = useAppStore((s) => s.calendarAnchorDate);
  const setCalendarAnchorDate = useAppStore((s) => s.setCalendarAnchorDate);
  const toggleCalendarVisibility = useAppStore((s) => s.toggleCalendarVisibility);
  const openEventEditor = useAppStore((s) => s.openEventEditor);
  const refreshEvents = useAppStore((s) => s.refreshEvents);
  const refreshTodayEvents = useAppStore((s) => s.refreshTodayEvents);
  const pushToast = useAppStore((s) => s.pushToast);

  const [y, m, d] = calendarAnchorDate.split('-').map(Number);
  const anchor = new Date(y, (m || 1) - 1, d || 1);
  const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const startDay = (monthStart.getDay() + 6) % 7; // Monday start
  const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const todayKey = toDateKey(new Date());

  const miniDays: Array<Date | null> = [];
  for (let i = 0; i < startDay; i += 1) miniDays.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    miniDays.push(new Date(anchor.getFullYear(), anchor.getMonth(), day));
  }

  const shiftMonth = (delta: number): void => {
    const next = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
    void setCalendarAnchorDate(toDateKey(next));
  };

  const handleImportIcs = async (): Promise<void> => {
    const primary = calendars.find((c) => !c.readOnly && c.isPrimary) ?? calendars.find((c) => !c.readOnly);
    if (!primary) return;
    const res = await window.meridian.importIcs(primary.accountId, primary.id);
    if (res.imported > 0) {
      await Promise.all([refreshEvents(), refreshTodayEvents()]);
      pushToast({ tone: 'success', title: `Imported ${res.imported} event(s) from .ics` });
    }
  };

  const handleExportIcs = async (): Promise<void> => {
    const res = await window.meridian.exportIcs();
    if (res.savedPath) {
      pushToast({ tone: 'success', title: 'Exported calendar to .ics', detail: res.savedPath });
    }
  };

  const accountsWithCalendars = accounts.filter((acc) =>
    calendars.some((cal) => cal.accountId === acc.id)
  );

  return (
    <aside
      aria-label="Calendar Sidebar"
      className="flex h-full w-64 shrink-0 flex-col border-r p-3"
      style={{ backgroundColor: 'var(--bg-sidebar)' }}
    >
      <button
        type="button"
        onClick={() => openEventEditor()}
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
      >
        <Plus className="h-4 w-4" />
        New Event
      </button>

      {/* Mini Month Navigator */}
      <div className="rounded-xl border p-2.5" style={{ backgroundColor: 'var(--bg-panel)' }}>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold">
            {anchor.toLocaleDateString([], { month: 'long', year: 'numeric' })}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="rounded p-1 text-slate-400 hover:bg-slate-500/10"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="rounded p-1 text-slate-400 hover:bg-slate-500/10"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-slate-500">
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((lbl) => (
            <div key={lbl} className="py-0.5">
              {lbl}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-0.5 text-center text-[11px]">
          {miniDays.map((day, idx) => {
            if (!day) return <div key={`empty-${idx}`} />;
            const key = toDateKey(day);
            const isSelected = key === calendarAnchorDate;
            const isToday = key === todayKey;
            return (
              <button
                key={key}
                type="button"
                onClick={() => void setCalendarAnchorDate(key)}
                className={`rounded-md py-1 transition ${
                  isSelected
                    ? 'bg-indigo-600 font-semibold text-white'
                    : isToday
                      ? 'bg-indigo-500/20 font-semibold text-indigo-400'
                      : 'text-slate-300 hover:bg-slate-500/15'
                }`}
              >
                {day.getDate()}
              </button>
            );
          })}
        </div>
      </div>

      {/* Multi-Account Calendars Checklist */}
      <div className="mt-4 flex-1 overflow-y-auto">
        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Calendars
        </p>
        <div className="space-y-3">
          {accountsWithCalendars.map((acc) => {
            const accCals = calendars.filter((c) => c.accountId === acc.id);
            return (
              <div key={acc.id}>
                <div className="px-1 text-[11px] font-medium text-slate-400">{acc.name}</div>
                <div className="mt-1 space-y-1">
                  {accCals.map((cal) => (
                    <label
                      key={cal.id}
                      className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-slate-500/10"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={cal.isVisible}
                          onChange={(e) =>
                            void toggleCalendarVisibility(cal.id, e.target.checked)
                          }
                          aria-label={cal.name}
                          className="h-3.5 w-3.5 rounded accent-indigo-600"
                        />
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cal.color }}
                        />
                        <span className="truncate">{cal.name}</span>
                      </span>
                      {cal.readOnly && (
                        <span className="rounded bg-slate-500/15 px-1 text-[9px] text-slate-400">
                          RO
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ICS Import / Export */}
      <div className="mt-3 flex gap-1.5 border-t pt-3">
        <button
          type="button"
          onClick={() => void handleImportIcs()}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-medium hover:border-indigo-500/50"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <Upload className="h-3 w-3" />
          Import .ics
        </button>
        <button
          type="button"
          onClick={() => void handleExportIcs()}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-medium hover:border-indigo-500/50"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <Download className="h-3 w-3" />
          Export .ics
        </button>
      </div>
    </aside>
  );
}

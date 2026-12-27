import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Globe,
  Shield,
  Sparkles
} from 'lucide-react';
import { useAppStore, type CalendarViewMode } from '../../store/appStore';
import { CalendarSidebar } from './CalendarSidebar';
import { PrivacyFocusModal } from './PrivacyFocusModal';
import { TasksPanel } from './TasksPanel';
import { TimeGrid } from './TimeGrid';

const SECONDARY_TIMEZONES = [
  { label: '2nd TZ: Off', value: '' },
  { label: 'UTC', value: 'UTC' },
  { label: 'New York (ET)', value: 'America/New_York' },
  { label: 'Los Angeles (PT)', value: 'America/Los_Angeles' },
  { label: 'London (UK)', value: 'Europe/London' },
  { label: 'Berlin (CET)', value: 'Europe/Berlin' },
  { label: 'Dubai (GST)', value: 'Asia/Dubai' },
  { label: 'Tokyo (JST)', value: 'Asia/Tokyo' },
  { label: 'Sydney (AET)', value: 'Australia/Sydney' }
];

const VIEW_MODES: Array<{ id: CalendarViewMode; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'work_week', label: 'Work Week' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'agenda', label: 'Agenda' }
];

function todayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function CalendarView(): React.ReactElement {
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const calendarMode = useAppStore((s) => s.calendarMode);
  const setCalendarMode = useAppStore((s) => s.setCalendarMode);
  const calendarAnchorDate = useAppStore((s) => s.calendarAnchorDate);
  const setCalendarAnchorDate = useAppStore((s) => s.setCalendarAnchorDate);
  const shiftCalendarDate = useAppStore((s) => s.shiftCalendarDate);
  const shiftCalendarMonth = useAppStore((s) => s.shiftCalendarMonth);
  const events = useAppStore((s) => s.events);
  const calendars = useAppStore((s) => s.calendars);
  const tasks = useAppStore((s) => s.tasks);
  const tasksPanelOpen = useAppStore((s) => s.tasksPanelOpen);
  const toggleTasksPanel = useAppStore((s) => s.toggleTasksPanel);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openEventEditor = useAppStore((s) => s.openEventEditor);
  const rescheduleEvent = useAppStore((s) => s.rescheduleEvent);
  const scheduleTaskOnSlot = useAppStore((s) => s.scheduleTaskOnSlot);
  const scheduleFocusTime = useAppStore((s) => s.scheduleFocusTime);
  const pushToast = useAppStore((s) => s.pushToast);

  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [selectedTaskCalId, setSelectedTaskCalId] = useState('');

  const writableCalendars = useMemo(() => calendars.filter((c) => !c.readOnly), [calendars]);
  const readOnlyCalendarIds = useMemo(
    () => new Set(calendars.filter((c) => c.readOnly).map((c) => c.id)),
    [calendars]
  );
  const effectiveTaskCalId = useMemo(() => {
    if (selectedTaskCalId && writableCalendars.some((c) => c.id === selectedTaskCalId)) {
      return selectedTaskCalId;
    }
    return writableCalendars.find((c) => c.isPrimary)?.id ?? writableCalendars[0]?.id ?? '';
  }, [selectedTaskCalId, writableCalendars]);

  const activeTasksCount = useMemo(
    () => tasks.filter((t) => t.status === 'todo').length,
    [tasks]
  );

  const [y, m, d] = calendarAnchorDate.split('-').map(Number);
  const anchor = new Date(y, (m || 1) - 1, d || 1);

  const handleStep = (dir: -1 | 1): void => {
    if (calendarMode === 'month') {
      void shiftCalendarMonth(dir);
    } else {
      void shiftCalendarDate(dir * (calendarMode === 'day' ? 1 : 7));
    }
  };

  const handleCopyFreeSlots = async (): Promise<void> => {
    const res = await window.meridian?.findFreeSlots?.({ days: 5, minDurationMinutes: 30 });
    if (!res) return;
    try {
      await navigator.clipboard?.writeText(res.formattedText);
    } catch {
      // Clipboard may be unavailable in headless tests
    }
    pushToast({
      tone: 'success',
      title: `Copied ${res.slots.length} open slot(s) across all calendars`,
      detail: res.formattedText.split('\n')[1] ?? undefined
    });
  };

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {!sidebarCollapsed && <CalendarSidebar />}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
        <div
          data-testid="calendar-toolbar"
          className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-1.5"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void setCalendarAnchorDate(todayDateKey())}
              className="rounded-lg border px-2.5 py-1 text-xs font-medium hover:border-indigo-500/50"
            >
              Today
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Previous period"
                onClick={() => handleStep(-1)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-500/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next period"
                onClick={() => handleStep(1)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-500/10"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h1 className="ml-1 text-sm font-semibold">
              {anchor.toLocaleDateString([], { month: 'long', year: 'numeric' })}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-lg border px-2 py-1 text-xs text-slate-300">
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
              <select
                aria-label="Secondary timezone"
                value={settings.secondaryTimezone ?? ''}
                onChange={(e) => void updateSettings({ secondaryTimezone: e.target.value })}
                className="bg-transparent text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-panel)' }}
              >
                {SECONDARY_TIMEZONES.map((tz) => (
                  <option key={tz.label} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void scheduleFocusTime(7)}
              className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium text-indigo-300 hover:border-indigo-500/50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Protect Focus Time
            </button>

            <button
              type="button"
              onClick={() => setPrivacyModalOpen(true)}
              className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-indigo-500/50"
            >
              <Shield className="h-3.5 w-3.5 text-indigo-400" />
              Busy Mirroring
            </button>

            <button
              type="button"
              onClick={() => void handleCopyFreeSlots()}
              className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium text-emerald-400 hover:border-emerald-500/50"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Copy Free Slots
            </button>

            <button
              type="button"
              onClick={toggleTasksPanel}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                tasksPanelOpen
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-300 hover:border-indigo-500/50'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Tasks ({activeTasksCount})
            </button>

            <div className="flex items-center gap-1 rounded-lg border p-0.5">
              {VIEW_MODES.map((mItem) => (
                <button
                  key={mItem.id}
                  type="button"
                  onClick={() => void setCalendarMode(mItem.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    calendarMode === mItem.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {mItem.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <TimeGrid
          mode={calendarMode}
          anchorDate={calendarAnchorDate}
          events={events}
          secondaryTimezone={settings.secondaryTimezone}
          readOnlyCalendarIds={readOnlyCalendarIds}
          onSlotClick={(startAt, endAt) => openEventEditor({ startAt, endAt })}
          onEventReschedule={(ev, newStart, newEnd) => void rescheduleEvent(ev, newStart, newEnd)}
          onTaskDropOnSlot={(taskPayload, startIso) => {
            if (!effectiveTaskCalId) return;
            void scheduleTaskOnSlot(taskPayload.taskId, effectiveTaskCalId, startIso);
          }}
          onEventClick={(ev) =>
            openEventEditor({
              id: ev.eventId,
              accountId: ev.accountId,
              calendarId: ev.calendarId,
              title: ev.title,
              description: ev.description,
              location: ev.location,
              meetingUrl: ev.meetingUrl,
              startAt: ev.baseStartAt ?? ev.startAt,
              endAt: ev.baseEndAt ?? ev.endAt,
              isAllDay: ev.isAllDay,
              rrule: ev.rrule,
              attendees: ev.attendees,
              reminderMinutes: ev.reminderMinutes,
              sourceMessageId: ev.sourceMessageId,
              mirrorRuleId: ev.mirrorRuleId ?? null,
              occurrenceOriginalStartAt: ev.isRecurring ? ev.startAt : undefined,
              occurrenceOriginalEndAt: ev.isRecurring ? ev.endAt : undefined
            })
          }
        />
      </div>
      {tasksPanelOpen && (
        <TasksPanel
          targetCalendarId={effectiveTaskCalId}
          onTargetCalendarChange={setSelectedTaskCalId}
        />
      )}
      <PrivacyFocusModal open={privacyModalOpen} onClose={() => setPrivacyModalOpen(false)} />
    </div>
  );
}

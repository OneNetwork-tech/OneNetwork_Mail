import React, { useEffect, useState } from 'react';
import { ExternalLink, Mail, Trash2, X } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

const RRULE_OPTIONS = [
  { label: 'Does not repeat', value: '' },
  { label: 'Daily', value: 'FREQ=DAILY' },
  { label: 'Weekdays (Mon–Fri)', value: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { label: 'Weekly', value: 'FREQ=WEEKLY' },
  { label: 'Monthly', value: 'FREQ=MONTHLY' },
  { label: 'Yearly', value: 'FREQ=YEARLY' }
];

export function EventEditorModal(): React.ReactElement | null {
  const draft = useAppStore((s) => s.eventEditorDraft);
  const closeEventEditor = useAppStore((s) => s.closeEventEditor);
  const calendars = useAppStore((s) => s.calendars);
  const accounts = useAppStore((s) => s.accounts);
  const saveEvent = useAppStore((s) => s.saveEvent);
  const deleteEvent = useAppStore((s) => s.deleteEvent);

  const [title, setTitle] = useState('');
  const [calendarId, setCalendarId] = useState('');
  const [startStr, setStartStr] = useState('');
  const [endStr, setEndStr] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [location, setLocation] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [description, setDescription] = useState('');
  const [rrule, setRrule] = useState('');
  const [attendeesStr, setAttendeesStr] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<number>(15);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setValidationError(null);
    setTitle(draft.title ?? '');
    const allCals = useAppStore.getState().calendars;
    const defaultCal =
      draft.calendarId ||
      allCals.find((c) => !c.readOnly && c.isPrimary)?.id ||
      allCals[0]?.id ||
      '';
    setCalendarId(defaultCal);
    setStartStr(toLocalDateTimeInput(draft.startAt));
    setEndStr(toLocalDateTimeInput(draft.endAt));
    setIsAllDay(Boolean(draft.isAllDay));
    setLocation(draft.location ?? '');
    setMeetingUrl(draft.meetingUrl ?? '');
    setDescription(draft.description ?? '');
    setRrule(draft.rrule ?? '');
    setAttendeesStr((draft.attendees ?? []).map((a) => a.email).join(', '));
    setReminderMinutes(draft.reminderMinutes ?? 15);
  }, [draft]);

  if (!draft) return null;

  const writableCalendars = calendars.filter((c) => !c.readOnly);
  const selectedCal = calendars.find((c) => c.id === calendarId);
  const isReadOnly = Boolean(selectedCal?.readOnly);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (isReadOnly || !title.trim() || !selectedCal) return;

    const startDate = new Date(startStr);
    const endDate = new Date(endStr);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setValidationError('Please enter valid start and end dates.');
      return;
    }
    if (endDate.getTime() < startDate.getTime()) {
      setValidationError('End time must be after start time.');
      return;
    }
    setValidationError(null);

    const attendees = attendeesStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((email) => ({ email, status: 'needs_action' as const }));

    await saveEvent({
      id: draft.id,
      accountId: selectedCal.accountId,
      calendarId: selectedCal.id,
      title: title.trim(),
      description,
      location,
      meetingUrl: meetingUrl.trim() || null,
      startAt: startDate.toISOString(),
      endAt: endDate.toISOString(),
      isAllDay,
      rrule: rrule || null,
      attendees,
      reminderMinutes,
      sourceMessageId: draft.sourceMessageId ?? null
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={closeEventEditor}
    >
      <div
        role="dialog"
        aria-label={draft.id ? 'Edit Event' : 'New Event'}
        className="w-full max-w-lg rounded-2xl border shadow-2xl"
        style={{ backgroundColor: 'var(--bg-panel)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <h2 className="text-sm font-semibold">{draft.id ? 'Edit Event' : 'Create Event'}</h2>
          <button
            type="button"
            onClick={closeEventEditor}
            aria-label="Close"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-500/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5 text-xs">
          <div>
            <label htmlFor="event-title" className="mb-1 block font-medium text-slate-400">
              Event Title
            </label>
            <input
              id="event-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Q1 Roadmap Review"
              className="h-9 w-full rounded-lg border px-3 text-sm outline-none focus:border-indigo-500"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="event-calendar" className="mb-1 block font-medium text-slate-400">
                Calendar &amp; Account
              </label>
              <select
                id="event-calendar"
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                {writableCalendars.map((c) => {
                  const acc = accounts.find((a) => a.id === c.accountId);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} ({acc?.email ?? 'Account'})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="event-rrule" className="mb-1 block font-medium text-slate-400">
                Repeat
              </label>
              <select
                id="event-rrule"
                value={rrule}
                onChange={(e) => setRrule(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                {RRULE_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="event-start" className="mb-1 block font-medium text-slate-400">
                Starts
              </label>
              <input
                id="event-start"
                type="datetime-local"
                value={startStr}
                onChange={(e) => setStartStr(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="event-end" className="mb-1 block font-medium text-slate-400">
                Ends
              </label>
              <input
                id="event-end"
                type="datetime-local"
                value={endStr}
                onChange={(e) => setEndStr(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={isAllDay}
                onChange={(e) => setIsAllDay(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>All-day event</span>
            </label>
            <label className="flex items-center gap-2 text-slate-400">
              <span>Reminder</span>
              <select
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className="rounded-md border px-2 py-1"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value={5}>5 min before</option>
                <option value={10}>10 min before</option>
                <option value={15}>15 min before</option>
                <option value={30}>30 min before</option>
                <option value={60}>1 hour before</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="event-location" className="mb-1 block font-medium text-slate-400">
                Location
              </label>
              <input
                id="event-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Room or address"
                className="h-9 w-full rounded-lg border px-3 outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="event-meeting-url" className="mb-1 block font-medium text-slate-400">
                Meeting URL
              </label>
              <div className="flex gap-1">
                <input
                  id="event-meeting-url"
                  type="url"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="h-9 flex-1 rounded-lg border px-3 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
                {meetingUrl && (
                  <button
                    type="button"
                    title="Join meeting"
                    onClick={() => void window.meridian.openExternalUrl(meetingUrl)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600/15 text-indigo-400 hover:bg-indigo-600 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="event-attendees" className="mb-1 block font-medium text-slate-400">
              Attendees (comma-separated emails)
            </label>
            <input
              id="event-attendees"
              type="text"
              value={attendeesStr}
              onChange={(e) => setAttendeesStr(e.target.value)}
              placeholder="alice@acme.io, bob@acme.io"
              className="h-9 w-full rounded-lg border px-3 outline-none focus:border-indigo-500"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          <div>
            <label htmlFor="event-notes" className="mb-1 block font-medium text-slate-400">
              Notes
            </label>
            <textarea
              id="event-notes"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border p-2.5 outline-none focus:border-indigo-500"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          {draft.sourceMessageId && (
            <div className="flex items-center gap-2 rounded-lg bg-indigo-500/10 px-3 py-2 text-indigo-400">
              <Mail className="h-3.5 w-3.5" />
              <span>Linked to source email thread</span>
            </div>
          )}

          {isReadOnly && (
            <div className="rounded-lg bg-amber-500/15 px-3 py-2 text-amber-300">
              This event belongs to a read-only calendar and cannot be edited.
            </div>
          )}

          {validationError && (
            <div className="rounded-lg bg-rose-500/15 px-3 py-2 text-rose-400">
              {validationError}
            </div>
          )}

          <div className="flex items-center justify-between border-t pt-3">
            {draft.id && !isReadOnly ? (
              <button
                type="button"
                onClick={() => void deleteEvent(draft.id!)}
                className="flex items-center gap-1 rounded-lg px-3 py-1.5 font-medium text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeEventEditor}
                className="rounded-lg border px-3.5 py-1.5 font-medium hover:bg-slate-500/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isReadOnly}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save Event
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

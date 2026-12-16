import type { EventStatus, FreeSlot } from '../../shared/types';

export interface BusyEventLike {
  startAt: string;
  endAt: string;
  isAllDay: boolean;
  status: EventStatus;
}

export interface FreeSlotOptions {
  startDate?: Date;
  days?: number;
  workStartHour?: number;
  workEndHour?: number;
  minDurationMinutes?: number;
}

export function findFreeSlots(
  events: BusyEventLike[],
  options?: FreeSlotOptions
): FreeSlot[] {
  const startBase = options?.startDate ? new Date(options.startDate) : new Date();
  startBase.setHours(0, 0, 0, 0);
  const days = options?.days ?? 5;
  const workStartHour = options?.workStartHour ?? 9;
  const workEndHour = options?.workEndHour ?? 17;
  const minDurationMs = (options?.minDurationMinutes ?? 30) * 60_000;

  const busyIntervals = events
    .filter((e) => !e.isAllDay && e.status !== 'cancelled')
    .map((e) => ({
      startMs: new Date(e.startAt).getTime(),
      endMs: new Date(e.endAt).getTime()
    }))
    .filter((i) => !Number.isNaN(i.startMs) && !Number.isNaN(i.endMs) && i.endMs > i.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const slots: FreeSlot[] = [];

  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(startBase);
    day.setDate(startBase.getDate() + offset);
    // Skip Sat/Sun when multi-day default search spans >1 day
    if (days > 1 && (day.getDay() === 0 || day.getDay() === 6)) continue;

    const winStart = new Date(day);
    winStart.setHours(workStartHour, 0, 0, 0);
    const winEnd = new Date(day);
    winEnd.setHours(workEndHour, 0, 0, 0);

    const wStartMs = winStart.getTime();
    const wEndMs = winEnd.getTime();

    // Merge busy intervals overlapping [wStartMs, wEndMs]
    const dayBusy = busyIntervals
      .filter((b) => b.startMs < wEndMs && b.endMs > wStartMs)
      .map((b) => ({
        startMs: Math.max(wStartMs, b.startMs),
        endMs: Math.min(wEndMs, b.endMs)
      }));

    const merged: Array<{ startMs: number; endMs: number }> = [];
    for (const interval of dayBusy) {
      const prev = merged[merged.length - 1];
      if (prev && interval.startMs <= prev.endMs) {
        prev.endMs = Math.max(prev.endMs, interval.endMs);
      } else {
        merged.push({ ...interval });
      }
    }

    let cursor = wStartMs;
    for (const block of merged) {
      if (block.startMs - cursor >= minDurationMs) {
        slots.push({
          startAt: new Date(cursor).toISOString(),
          endAt: new Date(block.startMs).toISOString(),
          durationMinutes: Math.round((block.startMs - cursor) / 60_000)
        });
      }
      cursor = Math.max(cursor, block.endMs);
    }

    if (wEndMs - cursor >= minDurationMs) {
      slots.push({
        startAt: new Date(cursor).toISOString(),
        endAt: new Date(wEndMs).toISOString(),
        durationMinutes: Math.round((wEndMs - cursor) / 60_000)
      });
    }
  }

  return slots;
}

export function formatFreeSlotsText(slots: FreeSlot[]): string {
  if (slots.length === 0) {
    return 'No open availability found in this window.';
  }

  const byDay = new Map<string, string[]>();
  for (const slot of slots) {
    const start = new Date(slot.startAt);
    const end = new Date(slot.endAt);
    const dayLabel = start.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
    const timeRange = `${start.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit'
    })} – ${end.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit'
    })}`;
    const list = byDay.get(dayLabel) ?? [];
    list.push(timeRange);
    byDay.set(dayLabel, list);
  }

  const lines = ['Here is my availability across all calendars:'];
  for (const [dayLabel, ranges] of byDay.entries()) {
    lines.push(`• ${dayLabel}: ${ranges.join(', ')}`);
  }
  return lines.join('\n');
}

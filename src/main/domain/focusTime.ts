import type { EventStatus } from '../../shared/types';
import { findFreeSlots } from './freeSlots';

export interface FocusCandidateEvent {
  title: string;
  startAt: string;
  endAt: string;
  isAllDay: boolean;
  status: EventStatus;
}

export interface FocusTimePlanOptions {
  startDate?: Date;
  nowIso?: string;
  days?: number;
  dailyMinutes: number;
  workStartHour: number;
  workEndHour: number;
  existingFocusPrefix?: string;
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function ceilTo15Min(ms: number): number {
  const step = 15 * 60_000;
  return Math.ceil(ms / step) * step;
}

export function planFocusTimeBlocks(
  existingEvents: FocusCandidateEvent[],
  opts: FocusTimePlanOptions
): Array<{ startAt: string; endAt: string }> {
  const nowMs = opts.nowIso ? new Date(opts.nowIso).getTime() : Date.now();
  const minCutoffMs = ceilTo15Min(nowMs);
  const days = opts.days ?? 7;
  const dailyMinutes = Math.max(30, Math.min(480, opts.dailyMinutes));
  const minSlotMinutes = Math.min(30, dailyMinutes);
  const prefix = (opts.existingFocusPrefix ?? 'Focus Time').toLowerCase();

  // Identify local days that already contain a non-cancelled Focus Time block
  const daysWithFocus = new Set<string>();
  for (const ev of existingEvents) {
    if (ev.status === 'cancelled') continue;
    if (ev.title.trim().toLowerCase().startsWith(prefix)) {
      const start = new Date(ev.startAt);
      if (!Number.isNaN(start.getTime())) {
        daysWithFocus.add(localDayKey(start));
      }
    }
  }

  const rawSlots = findFreeSlots(existingEvents, {
    startDate: opts.startDate ?? new Date(nowMs),
    days,
    workStartHour: opts.workStartHour,
    workEndHour: opts.workEndHour,
    minDurationMinutes: minSlotMinutes
  });

  const scheduledDays = new Set<string>();
  const planned: Array<{ startAt: string; endAt: string }> = [];

  for (const slot of rawSlots) {
    const rawStartMs = new Date(slot.startAt).getTime();
    const rawEndMs = new Date(slot.endAt).getTime();
    const effectiveStartMs = Math.max(rawStartMs, minCutoffMs);
    const availableMinutes = Math.floor((rawEndMs - effectiveStartMs) / 60_000);
    if (availableMinutes < minSlotMinutes) continue;

    const dayKey = localDayKey(new Date(effectiveStartMs));
    if (daysWithFocus.has(dayKey) || scheduledDays.has(dayKey)) continue;

    const blockMinutes = Math.min(availableMinutes, dailyMinutes);
    planned.push({
      startAt: new Date(effectiveStartMs).toISOString(),
      endAt: new Date(effectiveStartMs + blockMinutes * 60_000).toISOString()
    });
    scheduledDays.add(dayKey);
  }

  return planned;
}

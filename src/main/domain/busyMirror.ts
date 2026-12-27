import { randomUUID } from 'crypto';
import type { CalendarEvent } from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { BusyMirrorRepo } from '../db/busyMirrorRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { OutboxRepo } from '../db/outboxRepo';
import { expandEventsInRange } from './recurrence';

export interface BusyMirrorDeps {
  calendarsRepo: CalendarsRepo;
  mirrorRepo: BusyMirrorRepo;
  accountsRepo: AccountsRepo;
  outboxRepo: OutboxRepo;
}

export interface MirrorReconcileResult {
  created: number;
  updated: number;
  deleted: number;
  hasRemoteMutations: boolean;
}

function enqueueDeleteMirrorIfRemote(
  deps: BusyMirrorDeps,
  mirror: CalendarEvent,
  targetCalRemoteId: string
): boolean {
  const acc = deps.accountsRepo.getAccount(mirror.accountId);
  if (
    acc &&
    acc.providerType !== 'demo' &&
    acc.providerType !== 'ics_feed' &&
    mirror.remoteUid &&
    !mirror.remoteUid.endsWith('@local')
  ) {
    deps.outboxRepo.enqueue({
      accountId: acc.id,
      entityType: 'event',
      action: 'delete_event',
      payload: {
        remoteUid: mirror.remoteUid,
        calendarRemoteId: targetCalRemoteId
      }
    });
    return true;
  }
  return false;
}

function enqueueUpsertMirrorIfRemote(deps: BusyMirrorDeps, mirror: CalendarEvent): boolean {
  const acc = deps.accountsRepo.getAccount(mirror.accountId);
  if (acc && acc.providerType !== 'demo' && acc.providerType !== 'ics_feed') {
    deps.outboxRepo.enqueue({
      accountId: acc.id,
      entityType: 'event',
      action: 'upsert_event',
      payload: {
        eventId: mirror.id,
        title: mirror.title,
        startAt: mirror.startAt,
        endAt: mirror.endAt
      }
    });
    return true;
  }
  return false;
}

export function deleteFutureMirrorsForRule(
  deps: BusyMirrorDeps,
  ruleId: string,
  nowIso = new Date().toISOString()
): { deleted: number; hasRemoteMutations: boolean } {
  const windowStartIso = new Date(new Date(nowIso).getTime() - 86_400_000).toISOString();
  const mirrors = deps.mirrorRepo.listMirrorEventsByRule(ruleId);
  let deleted = 0;
  let hasRemoteMutations = false;

  for (const m of mirrors) {
    if (m.startAt < windowStartIso) continue;
    const cal = deps.calendarsRepo.getCalendar(m.calendarId);
    deps.calendarsRepo.deleteEvent(m.id);
    deleted += 1;
    if (enqueueDeleteMirrorIfRemote(deps, m, cal?.remoteId ?? '')) {
      hasRemoteMutations = true;
    }
  }
  return { deleted, hasRemoteMutations };
}

export function reconcileBusyMirrors(
  deps: BusyMirrorDeps,
  opts?: { nowIso?: string; horizonDays?: number }
): MirrorReconcileResult {
  const nowIso = opts?.nowIso ?? new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();
  const horizonDays = opts?.horizonDays ?? 30;
  const windowStartIso = new Date(nowMs - 86_400_000).toISOString();
  const windowEndIso = new Date(nowMs + horizonDays * 86_400_000).toISOString();

  const rules = deps.mirrorRepo.listRules();
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let hasRemoteMutations = false;

  for (const rule of rules) {
    const sourceCal = deps.calendarsRepo.getCalendar(rule.sourceCalendarId);
    const targetCal = deps.calendarsRepo.getCalendar(rule.targetCalendarId);

    if (!rule.enabled) {
      const cleanup = deleteFutureMirrorsForRule(deps, rule.id, nowIso);
      deleted += cleanup.deleted;
      if (cleanup.hasRemoteMutations) hasRemoteMutations = true;
      continue;
    }

    if (!sourceCal || !targetCal || targetCal.readOnly || sourceCal.id === targetCal.id) {
      continue;
    }

    // Never mirror an event that is itself a mirror (loop immunity even on cyclic rules A<->B)
    const sourceEvents = deps.calendarsRepo
      .listAllEvents(sourceCal.id)
      .filter((e) => !e.mirrorRuleId && !e.isAllDay && e.status !== 'cancelled');

    const occurrences = expandEventsInRange(sourceEvents, windowStartIso, windowEndIso, {
      getCalendarMeta: () => ({
        calendarColor: sourceCal.color,
        calendarName: sourceCal.name,
        accountName: ''
      })
    });

    const desired = new Map<string, { startAt: string; endAt: string }>();
    for (const occ of occurrences) {
      if (occ.isAllDay || occ.status === 'cancelled') continue;
      const mirrorKey = occ.isRecurring ? `${occ.eventId}::${occ.startAt}` : occ.eventId;
      desired.set(mirrorKey, { startAt: occ.startAt, endAt: occ.endAt });
    }

    const existingMirrors = deps.mirrorRepo.listMirrorEventsByRule(rule.id);
    const existingByKey = new Map<string, CalendarEvent>();
    const remainingOnTarget: CalendarEvent[] = [];
    for (const em of existingMirrors) {
      if (em.calendarId !== targetCal.id) {
        // Rule targetCalendarId changed: prune future mirrors on the old target calendar
        if (em.startAt >= windowStartIso) {
          const oldCal = deps.calendarsRepo.getCalendar(em.calendarId);
          deps.calendarsRepo.deleteEvent(em.id);
          deleted += 1;
          if (enqueueDeleteMirrorIfRemote(deps, em, oldCal?.remoteId ?? '')) {
            hasRemoteMutations = true;
          }
        }
        continue;
      }
      remainingOnTarget.push(em);
      if (em.mirrorSourceEventId) {
        existingByKey.set(em.mirrorSourceEventId, em);
      }
    }

    const desiredLabel = rule.label.trim() || 'Busy';

    // Create or update desired mirrors
    for (const [mirrorKey, times] of desired.entries()) {
      const existing = existingByKey.get(mirrorKey);
      if (!existing) {
        const id = randomUUID();
        const saved = deps.calendarsRepo.upsertEvent({
          id,
          accountId: targetCal.accountId,
          calendarId: targetCal.id,
          remoteUid: `meridian-mirror-${id}@local`,
          etag: null,
          title: desiredLabel,
          description: '',
          location: '',
          meetingUrl: null,
          startAt: times.startAt,
          endAt: times.endAt,
          isAllDay: false,
          timezone: 'UTC',
          rrule: null,
          exdates: [],
          parentEventId: null,
          recurrenceId: null,
          mirrorRuleId: rule.id,
          mirrorSourceEventId: mirrorKey,
          status: 'confirmed',
          rsvpStatus: 'accepted',
          attendees: [],
          reminderMinutes: null,
          sourceMessageId: null,
          updatedAt: nowIso
        });
        created += 1;
        if (enqueueUpsertMirrorIfRemote(deps, saved)) hasRemoteMutations = true;
      } else if (
        existing.startAt !== times.startAt ||
        existing.endAt !== times.endAt ||
        existing.title !== desiredLabel
      ) {
        const saved = deps.calendarsRepo.upsertEvent({
          ...existing,
          title: desiredLabel,
          description: '',
          location: '',
          meetingUrl: null,
          attendees: [],
          reminderMinutes: null,
          startAt: times.startAt,
          endAt: times.endAt,
          updatedAt: nowIso
        });
        updated += 1;
        if (enqueueUpsertMirrorIfRemote(deps, saved)) hasRemoteMutations = true;
      }
    }

    // Prune orphaned future/current mirrors (preserve historical past mirrors before windowStartIso)
    for (const em of remainingOnTarget) {
      if (em.startAt < windowStartIso) continue;
      if (!em.mirrorSourceEventId || !desired.has(em.mirrorSourceEventId)) {
        deps.calendarsRepo.deleteEvent(em.id);
        deleted += 1;
        if (enqueueDeleteMirrorIfRemote(deps, em, targetCal.remoteId)) {
          hasRemoteMutations = true;
        }
      }
    }
  }

  return { created, updated, deleted, hasRemoteMutations };
}

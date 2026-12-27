import type { DailyBriefingData } from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { FollowUpsRepo } from '../db/followUpsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { TasksRepo } from '../db/tasksRepo';
import { generateDailyBriefingSummary, type AiRuntimeConfig } from './aiAssistant';
import { detectConflicts } from './conflictDetector';
import { expandEventsInRange } from './recurrence';

export interface DailyBriefingDeps {
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
  followUpsRepo: FollowUpsRepo;
  tasksRepo: TasksRepo;
}

function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export async function buildDailyBriefingData(
  deps: DailyBriefingDeps,
  opts?: { nowIso?: string; aiConfig?: AiRuntimeConfig; enhanceWithAi?: boolean; fetchImpl?: typeof fetch }
): Promise<DailyBriefingData> {
  const now = opts?.nowIso ? new Date(opts.nowIso) : new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  const accountsById = new Map(deps.accountsRepo.listAccounts().map((a) => [a.id, a]));
  const calendarsById = new Map(deps.calendarsRepo.listCalendars().map((c) => [c.id, c]));

  const candidates = deps.calendarsRepo.listCandidateEventsForWindow(
    dayStart.toISOString(),
    dayEnd.toISOString(),
    { visibleOnly: true }
  );
  const expanded = expandEventsInRange(candidates, dayStart.toISOString(), dayEnd.toISOString(), {
    getCalendarMeta: (calendarId) => {
      const cal = calendarsById.get(calendarId);
      const acc = cal ? accountsById.get(cal.accountId) : undefined;
      return {
        calendarColor: cal?.color ?? '#6366f1',
        calendarName: cal?.name ?? 'Calendar',
        accountName: acc?.name ?? 'Account'
      };
    }
  });
  const meetings = detectConflicts(expanded).filter((m) => m.status !== 'cancelled');
  const conflictCount = meetings.filter((m) => m.conflictCount > 0).length;

  const inboxThreads = deps.messagesRepo.listThreads({
    smartView: 'unified_inbox',
    filterMode: 'unread',
    limit: 100
  });
  const allVipUnread = inboxThreads.filter((t) => t.isVip);
  const vipUnreadThreads = allVipUnread.slice(0, 6);

  const dueFollowUps = deps.followUpsRepo.listFollowUps('due');
  const openTasks = deps.tasksRepo.listTasks({ status: 'todo' });
  const priorityTasks = openTasks.slice(0, 6);
  const highPriorityTasksCount = openTasks.filter((t) => t.priority === 'high').length;

  const nextUpcoming = meetings.find(
    (m) => !m.isAllDay && new Date(m.endAt).getTime() > now.getTime()
  );
  const nextMeetingTime = nextUpcoming
    ? new Date(nextUpcoming.startAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : undefined;

  const greeting = getGreeting(now);
  const aiRes = await generateDailyBriefingSummary(
    {
      greeting,
      meetingsCount: meetings.length,
      conflictCount,
      nextMeetingTitle: nextUpcoming?.title,
      nextMeetingTime,
      unreadVipCount: allVipUnread.length,
      dueFollowUpCount: dueFollowUps.length,
      openTasksCount: openTasks.length,
      highPriorityTasksCount,
      vipSubjects: vipUnreadThreads.map((t) => t.subject),
      taskTitles: priorityTasks.map((t) => t.title)
    },
    opts?.aiConfig ?? { provider: 'local' },
    Boolean(opts?.enhanceWithAi),
    opts?.fetchImpl
  );

  return {
    generatedAt: now.toISOString(),
    greeting,
    summary: aiRes.summary,
    usedLocalFallback: aiRes.usedLocalFallback,
    stats: {
      meetingsToday: meetings.length,
      conflictCount,
      unreadVipCount: allVipUnread.length,
      dueFollowUpCount: dueFollowUps.length,
      openTasksCount: openTasks.length,
      highPriorityTasksCount
    },
    meetings,
    vipUnreadThreads,
    dueFollowUps,
    priorityTasks
  };
}

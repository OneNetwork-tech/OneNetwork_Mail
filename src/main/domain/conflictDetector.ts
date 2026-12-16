import type { ExpandedEventOccurrence } from '../../shared/types';

export function detectConflicts(occurrences: ExpandedEventOccurrence[]): ExpandedEventOccurrence[] {
  const cloned = occurrences.map((o) => ({
    ...o,
    conflictCount: 0,
    conflictingEventIds: [] as string[]
  }));

  const timedIndices: Array<{ index: number; startMs: number; endMs: number }> = [];
  for (let i = 0; i < cloned.length; i += 1) {
    const occ = cloned[i];
    if (occ.isAllDay || occ.status === 'cancelled') continue;
    const startMs = new Date(occ.startAt).getTime();
    const endMs = new Date(occ.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue;
    timedIndices.push({ index: i, startMs, endMs });
  }

  timedIndices.sort((a, b) => a.startMs - b.startMs);

  for (let i = 0; i < timedIndices.length; i += 1) {
    const current = timedIndices[i];
    for (let j = i + 1; j < timedIndices.length; j += 1) {
      const candidate = timedIndices[j];
      if (candidate.startMs >= current.endMs) {
        break;
      }
      if (current.startMs < candidate.endMs && candidate.startMs < current.endMs) {
        const occA = cloned[current.index];
        const occB = cloned[candidate.index];
        if (!occA.conflictingEventIds.includes(occB.eventId)) {
          occA.conflictingEventIds.push(occB.eventId);
        }
        if (!occB.conflictingEventIds.includes(occA.eventId)) {
          occB.conflictingEventIds.push(occA.eventId);
        }
      }
    }
  }

  for (const occ of cloned) {
    occ.conflictCount = occ.conflictingEventIds.length;
  }

  return cloned;
}

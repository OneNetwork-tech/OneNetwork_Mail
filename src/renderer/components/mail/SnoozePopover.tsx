import React from 'react';
import { Clock } from 'lucide-react';

interface SnoozePopoverProps {
  onSelect: (untilIso: string) => void;
  onClose: () => void;
}

function buildPresetIso(kind: 'later_today' | 'tomorrow' | 'next_week'): string {
  const d = new Date();
  if (kind === 'later_today') {
    d.setHours(d.getHours() + 3, 0, 0, 0);
  } else if (kind === 'tomorrow') {
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
  } else {
    d.setDate(d.getDate() + 7);
    d.setHours(9, 0, 0, 0);
  }
  return d.toISOString();
}

export function SnoozePopover({ onSelect, onClose }: SnoozePopoverProps): React.ReactElement {
  return (
    <div
      className="absolute right-0 top-8 z-40 w-48 rounded-xl border p-1.5 shadow-xl"
      style={{ backgroundColor: 'var(--bg-panel)' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <Clock className="h-3 w-3" />
        Snooze Until
      </div>
      <button
        type="button"
        onClick={() => {
          onSelect(buildPresetIso('later_today'));
          onClose();
        }}
        className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-indigo-600/15 hover:text-indigo-400"
      >
        Later Today (+3h)
      </button>
      <button
        type="button"
        onClick={() => {
          onSelect(buildPresetIso('tomorrow'));
          onClose();
        }}
        className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-indigo-600/15 hover:text-indigo-400"
      >
        Tomorrow Morning (9 AM)
      </button>
      <button
        type="button"
        onClick={() => {
          onSelect(buildPresetIso('next_week'));
          onClose();
        }}
        className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-indigo-600/15 hover:text-indigo-400"
      >
        Next Week (9 AM)
      </button>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, Circle, GripVertical, Mail, Plus, Trash2 } from 'lucide-react';
import type { TaskPriority } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

interface TasksPanelProps {
  targetCalendarId: string;
  onTargetCalendarChange: (calendarId: string) => void;
}

const PRIORITY_COLORS: Record<TaskPriority, string> = {
  high: 'text-rose-400',
  medium: 'text-amber-400',
  low: 'text-slate-400'
};

export function TasksPanel({
  targetCalendarId,
  onTargetCalendarChange
}: TasksPanelProps): React.ReactElement {
  const tasks = useAppStore((s) => s.tasks);
  const calendars = useAppStore((s) => s.calendars);
  const accounts = useAppStore((s) => s.accounts);
  const saveTask = useAppStore((s) => s.saveTask);
  const toggleTask = useAppStore((s) => s.toggleTask);
  const deleteTask = useAppStore((s) => s.deleteTask);

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [filter, setFilter] = useState<'todo' | 'done'>('todo');

  const writableCalendars = useMemo(() => calendars.filter((c) => !c.readOnly), [calendars]);
  const filteredTasks = useMemo(
    () => tasks.filter((t) => t.status === filter),
    [tasks, filter]
  );
  const activeCount = useMemo(() => tasks.filter((t) => t.status === 'todo').length, [tasks]);
  const doneCount = useMemo(() => tasks.filter((t) => t.status === 'done').length, [tasks]);

  const handleAdd = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveTask({
      title: title.trim(),
      priority,
      durationMinutes
    });
    setTitle('');
  };

  return (
    <aside
      aria-label="Tasks Panel"
      className="flex h-full w-72 shrink-0 flex-col border-l"
      style={{ backgroundColor: 'var(--bg-sidebar)' }}
    >
      <div className="border-b px-3 py-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Tasks &amp; Time-Blocking
          </h2>
          <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
            {activeCount} open
          </span>
        </div>

        {/* Target Calendar Selector for Drag-to-Time-Block */}
        <div className="mt-2">
          <label
            htmlFor="tasks-target-calendar"
            className="mb-1 block text-[10px] font-medium text-slate-400"
          >
            Time-block on calendar
          </label>
          <select
            id="tasks-target-calendar"
            aria-label="Time-block calendar"
            value={targetCalendarId}
            onChange={(e) => onTargetCalendarChange(e.target.value)}
            className="h-7 w-full rounded-lg border px-2 text-[11px] outline-none focus:border-indigo-500"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          >
            {writableCalendars.map((c) => {
              const acc = accounts.find((a) => a.id === c.accountId);
              return (
                <option key={c.id} value={c.id}>
                  {c.name} {acc ? `(${acc.name})` : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Quick Add Form */}
      <form onSubmit={(e) => void handleAdd(e)} className="space-y-2 border-b p-3">
        <div className="flex gap-1.5">
          <input
            type="text"
            aria-label="New task title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a task to time-block..."
            className="h-8 min-w-0 flex-1 rounded-lg border px-2.5 text-xs outline-none focus:border-indigo-500"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          />
          <button
            type="submit"
            aria-label="Add task"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Task priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="h-7 flex-1 rounded-md border px-2 text-[11px] outline-none"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          >
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </select>
          <select
            aria-label="Task duration"
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            className="h-7 w-20 rounded-md border px-1.5 text-[11px] outline-none"
            style={{ backgroundColor: 'var(--bg-panel)' }}
          >
            <option value={15}>15m</option>
            <option value={30}>30m</option>
            <option value={45}>45m</option>
            <option value={60}>60m</option>
            <option value={90}>90m</option>
          </select>
        </div>
      </form>

      {/* Active / Completed Tabs */}
      <div className="flex border-b px-3 py-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => setFilter('todo')}
          className={`flex-1 rounded-md py-1 font-medium transition ${
            filter === 'todo' ? 'bg-indigo-600/20 text-indigo-300' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Active ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('done')}
          className={`flex-1 rounded-md py-1 font-medium transition ${
            filter === 'done' ? 'bg-indigo-600/20 text-indigo-300' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Completed ({doneCount})
        </button>
      </div>

      {/* Draggable Tasks List */}
      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {filteredTasks.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-500">
            {filter === 'todo'
              ? 'No open tasks. Add one above or drag it onto the calendar.'
              : 'No completed tasks yet.'}
          </p>
        ) : (
          filteredTasks.map((task) => (
            <div
              key={task.id}
              draggable={task.status === 'todo'}
              onDragStart={(e) => {
                e.dataTransfer.setData(
                  'application/x-meridian-task',
                  JSON.stringify({
                    taskId: task.id,
                    title: task.title,
                    durationMinutes: task.durationMinutes
                  })
                );
                e.dataTransfer.effectAllowed = 'move';
              }}
              className="group flex items-start gap-2 rounded-xl border p-2.5 text-xs transition hover:border-indigo-500/50"
              style={{ backgroundColor: 'var(--bg-panel)' }}
            >
              <button
                type="button"
                aria-label={`Toggle ${task.title}`}
                onClick={() => void toggleTask(task.id)}
                className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-400"
              >
                {task.status === 'done' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Circle className="h-4 w-4" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <div
                  className={`font-medium leading-snug ${
                    task.status === 'done' ? 'text-slate-500 line-through' : ''
                  }`}
                >
                  {task.title}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                  <span className={`font-semibold uppercase ${PRIORITY_COLORS[task.priority]}`}>
                    {task.priority}
                  </span>
                  <span>· {task.durationMinutes}m</span>
                  {task.scheduledEventId && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                      <CalendarCheck className="h-2.5 w-2.5" />
                      Scheduled
                    </span>
                  )}
                  {task.sourceMessageId && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">
                      <Mail className="h-2.5 w-2.5" />
                      Email
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {task.status === 'todo' && (
                  <GripVertical
                    className="h-3.5 w-3.5 cursor-grab text-slate-500"
                    aria-hidden="true"
                  />
                )}
                <button
                  type="button"
                  aria-label={`Delete ${task.title}`}
                  onClick={() => void deleteTask(task.id)}
                  className="rounded p-1 text-slate-500 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t px-3 py-2 text-[10px] text-slate-500">
        Drag any open task onto the calendar grid to time-block it automatically.
      </div>
    </aside>
  );
}

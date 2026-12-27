import React, { useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  CalendarPlus,
  CheckSquare,
  Clock,
  Columns2,
  Mail,
  Moon,
  PenSquare,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sunrise,
  Users,
  WalletCards
} from 'lucide-react';
import { parseCommandPaletteAction } from '../../../shared/nlParser';
import { useAppStore } from '../../store/appStore';

interface PaletteAction {
  id: string;
  label: string;
  shortcut?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette(): React.ReactElement | null {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const openComposer = useAppStore((s) => s.openComposer);
  const openEventEditor = useAppStore((s) => s.openEventEditor);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const openSearchWithQuery = useAppStore((s) => s.openSearchWithQuery);
  const triggerSync = useAppStore((s) => s.triggerSync);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const activeThreadId = useAppStore((s) => s.activeThreadId);
  const activeMessages = useAppStore((s) => s.activeMessages);
  const updateThreadFlags = useAppStore((s) => s.updateThreadFlags);
  const snoozeThread = useAppStore((s) => s.snoozeThread);
  const openEventFromMessage = useAppStore((s) => s.openEventFromMessage);
  const saveTask = useAppStore((s) => s.saveTask);
  const scheduleFocusTime = useAppStore((s) => s.scheduleFocusTime);
  const syncBusyMirrors = useAppStore((s) => s.syncBusyMirrors);

  const [query, setQuery] = useState('');

  const nlAction = useMemo<PaletteAction | null>(() => {
    const parsed = parseCommandPaletteAction(query);
    if (!parsed) return null;
    switch (parsed.kind) {
      case 'create_task':
        return {
          id: 'nl-create-task',
          label: `Add Task: "${parsed.title}" (${parsed.durationMinutes}m)`,
          badge: 'Quick Action',
          icon: CheckSquare,
          run: () =>
            void saveTask({
              title: parsed.title,
              durationMinutes: parsed.durationMinutes,
              priority: 'medium'
            })
        };
      case 'create_event':
        return {
          id: 'nl-create-event',
          label: `Schedule Event: "${parsed.title}" (${new Date(parsed.startAt).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
          })})`,
          badge: 'Quick Action',
          icon: CalendarPlus,
          run: () =>
            openEventEditor({
              title: parsed.title,
              startAt: parsed.startAt,
              endAt: parsed.endAt
            })
        };
      case 'search':
        return {
          id: 'nl-search',
          label: `Search: "${parsed.query}"`,
          badge: 'NL Search',
          icon: Search,
          run: () => openSearchWithQuery(parsed.query)
        };
      case 'protect_focus':
        return {
          id: 'nl-focus',
          label: 'Protect Focus Time across visible calendars',
          badge: 'Quick Action',
          icon: Sparkles,
          run: () => void scheduleFocusTime(7)
        };
      case 'sync_mirrors':
        return {
          id: 'nl-mirrors',
          label: 'Sync Privacy Shield Busy Mirrors Now',
          badge: 'Quick Action',
          icon: Shield,
          run: () => void syncBusyMirrors()
        };
      case 'open_briefing':
        return {
          id: 'nl-briefing',
          label: 'Open Morning Daily Briefing',
          badge: 'Quick Action',
          icon: Sunrise,
          run: () => setActiveView('briefing')
        };
    }
  }, [
    query,
    saveTask,
    openEventEditor,
    openSearchWithQuery,
    scheduleFocusTime,
    syncBusyMirrors,
    setActiveView
  ]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      { id: 'briefing', label: 'Open Daily Briefing', shortcut: 'Ctrl+0', icon: Sunrise, run: () => setActiveView('briefing') },
      { id: 'compose', label: 'Compose New Email', shortcut: 'C', icon: PenSquare, run: () => openComposer() },
      { id: 'new_event', label: 'Create Calendar Event', icon: CalendarPlus, run: () => openEventEditor() },
      { id: 'focus_time', label: 'Protect Focus Time (Next 7 Days)', icon: Sparkles, run: () => void scheduleFocusTime(7) },
      { id: 'sync_mirrors', label: 'Sync Busy Mirror Rules', icon: Shield, run: () => void syncBusyMirrors() },
      { id: 'search', label: 'Search Emails & Calendar Events', shortcut: '/', icon: Search, run: () => setSearchOpen(true) },
      { id: 'mail', label: 'Go to Unified Mail', shortcut: 'Ctrl+1', icon: Mail, run: () => setActiveView('mail') },
      { id: 'calendar', label: 'Go to Unified Calendar', shortcut: 'Ctrl+2', icon: Calendar, run: () => setActiveView('calendar') },
      { id: 'split', label: 'Go to Split Mail + Calendar', shortcut: 'Ctrl+3', icon: Columns2, run: () => setActiveView('split') },
      { id: 'senders', label: 'Go to People & VIPs', icon: Users, run: () => setActiveView('senders') },
      { id: 'accounts', label: 'Manage Accounts & Sync', icon: WalletCards, run: () => setActiveView('accounts') },
      { id: 'settings', label: 'Open Settings', shortcut: 'Ctrl+,', icon: Settings, run: () => setActiveView('settings') },
      { id: 'sync', label: 'Sync All Accounts Now', icon: RefreshCw, run: () => void triggerSync() },
      {
        id: 'theme',
        label: `Switch to ${settings.theme === 'dark' ? 'Light' : 'Dark'} Theme`,
        icon: Moon,
        run: () => void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
      }
    ];

    if (activeThreadId) {
      const latest = activeMessages[activeMessages.length - 1];
      list.unshift(
        {
          id: 'archive_active',
          label: 'Archive Active Thread',
          shortcut: 'E',
          icon: Archive,
          run: () => void updateThreadFlags(activeThreadId, { isArchived: true })
        },
        {
          id: 'snooze_active',
          label: 'Snooze Active Thread Until Tomorrow 9 AM',
          shortcut: 'H',
          icon: Clock,
          run: () => {
            const d = new Date();
            d.setDate(d.getDate() + 1);
            d.setHours(9, 0, 0, 0);
            void snoozeThread(activeThreadId, d.toISOString());
          }
        }
      );
      if (latest) {
        list.unshift({
          id: 'schedule_active',
          label: 'Turn Active Email into Calendar Event',
          icon: CalendarPlus,
          run: () => openEventFromMessage(latest)
        });
      }
    }

    return list;
  }, [
    activeThreadId,
    activeMessages,
    settings.theme,
    openComposer,
    openEventEditor,
    scheduleFocusTime,
    syncBusyMirrors,
    setSearchOpen,
    setActiveView,
    triggerSync,
    updateSettings,
    updateThreadFlags,
    snoozeThread,
    openEventFromMessage
  ]);

  if (!open) return null;

  const filteredStatic = actions.filter((a) =>
    a.label.toLowerCase().includes(query.trim().toLowerCase())
  );
  const displayed = nlAction ? [nlAction, ...filteredStatic] : filteredStatic;

  const executeAction = (action: PaletteAction): void => {
    action.run();
    setQuery('');
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-20 backdrop-blur-xs"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-label="Command Palette"
        className="w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl"
        style={{ backgroundColor: 'var(--bg-panel)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b px-4 py-3">
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && displayed.length > 0) {
                e.preventDefault();
                executeAction(displayed[0]);
              }
            }}
            placeholder='Type a command (e.g. "add task Review PR 30m", "new event Sync tomorrow 2pm")...'
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {displayed.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => executeAction(action)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-indigo-600/15 hover:text-indigo-400 ${
                  action.badge ? 'mb-1 border border-indigo-500/30 bg-indigo-500/10' : ''
                }`}
              >
                <span className="flex items-center gap-2.5 font-medium">
                  <Icon className="h-4 w-4 text-indigo-400" />
                  {action.label}
                </span>
                {action.badge ? (
                  <span className="rounded bg-indigo-600/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                    {action.badge}
                  </span>
                ) : action.shortcut ? (
                  <kbd className="rounded border px-1.5 py-0.5 text-[10px] text-slate-400">
                    {action.shortcut}
                  </kbd>
                ) : null}
              </button>
            );
          })}
          {displayed.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">No matching commands.</p>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  CalendarPlus,
  Clock,
  Columns2,
  Mail,
  Moon,
  PenSquare,
  RefreshCw,
  Search,
  Settings,
  Users,
  WalletCards
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';

interface PaletteAction {
  id: string;
  label: string;
  shortcut?: string;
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
  const triggerSync = useAppStore((s) => s.triggerSync);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const activeThreadId = useAppStore((s) => s.activeThreadId);
  const activeMessages = useAppStore((s) => s.activeMessages);
  const updateThreadFlags = useAppStore((s) => s.updateThreadFlags);
  const snoozeThread = useAppStore((s) => s.snoozeThread);
  const openEventFromMessage = useAppStore((s) => s.openEventFromMessage);

  const [query, setQuery] = useState('');

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      { id: 'compose', label: 'Compose New Email', shortcut: 'C', icon: PenSquare, run: () => openComposer() },
      { id: 'new_event', label: 'Create Calendar Event', icon: CalendarPlus, run: () => openEventEditor() },
      { id: 'search', label: 'Search Emails & Calendar Events', shortcut: '/', icon: Search, run: () => setSearchOpen(true) },
      { id: 'mail', label: 'Go to Unified Mail', shortcut: 'Ctrl+1', icon: Mail, run: () => setActiveView('mail') },
      { id: 'calendar', label: 'Go to Unified Calendar', shortcut: 'Ctrl+2', icon: Calendar, run: () => setActiveView('calendar') },
      { id: 'split', label: 'Go to Split Mail + Calendar', shortcut: 'Ctrl+3', icon: Columns2, run: () => setActiveView('split') },
      { id: 'senders', label: 'Go to Senders Directory', icon: Users, run: () => setActiveView('senders') },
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
    setSearchOpen,
    setActiveView,
    triggerSync,
    updateSettings,
    updateThreadFlags,
    snoozeThread,
    openEventFromMessage
  ]);

  if (!open) return null;

  const filtered = actions.filter((a) =>
    a.label.toLowerCase().includes(query.trim().toLowerCase())
  );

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
            placeholder="Type a command..."
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  action.run();
                  setQuery('');
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-indigo-600/15 hover:text-indigo-400"
              >
                <span className="flex items-center gap-2.5 font-medium">
                  <Icon className="h-4 w-4 text-slate-400" />
                  {action.label}
                </span>
                {action.shortcut && (
                  <kbd className="rounded border px-1.5 py-0.5 text-[10px] text-slate-400">
                    {action.shortcut}
                  </kbd>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">No matching commands.</p>
          )}
        </div>
      </div>
    </div>
  );
}

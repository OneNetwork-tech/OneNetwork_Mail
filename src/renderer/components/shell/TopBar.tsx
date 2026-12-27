import React from 'react';
import {
  CalendarPlus,
  Command,
  Copy,
  Lock,
  Minus,
  PanelLeft,
  PanelRight,
  PenSquare,
  Search,
  Square,
  X
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';

function isTodayLocal(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function TopBar(): React.ReactElement {
  const activeView = useAppStore((s) => s.activeView);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const agendaRailOpen = useAppStore((s) => s.agendaRailOpen);
  const toggleAgendaRail = useAppStore((s) => s.toggleAgendaRail);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const openComposer = useAppStore((s) => s.openComposer);
  const openEventEditor = useAppStore((s) => s.openEventEditor);
  const todayEvents = useAppStore((s) => s.todayEvents);
  const appLockEnabled = useAppStore((s) => Boolean(s.settings.appLockEnabled));
  const lockApp = useAppStore((s) => s.lockApp);
  const isWindowMaximized = useAppStore((s) => s.isWindowMaximized);
  const setWindowMaximized = useAppStore((s) => s.setWindowMaximized);
  const isMac = typeof window !== 'undefined' && window.meridian?.platform === 'darwin';

  // Count strictly today's schedule overlaps
  const conflictCount = todayEvents.filter(
    (e) => e.conflictCount > 0 && isTodayLocal(e.startAt)
  ).length;

  return (
    <header
      className={`meridian-drag flex h-12 shrink-0 items-center justify-between border-b pr-1.5 select-none ${
        isMac ? 'pl-20' : 'pl-3'
      }`}
      style={{ backgroundColor: 'var(--bg-sidebar)' }}
    >
      <div className="meridian-no-drag flex items-center gap-2">
        {(activeView === 'mail' || activeView === 'calendar') && (
          <button
            type="button"
            onClick={toggleSidebar}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-500/10 hover:text-slate-200"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}
        <span className="text-sm font-semibold tracking-tight">OneNetwork Mail</span>
        {conflictCount > 0 && (
          <span className="ml-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-400">
            {conflictCount} schedule overlap{conflictCount > 1 ? 's' : ''} today
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="meridian-no-drag flex h-8 w-full max-w-md items-center justify-between rounded-lg border px-3 text-xs text-slate-400 transition hover:border-indigo-500/50"
        style={{ backgroundColor: 'var(--bg-panel)' }}
      >
        <span className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5" />
          Search emails &amp; calendar events across all accounts...
        </span>
        <kbd className="rounded border px-1.5 py-0.5 text-[10px] font-medium text-slate-400">/</kbd>
      </button>

      <div className="meridian-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => openComposer()}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-500"
        >
          <PenSquare className="h-3.5 w-3.5" />
          New Email
        </button>

        <button
          type="button"
          onClick={() => openEventEditor()}
          className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:border-indigo-500/50"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <CalendarPlus className="h-3.5 w-3.5 text-indigo-400" />
          New Event
        </button>

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title={isMac ? 'Command Palette (⌘K)' : 'Command Palette (Ctrl+K)'}
          aria-label="Command Palette"
          className="flex h-8 items-center gap-1 rounded-lg border px-2 text-xs text-slate-400 hover:border-indigo-500/50 hover:text-slate-200"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <Command className="h-3.5 w-3.5" />
          <span className="text-[10px]">{isMac ? '⌘K' : 'Ctrl+K'}</span>
        </button>

        {activeView === 'mail' && (
          <button
            type="button"
            onClick={toggleAgendaRail}
            title="Toggle Today & Agenda Rail"
            aria-label="Toggle Today Agenda Rail"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
              agendaRailOpen
                ? 'bg-indigo-600/15 text-indigo-400'
                : 'text-slate-400 hover:bg-slate-500/10'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        )}

        {appLockEnabled && (
          <button
            type="button"
            onClick={lockApp}
            title="Lock App"
            aria-label="Lock app"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-500/10 hover:text-amber-300"
          >
            <Lock className="h-4 w-4" />
          </button>
        )}

        {/* Native Frameless Controls (Windows & Linux; macOS uses native traffic lights) */}
        {!isMac && (
          <div className="ml-2 flex items-center border-l pl-2">
            <button
              type="button"
              aria-label="Minimize window"
              onClick={() => void window.meridian?.windowMinimize?.()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-500/15 hover:text-slate-100"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={isWindowMaximized ? 'Restore window' : 'Maximize window'}
              onClick={() => {
                void window.meridian?.windowToggleMaximize?.().then((maximized) => {
                  if (typeof maximized === 'boolean') {
                    setWindowMaximized(maximized);
                  }
                });
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-500/15 hover:text-slate-100"
            >
              {isWindowMaximized ? (
                <Copy className="h-3 w-3" />
              ) : (
                <Square className="h-3 w-3" />
              )}
            </button>
            <button
              type="button"
              aria-label="Close window"
              onClick={() => void window.meridian?.windowClose?.()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-600 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

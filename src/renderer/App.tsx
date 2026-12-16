import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useAppStore } from './store/appStore';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { ActivityRail } from './components/shell/ActivityRail';
import { TopBar } from './components/shell/TopBar';
import { Sidebar } from './components/shell/Sidebar';
import { AgendaRail } from './components/shell/AgendaRail';
import { SplitWorkspace } from './components/shell/SplitWorkspace';
import { ThreadList } from './components/mail/ThreadList';
import { ThreadReader } from './components/mail/ThreadReader';
import { CalendarView } from './components/calendar/CalendarView';
import { EventEditorModal } from './components/calendar/EventEditorModal';
import { MailComposerModal } from './components/composer/MailComposerModal';
import { UnifiedSearchModal } from './components/search/UnifiedSearchModal';
import { CommandPalette } from './components/command-palette/CommandPalette';
import { SendersDirectoryView } from './components/senders/SendersDirectoryView';
import { AccountsView } from './components/accounts/AccountsView';
import { SettingsView } from './components/settings/SettingsView';

export function App(): React.ReactElement {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const activeView = useAppStore((s) => s.activeView);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const agendaRailOpen = useAppStore((s) => s.agendaRailOpen);
  const conflicts = useAppStore((s) => s.conflicts);
  const dismissConflict = useAppStore((s) => s.dismissConflict);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  useKeyboardShortcuts();

  useEffect(() => {
    void bootstrap();
    const api = window.meridian;
    if (!api) return;

    const unsubs = [
      api.onSyncStatus((status) => useAppStore.setState({ syncStatus: status })),
      api.onSyncConflict((conflict) =>
        useAppStore.setState((s) => ({ conflicts: [...s.conflicts, conflict] }))
      ),
      api.onMailUpdated(() => {
        void useAppStore.getState().refreshThreads();
      }),
      api.onCalendarUpdated(() => {
        void useAppStore.getState().refreshEvents();
        void useAppStore.getState().refreshTodayEvents();
      }),
      api.onTrayAction((action) => {
        if (action === 'compose') useAppStore.getState().openComposer();
        if (action === 'new_event') useAppStore.getState().openEventEditor();
        if (action === 'sync') void useAppStore.getState().triggerSync();
      })
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [bootstrap]);

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <ActivityRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />

        {/* Server-Wins ETag Conflict Notice Banner */}
        {conflicts.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b bg-amber-500/15 px-4 py-2 text-xs text-amber-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Sync conflict on &ldquo;{conflicts[0].title}&rdquo;: {conflicts[0].message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => dismissConflict(conflicts[0].entityId)}
              className="rounded p-1 hover:bg-amber-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {activeView === 'mail' && (
            <>
              {!sidebarCollapsed && <Sidebar />}
              <ThreadList />
              <ThreadReader />
              {agendaRailOpen && <AgendaRail />}
            </>
          )}
          {activeView === 'calendar' && <CalendarView />}
          {activeView === 'split' && <SplitWorkspace />}
          {activeView === 'senders' && <SendersDirectoryView />}
          {activeView === 'accounts' && <AccountsView />}
          {activeView === 'settings' && <SettingsView />}
        </div>
      </div>

      <MailComposerModal />
      <EventEditorModal />
      <UnifiedSearchModal />
      <CommandPalette />

      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className="cursor-pointer rounded-xl border px-3.5 py-2.5 text-xs shadow-lg"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <div className="font-semibold">{t.title}</div>
              {t.detail && <div className="mt-0.5 text-slate-400">{t.detail}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

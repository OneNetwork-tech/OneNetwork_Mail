import React, { useEffect } from 'react';
import { useAppStore } from './store/appStore';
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

export function App(): React.ReactElement {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const activeView = useAppStore((s) => s.activeView);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const agendaRailOpen = useAppStore((s) => s.agendaRailOpen);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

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
          {activeView !== 'mail' && activeView !== 'calendar' && activeView !== 'split' && (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
              View: {activeView}
            </div>
          )}
        </div>
      </div>

      <MailComposerModal />
      <EventEditorModal />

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

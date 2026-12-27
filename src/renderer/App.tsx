import React, { useEffect } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { useAppStore } from './store/appStore';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { ActivityRail } from './components/shell/ActivityRail';
import { TopBar } from './components/shell/TopBar';
import { Sidebar } from './components/shell/Sidebar';
import { AgendaRail } from './components/shell/AgendaRail';
import { SplitWorkspace } from './components/shell/SplitWorkspace';
import { ThreadList } from './components/mail/ThreadList';
import { ThreadReader } from './components/mail/ThreadReader';
import { QueueView } from './components/mail/QueueView';
import { BriefingView } from './components/briefing/BriefingView';
import { CalendarView } from './components/calendar/CalendarView';
import { EventEditorModal } from './components/calendar/EventEditorModal';
import { MailComposerModal } from './components/composer/MailComposerModal';
import { UnifiedSearchModal } from './components/search/UnifiedSearchModal';
import { CommandPalette } from './components/command-palette/CommandPalette';
import { SendersDirectoryView } from './components/senders/SendersDirectoryView';
import { AccountsView } from './components/accounts/AccountsView';
import { SettingsView } from './components/settings/SettingsView';
import { AppLockOverlay } from './components/security/AppLockOverlay';
import { PopoutShell } from './components/popout/PopoutShell';

export function App(): React.ReactElement {
  const isPopoutWindow =
    typeof window !== 'undefined' && window.location.hash.startsWith('#popout/');
  if (isPopoutWindow) {
    return <PopoutShell />;
  }
  return <MainWorkspaceApp />;
}

function MainWorkspaceApp(): React.ReactElement {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const activeView = useAppStore((s) => s.activeView);
  const smartView = useAppStore((s) => s.smartView);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const agendaRailOpen = useAppStore((s) => s.agendaRailOpen);
  const accounts = useAppStore((s) => s.accounts);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const conflicts = useAppStore((s) => s.conflicts);
  const dismissConflict = useAppStore((s) => s.dismissConflict);
  const pendingUndoSend = useAppStore((s) => s.pendingUndoSend);
  const cancelPendingUndoSend = useAppStore((s) => s.cancelPendingUndoSend);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const appLockEnabled = useAppStore((s) => Boolean(s.settings.appLockEnabled));
  const appLockIdleMinutes = useAppStore((s) => s.settings.appLockIdleMinutes ?? 15);
  const isAppLocked = useAppStore((s) => s.isAppLocked);
  const lockApp = useAppStore((s) => s.lockApp);
  const reauthAccounts = accounts.filter((a) => a.lastError === 'REAUTH_REQUIRED');

  useKeyboardShortcuts();

  // Auto-lock after idle timeout when App Lock PIN is enabled
  useEffect(() => {
    if (!appLockEnabled || isAppLocked) return;
    const idleMs = Math.max(1, appLockIdleMinutes) * 60_000;
    let timer = setTimeout(() => lockApp(), idleMs);
    const reset = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => lockApp(), idleMs);
    };
    window.addEventListener('mousemove', reset);
    window.addEventListener('keydown', reset);
    window.addEventListener('pointerdown', reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', reset);
      window.removeEventListener('keydown', reset);
      window.removeEventListener('pointerdown', reset);
    };
  }, [appLockEnabled, appLockIdleMinutes, isAppLocked, lockApp]);

  useEffect(() => {
    void bootstrap();
    const api = window.meridian;
    if (!api) return;

    const unsubs = [
      api.onSyncStatus((status) => {
        useAppStore.setState({ syncStatus: status });
        if (
          !useAppStore.getState().isAppLocked &&
          (status.state === 'reauth_required' || status.state === 'error' || status.state === 'idle')
        ) {
          void api.listAccounts().then((fresh) => useAppStore.setState({ accounts: fresh }));
        }
      }),
      api.onSyncConflict((conflict) =>
        useAppStore.setState((s) => ({ conflicts: [...s.conflicts, conflict] }))
      ),
      api.onMailUpdated(() => {
        if (useAppStore.getState().isAppLocked) return;
        void useAppStore.getState().refreshThreads();
        void useAppStore.getState().refreshM1Meta();
      }),
      api.onCalendarUpdated(() => {
        if (useAppStore.getState().isAppLocked) return;
        void useAppStore.getState().refreshEvents();
        void useAppStore.getState().refreshTodayEvents();
        void useAppStore.getState().refreshM2Meta();
      }),
      api.onTrayAction((action) => {
        if (useAppStore.getState().isAppLocked) return;
        if (action === 'compose') useAppStore.getState().openComposer();
        if (action === 'new_event') useAppStore.getState().openEventEditor();
        if (action === 'sync') void useAppStore.getState().triggerSync();
      }),
      ...(api.onUndoSendQueued
        ? [
            api.onUndoSendQueued((ev) => {
              useAppStore.getState().receiveUndoSendQueued(ev);
            })
          ]
        : []),
      ...(api.onWindowMaximized
        ? [
            api.onWindowMaximized((maximized) => {
              useAppStore.getState().setWindowMaximized(maximized);
            })
          ]
        : []),
      ...(api.onAppLockChanged
        ? [
            api.onAppLockChanged((locked) => {
              useAppStore.setState({ isAppLocked: locked });
            })
          ]
        : [])
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [bootstrap]);

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <ActivityRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />

        {/* OAuth Re-authentication Banner */}
        {reauthAccounts.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b bg-amber-500/15 px-4 py-2 text-xs text-amber-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Session expired for {reauthAccounts.map((a) => a.email).join(', ')} — sign in again to resume syncing.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('accounts')}
              className="rounded-md bg-amber-500/25 px-2.5 py-1 font-semibold hover:bg-amber-500/35"
            >
              Re-authenticate
            </button>
          </div>
        )}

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
          {activeView === 'briefing' && <BriefingView />}
          {activeView === 'mail' && (
            <>
              {!sidebarCollapsed && <Sidebar />}
              {smartView === 'scheduled' ? (
                <QueueView />
              ) : (
                <>
                  <ThreadList />
                  <ThreadReader />
                </>
              )}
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
      <AppLockOverlay />

      {pendingUndoSend && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-indigo-500/40 bg-slate-900 px-4 py-2.5 text-xs text-slate-100 shadow-2xl">
          <span>
            Sending &ldquo;<strong>{pendingUndoSend.subject}</strong>&rdquo;...
          </span>
          <button
            type="button"
            onClick={() => void cancelPendingUndoSend()}
            className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-500"
          >
            <RotateCcw className="h-3 w-3" />
            Undo Send
          </button>
        </div>
      )}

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

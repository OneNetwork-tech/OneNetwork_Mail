import React from 'react';
import {
  Calendar,
  Columns2,
  Mail,
  Moon,
  PenSquare,
  RefreshCw,
  Settings,
  Sun,
  Sunrise,
  Users,
  WalletCards
} from 'lucide-react';
import { useAppStore, type ActiveWorkspaceView } from '../../store/appStore';

const NAV_ITEMS: Array<{
  id: ActiveWorkspaceView;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'briefing', label: 'Daily Briefing', shortcut: 'Ctrl+0', icon: Sunrise },
  { id: 'mail', label: 'Unified Mail', shortcut: 'Ctrl+1', icon: Mail },
  { id: 'calendar', label: 'Unified Calendar', shortcut: 'Ctrl+2', icon: Calendar },
  { id: 'split', label: 'Split Mail + Calendar', shortcut: 'Ctrl+3', icon: Columns2 },
  { id: 'senders', label: 'People & VIPs', shortcut: '', icon: Users },
  { id: 'accounts', label: 'Accounts & Sync', shortcut: '', icon: WalletCards },
  { id: 'settings', label: 'Settings', shortcut: 'Ctrl+,', icon: Settings }
];

export function ActivityRail(): React.ReactElement {
  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const openComposer = useAppStore((s) => s.openComposer);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const triggerSync = useAppStore((s) => s.triggerSync);
  const accounts = useAppStore((s) => s.accounts);

  const hasReauth = accounts.some((a) => a.lastError === 'REAUTH_REQUIRED');
  const isMac = typeof window !== 'undefined' && window.meridian?.platform === 'darwin';

  return (
    <aside
      aria-label="Primary Navigation"
      className={`flex h-full w-14 shrink-0 flex-col items-center justify-between border-r ${
        isMac ? 'pt-12 pb-3' : 'py-3'
      }`}
      style={{ backgroundColor: 'var(--bg-rail)' }}
    >
      <div className="flex flex-col items-center gap-2">
        <div
          title="OneNetwork Mail"
          className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-xs font-bold tracking-tight text-white shadow-sm shadow-indigo-500/30"
        >
          ON
        </div>

        <button
          type="button"
          onClick={() => openComposer()}
          title="Compose New Email (C)"
          aria-label="Compose New Email"
          className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600/15 text-indigo-400 transition hover:bg-indigo-600 hover:text-white"
        >
          <PenSquare className="h-4 w-4" />
        </button>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              title={`${item.label}${item.shortcut ? ` (${item.shortcut})` : ''}`}
              aria-label={item.label}
              className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-500/10 hover:text-slate-200'
              }`}
            >
              <Icon className="h-5 w-5" />
              {item.id === 'accounts' && hasReauth && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => void triggerSync()}
          title="Sync all accounts"
          aria-label="Sync all accounts"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-500/10 hover:text-slate-200"
        >
          <RefreshCw
            className={`h-4 w-4 ${syncStatus.state === 'syncing' ? 'animate-spin text-indigo-400' : ''}`}
          />
        </button>

        <button
          type="button"
          onClick={() =>
            void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
          }
          title="Toggle dark/light theme"
          aria-label="Toggle theme"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-500/10 hover:text-slate-200"
        >
          {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  );
}

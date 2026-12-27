import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

export function AppLockOverlay(): React.ReactElement | null {
  const isAppLocked = useAppStore((s) => s.isAppLocked);
  const unlockApp = useAppStore((s) => s.unlockApp);

  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isAppLocked) return null;

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!pin.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await unlockApp(pin);
      if (res.ok) {
        setPin('');
        setError(null);
      } else {
        setError(res.error || 'Incorrect PIN');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify PIN');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="OneNetwork Mail App Lock"
        className="w-full max-w-sm rounded-2xl border border-indigo-500/30 p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--bg-panel)' }}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600/20 text-indigo-400">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-center text-base font-semibold">OneNetwork Mail is Locked</h1>
        <p className="mt-1 text-center text-xs text-slate-400">
          Enter your App Lock PIN to resume access to your mail and calendars.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3">
          <div>
            <label htmlFor="app-lock-pin-input" className="sr-only">
              Enter PIN
            </label>
            <input
              id="app-lock-pin-input"
              aria-label="Enter PIN"
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter PIN..."
              className="h-10 w-full rounded-xl border px-3 text-center text-sm tracking-widest outline-none focus:border-indigo-500"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-500/15 px-3 py-2 text-center text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !pin.trim()}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting ? 'Verifying...' : 'Unlock'}
          </button>
        </form>
      </div>
    </div>
  );
}

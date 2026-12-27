import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Shield, Sparkles, Trash2, X } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

interface PrivacyFocusModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyFocusModal({
  open,
  onClose
}: PrivacyFocusModalProps): React.ReactElement | null {
  const calendars = useAppStore((s) => s.calendars);
  const accounts = useAppStore((s) => s.accounts);
  const mirrorRules = useAppStore((s) => s.mirrorRules);
  const settings = useAppStore((s) => s.settings);
  const saveMirrorRule = useAppStore((s) => s.saveMirrorRule);
  const deleteMirrorRule = useAppStore((s) => s.deleteMirrorRule);
  const syncBusyMirrors = useAppStore((s) => s.syncBusyMirrors);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const scheduleFocusTime = useAppStore((s) => s.scheduleFocusTime);

  const writableCalendars = useMemo(() => calendars.filter((c) => !c.readOnly), [calendars]);
  const [sourceCalId, setSourceCalId] = useState('');
  const [targetCalId, setTargetCalId] = useState('');
  const [label, setLabel] = useState('Busy');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const [focusCalId, setFocusCalId] = useState('');
  const [focusMinutes, setFocusMinutes] = useState(120);
  const [focusStartHour, setFocusStartHour] = useState(9);
  const [focusEndHour, setFocusEndHour] = useState(12);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setRuleError(null);
    setSourceCalId(calendars[0]?.id ?? '');
    setTargetCalId(writableCalendars[1]?.id ?? writableCalendars[0]?.id ?? '');
    setLabel('Busy');
    setFocusCalId(
      settings.focusTimeCalendarId ||
        writableCalendars.find((c) => c.isPrimary)?.id ||
        writableCalendars[0]?.id ||
        ''
    );
    setFocusMinutes(settings.focusTimeDailyMinutes ?? 120);
    setFocusStartHour(settings.focusTimeStartHour ?? 9);
    setFocusEndHour(settings.focusTimeEndHour ?? 12);
  }, [open, calendars, writableCalendars, settings]);

  if (!open) return null;

  const calDisplay = (id: string): string => {
    const cal = calendars.find((c) => c.id === id);
    if (!cal) return id;
    const acc = accounts.find((a) => a.id === cal.accountId);
    return acc ? `${cal.name} (${acc.name})` : cal.name;
  };

  const handleAddRule = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!sourceCalId || !targetCalId) return;
    if (sourceCalId === targetCalId) {
      setRuleError('Source and target calendars must be different.');
      return;
    }
    setRuleError(null);
    try {
      await saveMirrorRule({
        sourceCalendarId: sourceCalId,
        targetCalendarId: targetCalId,
        label: label.trim() || 'Busy',
        enabled: true
      });
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveFocusSettings = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const validEnd = Math.max(focusStartHour + 1, focusEndHour);
    await updateSettings({
      focusTimeCalendarId: focusCalId,
      focusTimeDailyMinutes: focusMinutes,
      focusTimeStartHour: focusStartHour,
      focusTimeEndHour: validEnd
    });
    await scheduleFocusTime(7);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Privacy Shield Busy Mirroring and Focus Time"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border shadow-2xl"
        style={{ backgroundColor: 'var(--bg-panel)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold">
              Privacy Shield (Busy Mirroring) &amp; Focus Time
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-500/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-5 text-xs">
          {/* Section 1: Cross-Account Busy Mirroring */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Cross-Account Busy Mirroring</h3>
                <p className="mt-0.5 text-slate-400">
                  Block time on another calendar with zero private details (title becomes &ldquo;Busy&rdquo;, no notes, attendees, or locations).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void syncBusyMirrors()}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium text-indigo-300 hover:border-indigo-500/60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Mirrors Now
              </button>
            </div>

            {mirrorRules.length > 0 ? (
              <div className="space-y-1.5">
                {mirrorRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  >
                    <label className="flex min-w-0 flex-1 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() =>
                          void saveMirrorRule({
                            id: rule.id,
                            sourceCalendarId: rule.sourceCalendarId,
                            targetCalendarId: rule.targetCalendarId,
                            label: rule.label,
                            enabled: !rule.enabled
                          })
                        }
                        className="accent-indigo-600"
                      />
                      <span className="truncate font-medium">
                        {calDisplay(rule.sourceCalendarId)} → {calDisplay(rule.targetCalendarId)}
                      </span>
                      <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                        {rule.label}
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-label="Delete mirror rule"
                      onClick={() => void deleteMirrorRule(rule.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className="rounded-xl border border-dashed p-3 text-center text-slate-500"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                No Busy Mirror rules configured yet.
              </div>
            )}

            <form
              onSubmit={(e) => void handleAddRule(e)}
              className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-3"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <div>
                <label htmlFor="mirror-source" className="mb-1 block font-medium text-slate-400">
                  Source calendar
                </label>
                <select
                  id="mirror-source"
                  aria-label="Source calendar"
                  value={sourceCalId}
                  onChange={(e) => setSourceCalId(e.target.value)}
                  className="h-8 w-full rounded-lg border px-2 outline-none"
                  style={{ backgroundColor: 'var(--bg-panel)' }}
                >
                  {calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {calDisplay(c.id)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mirror-target" className="mb-1 block font-medium text-slate-400">
                  Target calendar
                </label>
                <select
                  id="mirror-target"
                  aria-label="Target calendar"
                  value={targetCalId}
                  onChange={(e) => setTargetCalId(e.target.value)}
                  className="h-8 w-full rounded-lg border px-2 outline-none"
                  style={{ backgroundColor: 'var(--bg-panel)' }}
                >
                  {writableCalendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {calDisplay(c.id)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mirror-label" className="mb-1 block font-medium text-slate-400">
                  Busy label
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="mirror-label"
                    aria-label="Busy label"
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="h-8 min-w-0 flex-1 rounded-lg border px-2.5 outline-none"
                    style={{ backgroundColor: 'var(--bg-panel)' }}
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-lg bg-indigo-600 px-3 font-semibold text-white hover:bg-indigo-500"
                  >
                    Add Rule
                  </button>
                </div>
              </div>
              {ruleError && (
                <div className="col-span-full text-rose-400">{ruleError}</div>
              )}
            </form>
          </section>

          {/* Section 2: Focus Time Auto-Blocks */}
          <section className="space-y-3 border-t pt-4">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                Focus Time Protection Defaults
              </h3>
              <p className="mt-0.5 text-slate-400">
                Automatically finds open windows across all your visible calendars and protects deep-work blocks.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSaveFocusSettings(e)}
              className="grid grid-cols-1 gap-3 rounded-xl border p-3 sm:grid-cols-2"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <div>
                <label htmlFor="focus-cal" className="mb-1 block font-medium text-slate-400">
                  Focus Time calendar
                </label>
                <select
                  id="focus-cal"
                  aria-label="Focus Time calendar"
                  value={focusCalId}
                  onChange={(e) => setFocusCalId(e.target.value)}
                  className="h-8 w-full rounded-lg border px-2 outline-none"
                  style={{ backgroundColor: 'var(--bg-panel)' }}
                >
                  {writableCalendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {calDisplay(c.id)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="focus-duration" className="mb-1 block font-medium text-slate-400">
                  Daily duration
                </label>
                <select
                  id="focus-duration"
                  aria-label="Focus Time duration"
                  value={focusMinutes}
                  onChange={(e) => setFocusMinutes(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border px-2 outline-none"
                  style={{ backgroundColor: 'var(--bg-panel)' }}
                >
                  <option value={60}>1 hour / day</option>
                  <option value={90}>1.5 hours / day</option>
                  <option value={120}>2 hours / day</option>
                  <option value={180}>3 hours / day</option>
                </select>
              </div>
              <div>
                <label htmlFor="focus-start" className="mb-1 block font-medium text-slate-400">
                  Preferred window start (hour)
                </label>
                <input
                  id="focus-start"
                  type="number"
                  min={6}
                  max={20}
                  value={focusStartHour}
                  onChange={(e) => setFocusStartHour(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border px-2.5 outline-none"
                  style={{ backgroundColor: 'var(--bg-panel)' }}
                />
              </div>
              <div>
                <label htmlFor="focus-end" className="mb-1 block font-medium text-slate-400">
                  Preferred window end (hour)
                </label>
                <input
                  id="focus-end"
                  type="number"
                  min={7}
                  max={22}
                  value={focusEndHour}
                  onChange={(e) => setFocusEndHour(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border px-2.5 outline-none"
                  style={{ backgroundColor: 'var(--bg-panel)' }}
                />
              </div>
              <div className="col-span-full flex justify-end">
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-500"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Save &amp; Protect Focus Time
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

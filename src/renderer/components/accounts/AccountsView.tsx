import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2
} from 'lucide-react';
import { ACCOUNT_COLOR_PALETTE, PROVIDER_PRESETS } from '../../../shared/presets';
import type { AccountInput, ProviderType } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

export function AccountsView(): React.ReactElement {
  const accounts = useAppStore((s) => s.accounts);
  const settings = useAppStore((s) => s.settings);
  const refreshAccountsAndMeta = useAppStore((s) => s.refreshAccountsAndMeta);
  const triggerSync = useAppStore((s) => s.triggerSync);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const pushToast = useAppStore((s) => s.pushToast);

  const [presetId, setPresetId] = useState('gmail');
  const [mode, setMode] = useState<'both' | 'mail_only' | 'calendar_only' | 'ics_feed'>('mail_only');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [color, setColor] = useState(ACCOUNT_COLOR_PALETTE[0]);

  const [imapHost, setImapHost] = useState(PROVIDER_PRESETS.gmail.imap?.host ?? '');
  const [imapPort, setImapPort] = useState(PROVIDER_PRESETS.gmail.imap?.port ?? 993);
  const [smtpHost, setSmtpHost] = useState(PROVIDER_PRESETS.gmail.smtp?.host ?? '');
  const [smtpPort, setSmtpPort] = useState(PROVIDER_PRESETS.gmail.smtp?.port ?? 465);
  const [mailPassword, setMailPassword] = useState('');

  const [caldavUrl, setCaldavUrl] = useState('');
  const [caldavPassword, setCaldavPassword] = useState('');
  const [icsFeedUrl, setIcsFeedUrl] = useState('');

  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handlePresetChange = (id: string): void => {
    setPresetId(id);
    const preset = PROVIDER_PRESETS[id];
    if (!preset) return;
    setColor(preset.defaultColor);
    if (preset.imap) {
      setImapHost(preset.imap.host);
      setImapPort(preset.imap.port);
    }
    if (preset.smtp) {
      setSmtpHost(preset.smtp.host);
      setSmtpPort(preset.smtp.port);
    }
    setCaldavUrl(preset.caldavUrl ?? '');
    if (id === 'nextcloud') setMode('calendar_only');
    else if (preset.imap && preset.caldavUrl) setMode('both');
    else setMode('mail_only');
  };

  const buildAccountInput = (): AccountInput => {
    const providerType: ProviderType =
      mode === 'ics_feed' ? 'ics_feed' : mode === 'calendar_only' ? 'caldav_only' : 'imap_smtp';
    const includeMail = mode === 'both' || mode === 'mail_only';
    const includeCalendar = mode === 'both' || mode === 'calendar_only' || mode === 'ics_feed';

    return {
      name: name.trim() || email.trim() || 'New Account',
      email: email.trim() || 'calendar@feed.local',
      providerType,
      capabilities: { mail: includeMail, calendar: includeCalendar },
      color,
      config: {
        presetId,
        imap: includeMail
          ? { host: imapHost, port: Number(imapPort), secure: Number(imapPort) === 993, username: email }
          : undefined,
        smtp: includeMail
          ? { host: smtpHost, port: Number(smtpPort), secure: Number(smtpPort) === 465, username: email }
          : undefined,
        caldav:
          includeCalendar && mode !== 'ics_feed' && caldavUrl
            ? { serverUrl: caldavUrl, username: email }
            : undefined,
        icsFeedUrl: mode === 'ics_feed' ? icsFeedUrl : undefined
      },
      secrets: {
        imapPassword: mailPassword || undefined,
        smtpPassword: mailPassword || undefined,
        caldavPassword: caldavPassword || mailPassword || undefined
      }
    };
  };

  const handleTest = async (): Promise<void> => {
    setBusy(true);
    setTestResult(null);
    try {
      const res = await window.meridian.testAccountConnection(buildAccountInput());
      setTestResult({
        ok: res.ok,
        message: res.ok ? 'Connection verified successfully!' : res.error || 'Connection failed.'
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddAccount = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    try {
      await window.meridian.saveAccount(buildAccountInput());
      await refreshAccountsAndMeta();
      setName('');
      setEmail('');
      setMailPassword('');
      setCaldavPassword('');
      setIcsFeedUrl('');
      setTestResult(null);
      pushToast({ tone: 'success', title: 'Account connected and queued for sync' });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Failed to save account',
        detail: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'microsoft'): Promise<void> => {
    setBusy(true);
    try {
      await window.meridian.startOAuthLogin(provider);
      await refreshAccountsAndMeta();
      pushToast({
        tone: 'success',
        title: `Connected ${provider === 'google' ? 'Google' : 'Microsoft'} account`
      });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'OAuth Sign-In Failed',
        detail: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setBusy(false);
    }
  };

  const hasDemoAccounts = accounts.some((a) => a.providerType === 'demo');

  return (
    <div className="flex-1 overflow-y-auto p-6" style={{ backgroundColor: 'var(--bg-app)' }}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">Accounts &amp; Sync</h1>
            <p className="text-xs text-slate-400">
              Connect Google, Microsoft 365, IMAP/SMTP, CalDAV, or `.ics` feeds. Credentials are encrypted with Windows DPAPI (`safeStorage`).
            </p>
          </div>
          {hasDemoAccounts && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await window.meridian.resetDemoWorkspace();
                  await refreshAccountsAndMeta();
                  pushToast({ tone: 'info', title: 'Demo workspace reset' });
                }}
                className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:border-indigo-500/50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo Data
              </button>
              <button
                type="button"
                onClick={async () => {
                  await window.meridian.removeDemoAccounts();
                  await refreshAccountsAndMeta();
                  pushToast({ tone: 'info', title: 'Demo accounts removed' });
                }}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Demo Accounts
              </button>
            </div>
          )}
        </div>

        {/* Connected Accounts */}
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Connected Accounts ({accounts.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between gap-3 rounded-xl border p-4"
                style={{ backgroundColor: 'var(--bg-panel)' }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                    style={{ backgroundColor: acc.color }}
                  >
                    {acc.avatarInitials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{acc.name}</span>
                      <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                        {acc.providerType.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="truncate text-xs text-slate-400">{acc.email}</div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                      {acc.capabilities.mail && <span>Mail</span>}
                      {acc.capabilities.calendar && <span>Calendar</span>}
                      {acc.lastError && (
                        <span className="flex items-center gap-1 font-medium text-amber-400">
                          <AlertCircle className="h-3 w-3" />
                          {acc.lastError}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {acc.lastError === 'REAUTH_REQUIRED' &&
                    (acc.providerType === 'google_oauth' || acc.providerType === 'microsoft_oauth') && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleOAuth(
                            acc.providerType === 'google_oauth' ? 'google' : 'microsoft'
                          )
                        }
                        className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                      >
                        Re-authenticate
                      </button>
                    )}
                  <button
                    type="button"
                    title="Sync now"
                    onClick={() => void triggerSync(acc.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-500/10 hover:text-indigo-400"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Remove account"
                    onClick={async () => {
                      await window.meridian.deleteAccount(acc.id);
                      await refreshAccountsAndMeta();
                    }}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* OAuth Quick Connect */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
            <h3 className="text-sm font-semibold">Google OAuth (Gmail + Google Calendar)</h3>
            <p className="mt-1 text-xs text-slate-400">
              Sign in via your system browser using PKCE + loopback redirect.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOAuth('google')}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                Sign in with Google
              </button>
              {!settings.googleClientId && (
                <button
                  type="button"
                  onClick={() => setActiveView('settings')}
                  className="text-xs text-indigo-400 hover:underline"
                >
                  Configure Client ID in Settings →
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
            <h3 className="text-sm font-semibold">Microsoft OAuth (Outlook + M365 Graph)</h3>
            <p className="mt-1 text-xs text-slate-400">
              Supports Personal Outlook.com &amp; Work/School Microsoft 365 tenants.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOAuth('microsoft')}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                Sign in with Microsoft
              </button>
              {!settings.microsoftClientId && (
                <button
                  type="button"
                  onClick={() => setActiveView('settings')}
                  className="text-xs text-indigo-400 hover:underline"
                >
                  Configure Client ID in Settings →
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Standard IMAP/SMTP, CalDAV, & ICS Feed Form */}
        <section className="rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <h3 className="text-sm font-semibold">
            Add IMAP / SMTP, CalDAV, or `.ics` Subscription Account
          </h3>
          <form onSubmit={(e) => void handleAddAccount(e)} className="mt-4 space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="preset-select" className="mb-1 block font-medium text-slate-400">
                  Provider Preset
                </label>
                <select
                  id="preset-select"
                  value={presetId}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="h-9 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                >
                  {Object.values(PROVIDER_PRESETS).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cap-mode" className="mb-1 block font-medium text-slate-400">
                  Capabilities
                </label>
                <select
                  id="cap-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                  className="h-9 w-full rounded-lg border px-2.5 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                >
                  <option value="both">Mail + Calendar (IMAP/SMTP + CalDAV)</option>
                  <option value="mail_only">Mail Only (IMAP/SMTP)</option>
                  <option value="calendar_only">Calendar Only (CalDAV)</option>
                  <option value="ics_feed">Read-Only .ics Subscription Feed</option>
                </select>
              </div>

              <div>
                <span className="mb-1 block font-medium text-slate-400">Account Color</span>
                <div className="flex h-9 items-center gap-1.5">
                  {ACCOUNT_COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-6 w-6 rounded-full transition ${
                        color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {PROVIDER_PRESETS[presetId]?.note && (
              <p className="rounded-lg bg-indigo-500/10 px-3 py-2 text-indigo-300">
                {PROVIDER_PRESETS[presetId].note}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="acc-name" className="mb-1 block font-medium text-slate-400">
                  Account Label
                </label>
                <input
                  id="acc-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Personal Fastmail"
                  className="h-9 w-full rounded-lg border px-3 outline-none focus:border-indigo-500"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>

              {mode !== 'ics_feed' && (
                <div>
                  <label htmlFor="acc-email" className="mb-1 block font-medium text-slate-400">
                    Email Address / Username
                  </label>
                  <input
                    id="acc-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="h-9 w-full rounded-lg border px-3 outline-none focus:border-indigo-500"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
              )}
            </div>

            {(mode === 'both' || mode === 'mail_only') && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
                <div className="md:col-span-2">
                  <label htmlFor="imap-host" className="mb-1 block font-medium text-slate-400">
                    IMAP Host
                  </label>
                  <input
                    id="imap-host"
                    type="text"
                    value={imapHost}
                    onChange={(e) => setImapHost(e.target.value)}
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
                <div>
                  <label htmlFor="imap-port" className="mb-1 block font-medium text-slate-400">
                    IMAP Port
                  </label>
                  <input
                    id="imap-port"
                    type="number"
                    value={imapPort}
                    onChange={(e) => setImapPort(Number(e.target.value))}
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
                <div>
                  <label htmlFor="smtp-host" className="mb-1 block font-medium text-slate-400">
                    SMTP Host
                  </label>
                  <input
                    id="smtp-host"
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
                <div>
                  <label htmlFor="smtp-port" className="mb-1 block font-medium text-slate-400">
                    SMTP Port
                  </label>
                  <input
                    id="smtp-port"
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value))}
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
                <div>
                  <label htmlFor="mail-pass" className="mb-1 block font-medium text-slate-400">
                    App Password
                  </label>
                  <input
                    id="mail-pass"
                    type="password"
                    value={mailPassword}
                    onChange={(e) => setMailPassword(e.target.value)}
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
              </div>
            )}

            {(mode === 'both' || mode === 'calendar_only') && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="md:col-span-2">
                  <label htmlFor="caldav-url" className="mb-1 block font-medium text-slate-400">
                    CalDAV Server URL
                  </label>
                  <input
                    id="caldav-url"
                    type="url"
                    value={caldavUrl}
                    onChange={(e) => setCaldavUrl(e.target.value)}
                    placeholder="https://caldav.icloud.com/"
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
                <div>
                  <label htmlFor="caldav-pass" className="mb-1 block font-medium text-slate-400">
                    CalDAV Password (optional separate)
                  </label>
                  <input
                    id="caldav-pass"
                    type="password"
                    value={caldavPassword}
                    onChange={(e) => setCaldavPassword(e.target.value)}
                    placeholder="Uses mail password if blank"
                    className="h-9 w-full rounded-lg border px-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
              </div>
            )}

            {mode === 'ics_feed' && (
              <div>
                <label htmlFor="ics-url" className="mb-1 block font-medium text-slate-400">
                  Public `.ics` Subscription URL
                </label>
                <div className="relative">
                  <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="ics-url"
                    type="url"
                    required
                    value={icsFeedUrl}
                    onChange={(e) => setIcsFeedUrl(e.target.value)}
                    placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                    className="h-9 w-full rounded-lg border pl-9 pr-3 outline-none"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                </div>
              </div>
            )}

            {testResult && (
              <div
                className={`flex items-center gap-2 rounded-lg px-3 py-2 ${
                  testResult.ok
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-rose-500/15 text-rose-400'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertCircle className="h-4 w-4" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTest()}
                className="rounded-lg border px-3.5 py-2 font-medium hover:border-indigo-500/50"
              >
                Test Connection
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Save &amp; Connect Account
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

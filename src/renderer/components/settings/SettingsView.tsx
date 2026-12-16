import React, { useEffect, useState } from 'react';
import { HelpCircle, Save, Shield } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

export function SettingsView(): React.ReactElement {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const pushToast = useAppStore((s) => s.pushToast);

  const [theme, setTheme] = useState(settings.theme);
  const [density, setDensity] = useState(settings.density);
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(settings.syncIntervalMinutes);
  const [syncWindowDays, setSyncWindowDays] = useState(settings.syncWindowDays);
  const [syncMaxMessagesPerFolder, setSyncMaxMessagesPerFolder] = useState(
    settings.syncMaxMessagesPerFolder
  );
  const [closeToTray, setCloseToTray] = useState(settings.closeToTray);
  const [blockRemoteImagesByDefault, setBlockRemoteImagesByDefault] = useState(
    settings.blockRemoteImagesByDefault
  );
  const [googleClientId, setGoogleClientId] = useState(settings.googleClientId);
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [microsoftClientId, setMicrosoftClientId] = useState(settings.microsoftClientId);
  const [microsoftTenant, setMicrosoftTenant] = useState(settings.microsoftTenant);
  const [showOAuthGuide, setShowOAuthGuide] = useState(false);

  useEffect(() => {
    setTheme(settings.theme);
    setDensity(settings.density);
    setSyncIntervalMinutes(settings.syncIntervalMinutes);
    setSyncWindowDays(settings.syncWindowDays);
    setSyncMaxMessagesPerFolder(settings.syncMaxMessagesPerFolder);
    setCloseToTray(settings.closeToTray);
    setBlockRemoteImagesByDefault(settings.blockRemoteImagesByDefault);
    setGoogleClientId(settings.googleClientId);
    setMicrosoftClientId(settings.microsoftClientId);
    setMicrosoftTenant(settings.microsoftTenant);
  }, [settings]);

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    await updateSettings({
      theme,
      density,
      syncIntervalMinutes: Number(syncIntervalMinutes),
      syncWindowDays: Number(syncWindowDays),
      syncMaxMessagesPerFolder: Number(syncMaxMessagesPerFolder),
      closeToTray,
      blockRemoteImagesByDefault,
      googleClientId: googleClientId.trim(),
      googleClientSecret: googleClientSecret.trim() ? googleClientSecret.trim() : undefined,
      microsoftClientId: microsoftClientId.trim(),
      microsoftTenant: microsoftTenant.trim() || 'common'
    });
    setGoogleClientSecret('');
    pushToast({ tone: 'success', title: 'Settings saved' });
  };

  return (
    <div className="flex-1 overflow-y-auto p-6" style={{ backgroundColor: 'var(--bg-app)' }}>
      <form onSubmit={(e) => void handleSave(e)} className="mx-auto max-w-3xl space-y-6 text-xs">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">Settings</h1>
            <p className="text-slate-400">
              Appearance, privacy defaults, Windows tray behavior, sync bounds, and OAuth apps.
            </p>
          </div>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </div>

        {/* Appearance & Desktop Behavior */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <h2 className="text-sm font-semibold">Appearance &amp; Desktop Lifecycle</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-theme" className="mb-1 block font-medium text-slate-400">
                Theme
              </label>
              <select
                id="set-theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value="dark">Dark Slate</option>
                <option value="light">Clean Light</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-density" className="mb-1 block font-medium text-slate-400">
                List Density
              </label>
              <select
                id="set-density"
                value={density}
                onChange={(e) => setDensity(e.target.value as 'comfortable' | 'compact')}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl border p-3">
            <div>
              <div className="font-medium">Minimize to Windows system tray on close</div>
              <div className="text-slate-400">
                Keeps background sync and native meeting reminder notifications running.
              </div>
            </div>
            <input
              type="checkbox"
              checked={closeToTray}
              onChange={(e) => setCloseToTray(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border p-3">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-emerald-400" />
              <div>
                <div className="font-medium">Block remote images &amp; tracking pixels by default</div>
                <div className="text-slate-400">
                  You can still load images per thread or permanently trust specific senders.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={blockRemoteImagesByDefault}
              onChange={(e) => setBlockRemoteImagesByDefault(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>
        </section>

        {/* Sync Window & Performance */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <h2 className="text-sm font-semibold">Sync &amp; Local Cache Bounds</h2>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="set-interval" className="mb-1 block font-medium text-slate-400">
                Sync Interval (min)
              </label>
              <input
                id="set-interval"
                type="number"
                min={1}
                max={60}
                value={syncIntervalMinutes}
                onChange={(e) => setSyncIntervalMinutes(Number(e.target.value))}
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="set-days" className="mb-1 block font-medium text-slate-400">
                Initial Sync Window (days)
              </label>
              <input
                id="set-days"
                type="number"
                min={7}
                max={365}
                value={syncWindowDays}
                onChange={(e) => setSyncWindowDays(Number(e.target.value))}
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="set-max" className="mb-1 block font-medium text-slate-400">
                Max Messages / Folder
              </label>
              <input
                id="set-max"
                type="number"
                min={50}
                max={1000}
                value={syncMaxMessagesPerFolder}
                onChange={(e) => setSyncMaxMessagesPerFolder(Number(e.target.value))}
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          </div>
        </section>

        {/* OAuth Client Configuration */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Google &amp; Microsoft OAuth 2.0 Credentials</h2>
            <button
              type="button"
              onClick={() => setShowOAuthGuide((v) => !v)}
              className="flex items-center gap-1 text-indigo-400 hover:underline"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {showOAuthGuide ? 'Hide setup guide' : 'Setup guide'}
            </button>
          </div>

          {showOAuthGuide && (
            <div className="space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3.5 text-slate-300">
              <p>
                <strong>Google Cloud:</strong> Create an <em>OAuth 2.0 Client ID (Desktop app)</em>,
                enable <em>Gmail API</em> and <em>Google Calendar API</em>, and paste both Client ID
                and Client Secret below (encrypted locally via DPAPI). Note: Unverified Google
                &ldquo;Testing&rdquo; apps expire refresh tokens after 7 days—Meridian will prompt
                one-click re-auth automatically.
              </p>
              <p>
                <strong>Microsoft Azure / Entra ID:</strong> Register a <em>Mobile &amp; Desktop</em>{' '}
                app with redirect URI <code>http://127.0.0.1</code> and delegated permissions{' '}
                <code>Mail.ReadWrite</code>, <code>Mail.Send</code>,{' '}
                <code>Calendars.ReadWrite</code>, <code>offline_access</code>.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="google-cid" className="mb-1 block font-medium text-slate-400">
                Google OAuth Client ID
              </label>
              <input
                id="google-cid"
                type="text"
                value={googleClientId}
                onChange={(e) => setGoogleClientId(e.target.value)}
                placeholder="xxxx.apps.googleusercontent.com"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>

            <div>
              <label htmlFor="google-csec" className="mb-1 block font-medium text-slate-400">
                Google Client Secret {settings.googleClientSecretConfigured && '(Saved Encrypted)'}
              </label>
              <input
                id="google-csec"
                type="password"
                value={googleClientSecret}
                onChange={(e) => setGoogleClientSecret(e.target.value)}
                placeholder={
                  settings.googleClientSecretConfigured ? '•••••••• (leave blank to keep)' : 'GOCSPX-...'
                }
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>

            <div>
              <label htmlFor="ms-cid" className="mb-1 block font-medium text-slate-400">
                Microsoft Azure AD Client ID
              </label>
              <input
                id="ms-cid"
                type="text"
                value={microsoftClientId}
                onChange={(e) => setMicrosoftClientId(e.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>

            <div>
              <label htmlFor="ms-tenant" className="mb-1 block font-medium text-slate-400">
                Microsoft Tenant / Authority
              </label>
              <select
                id="ms-tenant"
                value={microsoftTenant}
                onChange={(e) => setMicrosoftTenant(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value="common">common (Personal + Work/School)</option>
                <option value="consumers">consumers (Personal Outlook.com only)</option>
                <option value="organizations">organizations (Work/School M365 only)</option>
              </select>
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}

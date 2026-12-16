import React, { useEffect, useState } from 'react';
import { HelpCircle, Play, Plus, Save, Shield, Sparkles, Trash2 } from 'lucide-react';
import type { AiProvider, MailRule, MailRuleMatchField } from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

export function SettingsView(): React.ReactElement {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const refreshThreads = useAppStore((s) => s.refreshThreads);
  const pushToast = useAppStore((s) => s.pushToast);

  const [theme, setTheme] = useState(settings.theme);
  const [density, setDensity] = useState(settings.density);
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(settings.syncIntervalMinutes);
  const [syncWindowDays, setSyncWindowDays] = useState(settings.syncWindowDays);
  const [syncMaxMessagesPerFolder, setSyncMaxMessagesPerFolder] = useState(
    settings.syncMaxMessagesPerFolder
  );
  const [closeToTray, setCloseToTray] = useState(settings.closeToTray);
  const [startWithWindows, setStartWithWindows] = useState(Boolean(settings.startWithWindows));
  const [undoSendSeconds, setUndoSendSeconds] = useState(settings.undoSendSeconds ?? 10);
  const [blockRemoteImagesByDefault, setBlockRemoteImagesByDefault] = useState(
    settings.blockRemoteImagesByDefault
  );
  const [googleClientId, setGoogleClientId] = useState(settings.googleClientId);
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [microsoftClientId, setMicrosoftClientId] = useState(settings.microsoftClientId);
  const [microsoftTenant, setMicrosoftTenant] = useState(settings.microsoftTenant);
  const [customMsTenant, setCustomMsTenant] = useState('');
  const [aiProvider, setAiProvider] = useState<AiProvider>(settings.aiProvider ?? 'local');
  const [aiModel, setAiModel] = useState(settings.aiModel ?? 'gemini-2.5-flash');
  const [aiBaseUrl, setAiBaseUrl] = useState(settings.aiBaseUrl ?? '');
  const [aiApiKey, setAiApiKey] = useState('');
  const [showOAuthGuide, setShowOAuthGuide] = useState(false);

  // Inbox Rules state
  const [rules, setRules] = useState<MailRule[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleField, setRuleField] = useState<MailRuleMatchField>('from_email');
  const [ruleValue, setRuleValue] = useState('');
  const [ruleActionArchive, setRuleActionArchive] = useState(true);
  const [ruleActionStar, setRuleActionStar] = useState(false);
  const [ruleActionRead, setRuleActionRead] = useState(false);

  useEffect(() => {
    setTheme(settings.theme);
    setDensity(settings.density);
    setSyncIntervalMinutes(settings.syncIntervalMinutes);
    setSyncWindowDays(settings.syncWindowDays);
    setSyncMaxMessagesPerFolder(settings.syncMaxMessagesPerFolder);
    setCloseToTray(settings.closeToTray);
    setStartWithWindows(Boolean(settings.startWithWindows));
    setUndoSendSeconds(settings.undoSendSeconds ?? 10);
    setBlockRemoteImagesByDefault(settings.blockRemoteImagesByDefault);
    setGoogleClientId(settings.googleClientId);
    setMicrosoftClientId(settings.microsoftClientId);
    const knownTenants = ['common', 'consumers', 'organizations'];
    if (knownTenants.includes(settings.microsoftTenant)) {
      setMicrosoftTenant(settings.microsoftTenant);
      setCustomMsTenant('');
    } else {
      setMicrosoftTenant('custom');
      setCustomMsTenant(settings.microsoftTenant);
    }
    setAiProvider(settings.aiProvider ?? 'local');
    setAiModel(settings.aiModel ?? 'gemini-2.5-flash');
    setAiBaseUrl(settings.aiBaseUrl ?? '');
  }, [settings]);

  useEffect(() => {
    void window.meridian?.listRules?.().then((list) => {
      if (list) setRules(list);
    });
  }, []);

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const effectiveTenant =
      microsoftTenant === 'custom' ? customMsTenant.trim() || 'common' : microsoftTenant;

    await updateSettings({
      theme,
      density,
      syncIntervalMinutes: Number(syncIntervalMinutes),
      syncWindowDays: Number(syncWindowDays),
      syncMaxMessagesPerFolder: Number(syncMaxMessagesPerFolder),
      closeToTray,
      startWithWindows,
      undoSendSeconds: Number(undoSendSeconds),
      blockRemoteImagesByDefault,
      googleClientId: googleClientId.trim(),
      googleClientSecret: googleClientSecret.trim() ? googleClientSecret.trim() : undefined,
      microsoftClientId: microsoftClientId.trim(),
      microsoftTenant: effectiveTenant,
      aiProvider,
      aiModel: aiModel.trim(),
      aiBaseUrl: aiBaseUrl.trim(),
      aiApiKey: aiApiKey.trim() ? aiApiKey.trim() : undefined
    });
    setGoogleClientSecret('');
    setAiApiKey('');
    pushToast({ tone: 'success', title: 'Settings saved' });
  };

  const handleAddRule = async (): Promise<void> => {
    if (!ruleValue.trim() || !window.meridian?.saveRule) return;
    const saved = await window.meridian.saveRule({
      name: ruleName.trim() || `Match ${ruleValue.trim()}`,
      enabled: true,
      matchField: ruleField,
      matchValue: ruleValue.trim(),
      actions: {
        isArchived: ruleActionArchive ? true : undefined,
        isStarred: ruleActionStar ? true : undefined,
        isRead: ruleActionRead ? true : undefined
      }
    });
    setRules((prev) => [...prev, saved]);
    setRuleName('');
    setRuleValue('');
    pushToast({ tone: 'success', title: `Rule "${saved.name}" created` });
  };

  const handleRunRules = async (): Promise<void> => {
    if (!window.meridian?.runRulesOnInbox) return;
    const res = await window.meridian.runRulesOnInbox();
    await refreshThreads();
    pushToast({ tone: 'info', title: `Rules applied to ${res.affected} thread(s)` });
  };

  return (
    <div className="flex-1 overflow-y-auto p-6" style={{ backgroundColor: 'var(--bg-app)' }}>
      <form onSubmit={(e) => void handleSave(e)} className="mx-auto max-w-3xl space-y-6 text-xs">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">Settings &amp; Automation</h1>
            <p className="text-slate-400">
              Appearance, Windows lifecycle, Undo Send, AI Assistant, Inbox Rules, and OAuth apps.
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
          <div className="grid grid-cols-3 gap-4">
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
            <div>
              <label htmlFor="set-undo-send" className="mb-1 block font-medium text-slate-400">
                Undo Send Delay (sec)
              </label>
              <select
                id="set-undo-send"
                value={undoSendSeconds}
                onChange={(e) => setUndoSendSeconds(Number(e.target.value))}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value={0}>Instant (No delay)</option>
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds (Recommended)</option>
                <option value={20}>20 seconds</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl border p-3">
            <div>
              <div className="font-medium">Minimize to Windows system tray on close</div>
              <div className="text-slate-400">
                Keeps IMAP IDLE push sync, scheduled sends, and meeting reminders running.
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
            <div>
              <div className="font-medium">Start Meridian automatically with Windows</div>
              <div className="text-slate-400">
                Launches cleanly at Windows login so you never miss a calendar alert.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Start with Windows"
              checked={startWithWindows}
              onChange={(e) => setStartWithWindows(e.target.checked)}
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

        {/* AI Assistant Configuration */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold">AI Thread Summaries, Drafts &amp; Meeting Briefs</h2>
          </div>
          <p className="text-slate-400">
            Works offline immediately using Meridian&apos;s local extractive engine, or plug in your own encrypted Gemini / OpenAI-compatible API key.
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label htmlFor="ai-provider" className="mb-1 block font-medium text-slate-400">
                AI Provider
              </label>
              <select
                id="ai-provider"
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as AiProvider)}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value="local">Built-in Offline Local Assistant ($0)</option>
                <option value="gemini">Google Gemini API (BYO Key)</option>
                <option value="openai">OpenAI / Compatible API (BYO Key)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-model" className="mb-1 block font-medium text-slate-400">
                Model Name
              </label>
              <input
                id="ai-model"
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder={aiProvider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="ai-key" className="mb-1 block font-medium text-slate-400">
                API Key {settings.aiApiKeyConfigured && '(Saved Encrypted)'}
              </label>
              <input
                id="ai-key"
                type="password"
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder={settings.aiApiKeyConfigured ? '•••••••• (leave blank to keep)' : 'Optional API key'}
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          </div>
          {aiProvider === 'openai' && (
            <div>
              <label htmlFor="ai-base-url" className="mb-1 block font-medium text-slate-400">
                Custom Base URL (optional, e.g. Ollama http://localhost:11434/v1)
              </label>
              <input
                id="ai-base-url"
                type="url"
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          )}
        </section>

        {/* Inbox Automation Rules */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Inbox Automation Rules</h2>
              <p className="text-slate-400">
                Automatically archive, star, or mark read matching messages on every sync.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRunRules()}
              className="flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium hover:border-indigo-500/50"
            >
              <Play className="h-3.5 w-3.5 text-emerald-400" />
              Run Rules Now
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
            <input
              type="text"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule name (e.g. Receipts)"
              className="h-9 rounded-lg border px-3"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
            <select
              aria-label="Rule match field"
              value={ruleField}
              onChange={(e) => setRuleField(e.target.value as MailRuleMatchField)}
              className="h-9 rounded-lg border px-2.5"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <option value="from_email">From email contains</option>
              <option value="from_domain">Sender domain is</option>
              <option value="subject">Subject contains</option>
              <option value="from_name">Sender name contains</option>
            </select>
            <input
              type="text"
              aria-label="Rule match value"
              value={ruleValue}
              onChange={(e) => setRuleValue(e.target.value)}
              placeholder="e.g. @stripe.com"
              className="h-9 rounded-lg border px-3"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
            <button
              type="button"
              onClick={() => void handleAddRule()}
              className="flex h-9 items-center justify-center gap-1 rounded-lg bg-indigo-600/20 font-semibold text-indigo-400 hover:bg-indigo-600 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Rule
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={ruleActionArchive}
                onChange={(e) => setRuleActionArchive(e.target.checked)}
                className="accent-indigo-600"
              />
              Auto-archive
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={ruleActionStar}
                onChange={(e) => setRuleActionStar(e.target.checked)}
                className="accent-indigo-600"
              />
              Auto-star
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={ruleActionRead}
                onChange={(e) => setRuleActionRead(e.target.checked)}
                className="accent-indigo-600"
              />
              Mark as read
            </label>
          </div>

          {rules.length > 0 && (
            <div className="divide-y rounded-xl border">
              {rules.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <span className="font-semibold">{r.name}</span>
                    <span className="ml-2 text-slate-400">
                      when {r.matchField.replace('_', ' ')} matches &ldquo;{r.matchValue}&rdquo;
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete rule ${r.name}`}
                    onClick={async () => {
                      await window.meridian?.deleteRule?.(r.id);
                      setRules((prev) => prev.filter((item) => item.id !== r.id));
                    }}
                    className="rounded p-1 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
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
                and Client Secret below (encrypted locally via DPAPI).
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
                <option value="custom">Custom Single Tenant ID...</option>
              </select>
              {microsoftTenant === 'custom' && (
                <input
                  type="text"
                  aria-label="Custom Microsoft Tenant ID"
                  value={customMsTenant}
                  onChange={(e) => setCustomMsTenant(e.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="mt-2 h-9 w-full rounded-lg border px-3"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              )}
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}

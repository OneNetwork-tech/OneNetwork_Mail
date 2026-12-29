import React, { useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Download,
  FileText,
  HelpCircle,
  Lock,
  PenTool,
  Plane,
  Play,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  AiProvider,
  MailRule,
  MailRuleCondition,
  MailRuleMatchField,
  MailRuleMatchMode,
  MailRuleOperator,
  MobileCompanionStatus
} from '../../../shared/types';
import { useAppStore } from '../../store/appStore';

function toLocalDateTimeValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function SettingsView(): React.ReactElement {
  const settings = useAppStore((s) => s.settings);
  const accounts = useAppStore((s) => s.accounts);
  const labels = useAppStore((s) => s.labels);
  const signatures = useAppStore((s) => s.signatures);
  const templates = useAppStore((s) => s.templates);
  const oooConfigs = useAppStore((s) => s.oooConfigs);
  const appVersion = useAppStore((s) => s.appVersion);
  const lastUpdateCheck = useAppStore((s) => s.lastUpdateCheck);
  const saveSignature = useAppStore((s) => s.saveSignature);
  const deleteSignature = useAppStore((s) => s.deleteSignature);
  const saveTemplate = useAppStore((s) => s.saveTemplate);
  const deleteTemplate = useAppStore((s) => s.deleteTemplate);
  const saveOooConfig = useAppStore((s) => s.saveOooConfig);
  const setAppLockPin = useAppStore((s) => s.setAppLockPin);
  const disableAppLockPin = useAppStore((s) => s.disableAppLockPin);
  const lockApp = useAppStore((s) => s.lockApp);
  const checkForUpdates = useAppStore((s) => s.checkForUpdates);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const refreshThreads = useAppStore((s) => s.refreshThreads);
  const pushToast = useAppStore((s) => s.pushToast);

  // Signatures & Slash Templates state
  const mailAccounts = accounts.filter((a) => a.capabilities.mail);
  const [sigAccountId, setSigAccountId] = useState(mailAccounts[0]?.id ?? '');
  const [sigName, setSigName] = useState('');
  const [sigHtml, setSigHtml] = useState('');
  const [sigDefault, setSigDefault] = useState(true);

  const [tplName, setTplName] = useState('');
  const [tplShortcut, setTplShortcut] = useState('');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('');

  const [theme, setTheme] = useState(settings.theme);
  const [density, setDensity] = useState(settings.density);
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(settings.syncIntervalMinutes);
  const [syncWindowDays, setSyncWindowDays] = useState(settings.syncWindowDays);
  const [syncMaxMessagesPerFolder, setSyncMaxMessagesPerFolder] = useState(
    settings.syncMaxMessagesPerFolder
  );
  const [closeToTray, setCloseToTray] = useState(settings.closeToTray);
  const [startWithWindows, setStartWithWindows] = useState(Boolean(settings.startWithWindows));
  const [openBriefingOnStartup, setOpenBriefingOnStartup] = useState(
    Boolean(settings.openBriefingOnStartup)
  );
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

  // Compound Inbox Rules state
  const [rules, setRules] = useState<MailRule[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleMatchMode, setRuleMatchMode] = useState<MailRuleMatchMode>('all');
  const [ruleConditions, setRuleConditions] = useState<MailRuleCondition[]>([
    { field: 'from_email', operator: 'contains', value: '' }
  ]);
  const [ruleActionArchive, setRuleActionArchive] = useState(true);
  const [ruleActionStar, setRuleActionStar] = useState(false);
  const [ruleActionRead, setRuleActionRead] = useState(false);
  const [ruleApplyLabelId, setRuleApplyLabelId] = useState('');

  // Out-of-Office Auto-Responder state
  const [oooAccountId, setOooAccountId] = useState(mailAccounts[0]?.id ?? '');
  const [oooEnabled, setOooEnabled] = useState(false);
  const [oooStartStr, setOooStartStr] = useState(() => toLocalDateTimeValue());
  const [oooEndStr, setOooEndStr] = useState(() =>
    toLocalDateTimeValue(new Date(Date.now() + 3 * 86_400_000).toISOString())
  );
  const [oooSubject, setOooSubject] = useState('Out of Office');
  const [oooBody, setOooBody] = useState('');
  const [oooInternalOnly, setOooInternalOnly] = useState(false);
  const [oooStatusNote, setOooStatusNote] = useState<string | null>(null);

  // App Lock, Backup & Updates state (Milestone 4)
  const [newLockPin, setNewLockPin] = useState('');
  const [disableLockPinInput, setDisableLockPinInput] = useState('');
  const [lockIdleMinutes, setLockIdleMinutes] = useState(settings.appLockIdleMinutes ?? 15);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [updateFeedUrl, setUpdateFeedUrl] = useState(settings.updateFeedUrl ?? '');
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  // Mobile Companion Server (Android & iPhone)
  const [companionStatus, setCompanionStatus] = useState<MobileCompanionStatus>({
    running: false,
    port: settings.mobileCompanionPort ?? 3847,
    urls: [],
    primaryUrl: null,
    token: null
  });
  const [companionPortInput, setCompanionPortInput] = useState(settings.mobileCompanionPort ?? 3847);
  const [companionBusy, setCompanionBusy] = useState(false);
  const [companionError, setCompanionError] = useState<string | null>(null);

  useEffect(() => {
    setTheme(settings.theme);
    setDensity(settings.density);
    setSyncIntervalMinutes(settings.syncIntervalMinutes);
    setSyncWindowDays(settings.syncWindowDays);
    setSyncMaxMessagesPerFolder(settings.syncMaxMessagesPerFolder);
    setCloseToTray(settings.closeToTray);
    setStartWithWindows(Boolean(settings.startWithWindows));
    setOpenBriefingOnStartup(Boolean(settings.openBriefingOnStartup));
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
    setLockIdleMinutes(settings.appLockIdleMinutes ?? 15);
    setUpdateFeedUrl(settings.updateFeedUrl ?? '');
  }, [settings]);

  useEffect(() => {
    const targetId = oooAccountId || mailAccounts[0]?.id || '';
    if (!targetId) return;
    if (!oooAccountId) setOooAccountId(targetId);
    const existing = oooConfigs.find((c) => c.accountId === targetId);
    if (existing) {
      setOooEnabled(existing.enabled);
      setOooStartStr(toLocalDateTimeValue(existing.startAt));
      setOooEndStr(toLocalDateTimeValue(existing.endAt));
      setOooSubject(existing.subject);
      setOooBody(existing.bodyText);
      setOooInternalOnly(existing.internalOnly);
    } else {
      setOooEnabled(false);
      setOooSubject('Out of Office');
      setOooBody('');
      setOooInternalOnly(false);
    }
  }, [oooAccountId, oooConfigs, mailAccounts.length]);

  useEffect(() => {
    void window.meridian?.listRules?.().then((list) => {
      if (list) setRules(list);
    });
    void window.meridian?.getCompanionStatus?.().then((st) => {
      if (st) {
        setCompanionStatus(st);
        setCompanionPortInput(st.port);
      }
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
      openBriefingOnStartup,
      undoSendSeconds: Number(undoSendSeconds),
      blockRemoteImagesByDefault,
      googleClientId: googleClientId.trim(),
      googleClientSecret: googleClientSecret.trim() ? googleClientSecret.trim() : undefined,
      microsoftClientId: microsoftClientId.trim(),
      microsoftTenant: effectiveTenant,
      aiProvider,
      aiModel: aiModel.trim(),
      aiBaseUrl: aiBaseUrl.trim(),
      aiApiKey: aiApiKey.trim() ? aiApiKey.trim() : undefined,
      appLockIdleMinutes: Number(lockIdleMinutes),
      updateFeedUrl: updateFeedUrl.trim()
    });
    setGoogleClientSecret('');
    setAiApiKey('');
    pushToast({ tone: 'success', title: 'Settings saved' });
  };

  const updateCondition = (idx: number, patch: Partial<MailRuleCondition>): void => {
    setRuleConditions((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        const next = { ...c, ...patch };
        if (patch.field === 'has_attachment' && !next.value) {
          next.value = 'true';
          next.operator = 'equals';
        }
        return next;
      })
    );
  };

  const handleAddRule = async (): Promise<void> => {
    if (!window.meridian?.saveRule) return;
    const validConditions = ruleConditions
      .map((c) => ({
        field: c.field,
        operator: c.operator,
        value: c.field === 'has_attachment' ? c.value || 'true' : c.value.trim()
      }))
      .filter((c) => c.value.length > 0);
    if (validConditions.length === 0) return;

    const primary = validConditions[0];
    const saved = await window.meridian.saveRule({
      name: ruleName.trim() || `Match ${primary.value}`,
      enabled: true,
      matchField: primary.field,
      matchValue: primary.value,
      matchMode: ruleMatchMode,
      conditions: validConditions,
      actions: {
        isArchived: ruleActionArchive ? true : undefined,
        isStarred: ruleActionStar ? true : undefined,
        isRead: ruleActionRead ? true : undefined,
        applyLabelId: ruleApplyLabelId || undefined
      }
    });
    setRules((prev) => [...prev, saved]);
    setRuleName('');
    setRuleMatchMode('all');
    setRuleConditions([{ field: 'from_email', operator: 'contains', value: '' }]);
    setRuleApplyLabelId('');
    pushToast({ tone: 'success', title: `Rule "${saved.name}" created` });
  };

  const handleSaveOoo = async (): Promise<void> => {
    const targetId = oooAccountId || mailAccounts[0]?.id;
    if (!targetId) return;
    const startDate = new Date(oooStartStr);
    const endDate = new Date(oooEndStr);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      setOooStatusNote('End date/time must be after start date/time.');
      return;
    }
    const res = await saveOooConfig({
      accountId: targetId,
      enabled: oooEnabled,
      startAt: startDate.toISOString(),
      endAt: endDate.toISOString(),
      subject: oooSubject.trim() || 'Out of Office',
      bodyText: oooBody,
      internalOnly: oooInternalOnly
    });
    if (res) {
      setOooStatusNote(
        res.syncedRemote
          ? 'Synced natively to your mail server.'
          : res.remoteNote || 'Saved for local desktop auto-responder.'
      );
    }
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
              Appearance, desktop lifecycle, Undo Send, AI Assistant, Inbox Rules, and OAuth apps.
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
              <div className="font-medium">Minimize to system tray on close</div>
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
              <div className="font-medium">Start OneNetwork Mail automatically at login</div>
              <div className="text-slate-400">
                Launches cleanly at login on Windows, macOS, and Ubuntu so you never miss a calendar alert.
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
            <div>
              <div className="font-medium">Open Daily Briefing on startup</div>
              <div className="text-slate-400">
                Start each morning on your proactive schedule, VIP inbox, follow-ups, and tasks summary.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Open Daily Briefing on startup"
              checked={openBriefingOnStartup}
              onChange={(e) => setOpenBriefingOnStartup(e.target.checked)}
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
            Works offline immediately using OneNetwork Mail&apos;s local extractive engine, or plug in your own encrypted Gemini / OpenAI-compatible API key.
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

        {/* Compound Inbox Automation Rules */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Inbox Automation Rules (AND / OR)</h2>
              <p className="text-slate-400">
                Combine multiple conditions to automatically archive, star, mark read, or label incoming mail.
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

          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <input
              type="text"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule name (e.g. Receipts)"
              className="h-9 rounded-lg border px-3"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
            <select
              aria-label="Rule match mode"
              value={ruleMatchMode}
              onChange={(e) => setRuleMatchMode(e.target.value as MailRuleMatchMode)}
              className="h-9 rounded-lg border px-2.5"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <option value="all">Match ALL conditions (AND)</option>
              <option value="any">Match ANY condition (OR)</option>
            </select>
            <button
              type="button"
              onClick={() =>
                setRuleConditions((prev) => [
                  ...prev,
                  { field: 'subject', operator: 'contains', value: '' }
                ])
              }
              className="flex h-9 items-center justify-center gap-1 rounded-lg border font-medium text-slate-300 hover:border-indigo-500/50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Condition
            </button>
          </div>

          <div className="space-y-2">
            {ruleConditions.map((cond, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 md:grid-cols-12">
                <select
                  aria-label={idx === 0 ? 'Rule match field' : `Rule condition ${idx + 1} field`}
                  value={cond.field}
                  onChange={(e) =>
                    updateCondition(idx, { field: e.target.value as MailRuleMatchField })
                  }
                  className="h-9 rounded-lg border px-2.5 md:col-span-4"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                >
                  <option value="from_email">From email</option>
                  <option value="from_domain">Sender domain</option>
                  <option value="subject">Subject</option>
                  <option value="from_name">Sender name</option>
                  <option value="has_attachment">Has attachment</option>
                  <option value="account_id">Account</option>
                </select>
                <select
                  aria-label={`Rule condition ${idx + 1} operator`}
                  value={cond.operator}
                  onChange={(e) =>
                    updateCondition(idx, { operator: e.target.value as MailRuleOperator })
                  }
                  className="h-9 rounded-lg border px-2 md:col-span-3"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                >
                  <option value="contains">contains</option>
                  <option value="equals">equals</option>
                  <option value="not_contains">does not contain</option>
                </select>
                {cond.field === 'has_attachment' ? (
                  <select
                    aria-label={idx === 0 ? 'Rule match value' : `Rule condition ${idx + 1} value`}
                    value={cond.value || 'true'}
                    onChange={(e) => updateCondition(idx, { value: e.target.value })}
                    className="h-9 rounded-lg border px-2.5 md:col-span-4"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  >
                    <option value="true">Yes (has attachment)</option>
                    <option value="false">No attachment</option>
                  </select>
                ) : cond.field === 'account_id' ? (
                  <select
                    aria-label={idx === 0 ? 'Rule match value' : `Rule condition ${idx + 1} value`}
                    value={cond.value}
                    onChange={(e) => updateCondition(idx, { value: e.target.value })}
                    className="h-9 rounded-lg border px-2.5 md:col-span-4"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  >
                    <option value="">Select account...</option>
                    {mailAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.email})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    aria-label={idx === 0 ? 'Rule match value' : `Rule condition ${idx + 1} value`}
                    value={cond.value}
                    onChange={(e) => updateCondition(idx, { value: e.target.value })}
                    placeholder="e.g. @stripe.com"
                    className="h-9 rounded-lg border px-3 md:col-span-4"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  />
                )}
                <div className="flex items-center justify-end md:col-span-1">
                  {ruleConditions.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove condition ${idx + 1}`}
                      onClick={() =>
                        setRuleConditions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1.5 text-slate-400 hover:text-rose-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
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
              <select
                aria-label="Rule apply label"
                value={ruleApplyLabelId}
                onChange={(e) => setRuleApplyLabelId(e.target.value)}
                className="h-8 rounded-lg border px-2 text-xs"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <option value="">No label</option>
                {labels.map((lbl) => (
                  <option key={lbl.id} value={lbl.id}>
                    Label: {lbl.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleAddRule()}
              className="flex h-9 items-center justify-center gap-1 rounded-lg bg-indigo-600/20 px-4 font-semibold text-indigo-400 hover:bg-indigo-600 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Rule
            </button>
          </div>

          {rules.length > 0 && (
            <div className="divide-y rounded-xl border">
              {rules.map((r) => {
                const conds = r.conditions?.length
                  ? r.conditions
                  : [{ field: r.matchField, operator: 'contains' as const, value: r.matchValue }];
                const lblName = r.actions.applyLabelId
                  ? labels.find((l) => l.id === r.actions.applyLabelId)?.name
                  : null;
                return (
                  <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-semibold">{r.name}</span>
                      <span className="ml-2 rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                        {r.matchMode === 'any' ? 'OR' : 'AND'}
                      </span>
                      <span className="ml-2 text-slate-400">
                        {conds
                          .map((c) => `${c.field.replace('_', ' ')} ${c.operator.replace('_', ' ')} "${c.value}"`)
                          .join(r.matchMode === 'any' ? ' OR ' : ' AND ')}
                      </span>
                      {lblName && (
                        <span className="ml-2 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                          + {lblName}
                        </span>
                      )}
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
                );
              })}
            </div>
          )}
        </section>

        {/* Per-Account Out-of-Office Auto-Responders */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          {(() => {
            const activeOoo = oooConfigs.find(
              (c) => c.accountId === (oooAccountId || mailAccounts[0]?.id)
            );
            const badgeText =
              activeOoo?.enabled && activeOoo.remoteSyncedAt
                ? 'Server-synced'
                : !activeOoo?.enabled && activeOoo?.remoteSyncedAt
                  ? 'Server OOO still active'
                  : activeOoo?.enabled
                    ? 'Desktop active'
                    : 'Disabled';
            const badgeTone =
              activeOoo?.enabled && activeOoo.remoteSyncedAt
                ? 'bg-emerald-500/15 text-emerald-300'
                : !activeOoo?.enabled && activeOoo?.remoteSyncedAt
                  ? 'bg-amber-500/20 text-amber-300'
                  : activeOoo?.enabled
                    ? 'bg-indigo-500/15 text-indigo-300'
                    : 'bg-slate-500/15 text-slate-400';
            return (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Plane className="h-4 w-4 text-emerald-400" />
                  <div>
                    <h2 className="text-sm font-semibold">Out-of-Office Auto-Responders</h2>
                    <p className="text-slate-400">
                      Loop-safe auto-replies per account (syncs natively to Gmail/Microsoft servers when authorized, or runs locally).
                    </p>
                  </div>
                </div>
                <span
                  data-testid="ooo-status-badge"
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeTone}`}
                >
                  {badgeText}
                </span>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="ooo-account" className="mb-1 block font-medium text-slate-400">
                OOO Account
              </label>
              <select
                id="ooo-account"
                aria-label="OOO account"
                value={oooAccountId || mailAccounts[0]?.id || ''}
                onChange={(e) => {
                  setOooAccountId(e.target.value);
                  setOooStatusNote(null);
                }}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                {mailAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  aria-label="Enable Out-of-Office"
                  checked={oooEnabled}
                  onChange={(e) => setOooEnabled(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>Enable Out-of-Office automatic replies</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="ooo-start" className="mb-1 block font-medium text-slate-400">
                Starts
              </label>
              <input
                id="ooo-start"
                type="datetime-local"
                value={oooStartStr}
                onChange={(e) => setOooStartStr(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="ooo-end" className="mb-1 block font-medium text-slate-400">
                Ends
              </label>
              <input
                id="ooo-end"
                type="datetime-local"
                value={oooEndStr}
                onChange={(e) => setOooEndStr(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="ooo-subject" className="mb-1 block font-medium text-slate-400">
              OOO Subject
            </label>
            <input
              id="ooo-subject"
              aria-label="OOO subject"
              type="text"
              value={oooSubject}
              onChange={(e) => setOooSubject(e.target.value)}
              placeholder="Out of Office"
              className="h-9 w-full rounded-lg border px-3"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          <div>
            <label htmlFor="ooo-body" className="mb-1 block font-medium text-slate-400">
              OOO Message
            </label>
            <textarea
              id="ooo-body"
              aria-label="OOO message"
              rows={3}
              value={oooBody}
              onChange={(e) => setOooBody(e.target.value)}
              placeholder="Thanks for your email. I am currently out of office with limited access..."
              className="w-full rounded-lg border p-2.5"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label="Same-domain colleagues only"
                checked={oooInternalOnly}
                onChange={(e) => setOooInternalOnly(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Only reply to same-domain colleagues</span>
            </label>
            <button
              type="button"
              onClick={() => void handleSaveOoo()}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save Out-of-Office
            </button>
          </div>

          {oooStatusNote && (
            <div className="rounded-lg bg-indigo-500/10 px-3 py-2 text-indigo-300">
              {oooStatusNote}
            </div>
          )}
        </section>

        {/* Email Signatures */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center gap-2">
            <PenTool className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold">Email Signatures</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="sig-account" className="mb-1 block font-medium text-slate-400">
                Account
              </label>
              <select
                id="sig-account"
                value={sigAccountId || mailAccounts[0]?.id || ''}
                onChange={(e) => setSigAccountId(e.target.value)}
                className="h-9 w-full rounded-lg border px-2.5"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                {mailAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sig-name" className="mb-1 block font-medium text-slate-400">
                Signature Name
              </label>
              <input
                id="sig-name"
                type="text"
                value={sigName}
                onChange={(e) => setSigName(e.target.value)}
                placeholder="e.g., Work Default"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="sig-html" className="mb-1 block font-medium text-slate-400">
              Signature HTML
            </label>
            <textarea
              id="sig-html"
              rows={3}
              value={sigHtml}
              onChange={(e) => setSigHtml(e.target.value)}
              placeholder="<p><strong>Alex Rivera</strong><br/>Staff Engineer</p>"
              className="w-full rounded-lg border p-2.5 font-mono text-xs"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={sigDefault}
                onChange={(e) => setSigDefault(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Default signature for this account</span>
            </label>
            <button
              type="button"
              onClick={async () => {
                const targetAcc = sigAccountId || mailAccounts[0]?.id;
                if (!targetAcc || !sigHtml.trim()) return;
                await saveSignature({
                  accountId: targetAcc,
                  name: sigName.trim() || 'Default Signature',
                  html: sigHtml,
                  isDefault: sigDefault
                });
                setSigName('');
                setSigHtml('');
              }}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Signature
            </button>
          </div>

          {signatures.length > 0 && (
            <div className="divide-y rounded-xl border" style={{ backgroundColor: 'var(--bg-app)' }}>
              {signatures.map((sig) => (
                <div key={sig.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{sig.name}</span>
                      {sig.isDefault && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                          Default
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-1 text-slate-400"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(sig.html) }}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete signature ${sig.name}`}
                    onClick={() => void deleteSignature(sig.id)}
                    className="rounded p-1 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Snippet Templates (/slash) */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold">Snippet Templates (/slash)</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="tpl-name" className="mb-1 block font-medium text-slate-400">
                Template Name
              </label>
              <input
                id="tpl-name"
                type="text"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="e.g., Friendly Follow-Up"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="tpl-shortcut" className="mb-1 block font-medium text-slate-400">
                Template Shortcut
              </label>
              <input
                id="tpl-shortcut"
                type="text"
                value={tplShortcut}
                onChange={(e) => setTplShortcut(e.target.value)}
                placeholder="/followup"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div>
              <label htmlFor="tpl-subject" className="mb-1 block font-medium text-slate-400">
                Default Subject (optional)
              </label>
              <input
                id="tpl-subject"
                type="text"
                value={tplSubject}
                onChange={(e) => setTplSubject(e.target.value)}
                placeholder="Quick follow-up"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="tpl-body" className="mb-1 block font-medium text-slate-400">
              Template Body
            </label>
            <textarea
              id="tpl-body"
              rows={3}
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              placeholder="Write reusable text..."
              className="w-full rounded-lg border p-2.5"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                if (!tplShortcut.trim() || !tplBody.trim()) return;
                await saveTemplate({
                  name: tplName.trim() || tplShortcut.trim(),
                  shortcut: tplShortcut.trim(),
                  subject: tplSubject.trim(),
                  bodyText: tplBody,
                  bodyHtml: `<p>${tplBody.replace(/\n/g, '<br/>')}</p>`
                });
                setTplName('');
                setTplShortcut('');
                setTplSubject('');
                setTplBody('');
              }}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Template
            </button>
          </div>

          {templates.length > 0 && (
            <div className="divide-y rounded-xl border" style={{ backgroundColor: 'var(--bg-app)' }}>
              {templates.map((tpl) => (
                <div key={tpl.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">{tpl.name}</span>
                    <span className="ml-2 rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                      /{tpl.shortcut}
                    </span>
                    <p className="mt-0.5 truncate text-slate-400">{tpl.bodyText}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete template ${tpl.name}`}
                    onClick={() => void deleteTemplate(tpl.id)}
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

        {/* App Lock (PIN & Idle Auto-Lock) */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-indigo-400" />
              <div>
                <h2 className="text-sm font-semibold">App Lock (PIN &amp; Idle Timeout)</h2>
                <p className="text-slate-400">
                  Protect OneNetwork Mail with a salted scrypt PIN on startup and after idle inactivity.
                </p>
              </div>
            </div>
            {settings.appLockEnabled && (
              <button
                type="button"
                onClick={lockApp}
                className="rounded-lg border px-3 py-1.5 font-medium text-indigo-300 hover:border-indigo-500/60"
              >
                Lock Now
              </button>
            )}
          </div>

          {!settings.appLockEnabled ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="new-lock-pin" className="mb-1 block font-medium text-slate-400">
                  New App Lock PIN (4–32 chars)
                </label>
                <input
                  id="new-lock-pin"
                  aria-label="New App Lock PIN"
                  type="password"
                  value={newLockPin}
                  onChange={(e) => setNewLockPin(e.target.value)}
                  placeholder="Enter PIN..."
                  className="h-9 w-full rounded-lg border px-3"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
              <div>
                <label htmlFor="lock-idle-min" className="mb-1 block font-medium text-slate-400">
                  Idle Auto-Lock (minutes)
                </label>
                <input
                  id="lock-idle-min"
                  type="number"
                  min={1}
                  max={240}
                  value={lockIdleMinutes}
                  onChange={(e) => setLockIdleMinutes(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border px-3"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await setAppLockPin(newLockPin, lockIdleMinutes);
                      setNewLockPin('');
                      setLockMessage('App Lock enabled.');
                    } catch (err) {
                      setLockMessage(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  className="h-9 w-full rounded-lg bg-indigo-600 font-semibold text-white hover:bg-indigo-500"
                >
                  Enable App Lock
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="md:col-span-2">
                <label htmlFor="disable-lock-pin" className="mb-1 block font-medium text-slate-400">
                  Enter current PIN to disable App Lock
                </label>
                <input
                  id="disable-lock-pin"
                  aria-label="Current App Lock PIN"
                  type="password"
                  value={disableLockPinInput}
                  onChange={(e) => setDisableLockPinInput(e.target.value)}
                  placeholder="Current PIN..."
                  className="h-9 w-full rounded-lg border px-3"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await disableAppLockPin(disableLockPinInput);
                      setDisableLockPinInput('');
                      setLockMessage('App Lock disabled.');
                    } catch (err) {
                      setLockMessage(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-rose-500/40 bg-rose-500/10 font-semibold text-rose-300 hover:bg-rose-500/20"
                >
                  Disable App Lock
                </button>
              </div>
            </div>
          )}

          {lockMessage && (
            <div className="rounded-lg bg-indigo-500/10 px-3 py-2 text-indigo-300">
              {lockMessage}
            </div>
          )}
        </section>

        {/* Encrypted Backup & Restore */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold">Encrypted Workspace Backup &amp; Restore</h2>
              <p className="text-slate-400">
                Export or restore settings, labels, VIP contacts, signatures, /templates, rules, tasks, mirror rules, and OOO configs using AES-256-GCM encryption (OAuth/API secrets excluded).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="backup-password" className="mb-1 block font-medium text-slate-400">
                Backup Password (min 6 chars)
              </label>
              <input
                id="backup-password"
                aria-label="Backup password"
                type="password"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
                placeholder="Strong encryption passphrase"
                className="h-9 w-full rounded-lg border px-3"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={async () => {
                  if (!window.meridian?.exportEncryptedBackup) return;
                  try {
                    const res = await window.meridian.exportEncryptedBackup(backupPassword);
                    if (!res.cancelled && res.savedPath) {
                      setBackupMessage(`Encrypted backup saved to ${res.savedPath}`);
                      pushToast({ tone: 'success', title: 'Encrypted backup exported' });
                    }
                  } catch (err) {
                    setBackupMessage(err instanceof Error ? err.message : String(err));
                  }
                }}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 font-semibold text-white hover:bg-emerald-500"
              >
                <Download className="h-3.5 w-3.5" />
                Export Encrypted Backup
              </button>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={async () => {
                  if (!window.meridian?.restoreEncryptedBackup) return;
                  try {
                    const res = await window.meridian.restoreEncryptedBackup(backupPassword);
                    if (!res.cancelled && res.ok) {
                      await bootstrap();
                      setBackupMessage(
                        `Restored ${res.restoredCounts.labels} labels, ${res.restoredCounts.contacts} contacts, ${res.restoredCounts.tasks} tasks, ${res.restoredCounts.rules} rules.`
                      );
                      pushToast({ tone: 'success', title: 'Encrypted backup restored' });
                    }
                  } catch (err) {
                    setBackupMessage(err instanceof Error ? err.message : String(err));
                  }
                }}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border font-semibold text-slate-200 hover:border-indigo-500/60"
              >
                <Upload className="h-3.5 w-3.5" />
                Restore Encrypted Backup
              </button>
            </div>
          </div>

          {backupMessage && (
            <div className="rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-300">
              {backupMessage}
            </div>
          )}
        </section>

        {/* Mobile Companion (Android & iPhone) */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-sky-400" />
              <div>
                <h2 className="text-sm font-semibold">Mobile Companion (Android &amp; iPhone)</h2>
                <p className="text-slate-400">
                  Sync your mail, Daily Briefing, calendar, and tasks securely to Android APK or iPhone Safari PWA over Wi-Fi/VPN.
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                companionStatus.running
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-slate-500/15 text-slate-400'
              }`}
            >
              {companionStatus.running ? 'Running' : 'Stopped'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="companion-port" className="mb-1 block font-medium text-slate-400">
                Server Port
              </label>
              <input
                id="companion-port"
                aria-label="Companion server port"
                type="number"
                min={1024}
                max={65535}
                disabled={companionStatus.running}
                value={companionPortInput}
                onChange={(e) => setCompanionPortInput(Number(e.target.value) || 3847)}
                className="h-9 w-full rounded-lg border px-3 disabled:opacity-60"
                style={{ backgroundColor: 'var(--bg-app)' }}
              />
            </div>
            <div className="flex items-end">
              {!companionStatus.running ? (
                <button
                  type="button"
                  disabled={companionBusy}
                  onClick={async () => {
                    if (!window.meridian?.startCompanionServer) return;
                    setCompanionBusy(true);
                    setCompanionError(null);
                    try {
                      const st = await window.meridian.startCompanionServer(companionPortInput);
                      setCompanionStatus(st);
                      pushToast({ tone: 'success', title: 'Mobile Companion Server started' });
                    } catch (err) {
                      setCompanionError(err instanceof Error ? err.message : String(err));
                    } finally {
                      setCompanionBusy(false);
                    }
                  }}
                  className="h-9 w-full rounded-lg bg-sky-600 font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  Start Mobile Companion
                </button>
              ) : (
                <button
                  type="button"
                  disabled={companionBusy}
                  onClick={async () => {
                    if (!window.meridian?.stopCompanionServer) return;
                    setCompanionBusy(true);
                    try {
                      const st = await window.meridian.stopCompanionServer();
                      setCompanionStatus(st);
                      pushToast({ tone: 'info', title: 'Mobile Companion Server stopped' });
                    } finally {
                      setCompanionBusy(false);
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-rose-500/40 font-semibold text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                >
                  Stop Mobile Companion
                </button>
              )}
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={!companionStatus.running || companionBusy}
                onClick={async () => {
                  if (!window.meridian?.rotateCompanionToken) return;
                  const st = await window.meridian.rotateCompanionToken();
                  setCompanionStatus(st);
                  pushToast({ tone: 'info', title: 'Pairing token rotated' });
                }}
                className="h-9 w-full rounded-lg border font-medium text-slate-300 hover:border-indigo-500/60 disabled:opacity-40"
              >
                Rotate Pairing Token
              </button>
            </div>
          </div>

          {companionStatus.running && companionStatus.primaryUrl && (
            <div
              className="space-y-2 rounded-xl border p-3 text-xs"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <div className="space-y-1">
                <div className="text-slate-400">
                  Companion URL(s) — open in iPhone Safari or enter in Android app (use your Wi-Fi or Tailscale IP on trusted networks):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(companionStatus.urls.length > 0
                    ? companionStatus.urls
                    : [companionStatus.primaryUrl]
                  ).map((u) => (
                    <code
                      key={u}
                      className="rounded bg-slate-800 px-2 py-0.5 font-mono text-sky-300"
                    >
                      {u}
                    </code>
                  ))}
                </div>
              </div>
              {companionStatus.token && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-400">Pairing Token:</span>
                  <code className="rounded bg-slate-800 px-2 py-0.5 font-mono text-emerald-300">
                    {companionStatus.token}
                  </code>
                </div>
              )}
              <div className="text-[11px] text-amber-300/90">
                Note: Local LAN Companion traffic uses HTTP unless tunneled over Tailscale/VPN or HTTPS reverse proxy. Only enable on trusted networks.
              </div>
            </div>
          )}

          {companionError && (
            <div className="rounded-lg bg-rose-500/15 px-3 py-2 text-rose-300">{companionError}</div>
          )}
        </section>

        {/* About & In-App Updates */}
        <section className="space-y-4 rounded-2xl border p-5" style={{ backgroundColor: 'var(--bg-panel)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">About &amp; Updates — OneNetwork Mail v{appVersion}</h2>
              <p className="text-slate-400">
                Published by Salman Yahya · OneNetwork Tech (Sweden) · Free &amp; Open Source (MIT License).
              </p>
            </div>
            <button
              type="button"
              disabled={checkingUpdates}
              onClick={async () => {
                setCheckingUpdates(true);
                try {
                  await checkForUpdates();
                } finally {
                  setCheckingUpdates(false);
                }
              }}
              className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium text-indigo-300 hover:border-indigo-500/60 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
              Check for Updates
            </button>
          </div>

          <div>
            <label htmlFor="update-feed-url" className="mb-1 block font-medium text-slate-400">
              Release Feed URL (optional HTTPS JSON endpoint)
            </label>
            <input
              id="update-feed-url"
              aria-label="Update feed URL"
              type="url"
              value={updateFeedUrl}
              onChange={(e) => setUpdateFeedUrl(e.target.value)}
              placeholder="https://api.github.com/repos/OneNetwork-tech/OneNetwork_Mail/releases/latest"
              className="h-9 w-full rounded-lg border px-3"
              style={{ backgroundColor: 'var(--bg-app)' }}
            />
          </div>

          {lastUpdateCheck && (
            <div
              className="rounded-xl border p-3 text-slate-300"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <div className="font-semibold">
                {lastUpdateCheck.error
                  ? `Update check failed: ${lastUpdateCheck.error}`
                  : lastUpdateCheck.updateAvailable
                    ? `Update available: v${lastUpdateCheck.latestVersion} (current: v${lastUpdateCheck.currentVersion})`
                    : `OneNetwork Mail v${lastUpdateCheck.currentVersion} — You are up to date.`}
              </div>
              {lastUpdateCheck.releaseNotes && (
                <p className="mt-1 text-slate-400">{lastUpdateCheck.releaseNotes}</p>
              )}
              {lastUpdateCheck.updateAvailable && lastUpdateCheck.releaseUrl && (
                <button
                  type="button"
                  onClick={() => void window.meridian.openExternalUrl(lastUpdateCheck.releaseUrl!)}
                  className="mt-2 rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-500"
                >
                  Download Update
                </button>
              )}
            </div>
          )}
        </section>
      </form>
    </div>
  );
}

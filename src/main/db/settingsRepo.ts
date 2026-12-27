import type { DatabaseSync } from 'node:sqlite';
import type { AppSettings, UpdateSettingsInput } from '../../shared/types';
import type { CredentialStore } from '../security/credentialStore';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  density: 'comfortable',
  syncIntervalMinutes: 5,
  syncWindowDays: 60,
  syncMaxMessagesPerFolder: 200,
  closeToTray: true,
  blockRemoteImagesByDefault: true,
  googleClientId: '',
  googleClientSecretConfigured: false,
  microsoftClientId: '',
  microsoftTenant: 'common',
  startWithWindows: false,
  undoSendSeconds: 10,
  aiProvider: 'local',
  aiModel: 'gemini-2.5-flash',
  aiBaseUrl: '',
  aiApiKeyConfigured: false,
  secondaryTimezone: '',
  focusTimeCalendarId: '',
  focusTimeDailyMinutes: 120,
  focusTimeStartHour: 9,
  focusTimeEndHour: 12,
  openBriefingOnStartup: false,
  appLockEnabled: false,
  appLockIdleMinutes: 15,
  updateFeedUrl: ''
};

const GOOGLE_SECRET_KEY = 'googleClientSecretRef';
const AI_KEY_SECRET_KEY = 'aiApiKeyRef';
const APP_LOCK_PIN_HASH_KEY = 'appLockPinHash';

export class SettingsRepo {
  constructor(
    private readonly db: DatabaseSync,
    private readonly credentialStore?: CredentialStore
  ) {}

  private getRaw(key: string): string | null {
    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get(key) as unknown as { value_json: string } | undefined;
    return row ? row.value_json : null;
  }

  private setRaw(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
      )
      .run(key, JSON.stringify(value));
  }

  getSettings(): AppSettings {
    const rows = this.db
      .prepare('SELECT key, value_json FROM settings')
      .all() as unknown as Array<{ key: string; value_json: string }>;

    const result: AppSettings = { ...DEFAULT_SETTINGS };
    let hasGoogleSecret = false;
    let hasAiKey = false;
    let hasPinHash = false;

    for (const row of rows) {
      if (row.key === GOOGLE_SECRET_KEY) {
        const val = JSON.parse(row.value_json) as string | null;
        hasGoogleSecret = Boolean(val);
        continue;
      }
      if (row.key === AI_KEY_SECRET_KEY) {
        const val = JSON.parse(row.value_json) as string | null;
        hasAiKey = Boolean(val);
        continue;
      }
      if (row.key === APP_LOCK_PIN_HASH_KEY) {
        const val = JSON.parse(row.value_json) as string | null;
        hasPinHash = Boolean(val);
        continue;
      }
      if (
        row.key in DEFAULT_SETTINGS &&
        row.key !== 'googleClientSecretConfigured' &&
        row.key !== 'aiApiKeyConfigured' &&
        row.key !== 'appLockEnabled'
      ) {
        (result as unknown as Record<string, unknown>)[row.key] = JSON.parse(row.value_json);
      }
    }

    result.googleClientSecretConfigured = hasGoogleSecret;
    result.aiApiKeyConfigured = hasAiKey;
    result.appLockEnabled = hasPinHash;
    return result;
  }

  updateSettings(patch: UpdateSettingsInput): AppSettings {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (key === 'googleClientSecret' || key === 'aiApiKey') {
        const storageKey = key === 'googleClientSecret' ? GOOGLE_SECRET_KEY : AI_KEY_SECRET_KEY;
        const secretStr = String(value).trim();
        if (!secretStr) {
          this.setRaw(storageKey, null);
        } else {
          if (!this.credentialStore) {
            throw new Error(`CredentialStore required to encrypt ${key}`);
          }
          const encrypted = this.credentialStore.encryptString(secretStr);
          this.setRaw(storageKey, encrypted);
        }
        continue;
      }
      if (
        key in DEFAULT_SETTINGS &&
        key !== 'googleClientSecretConfigured' &&
        key !== 'aiApiKeyConfigured' &&
        key !== 'appLockEnabled'
      ) {
        this.setRaw(key, value);
      }
    }

    return this.getSettings();
  }

  getAppLockPinHash(): string | null {
    const raw = this.getRaw(APP_LOCK_PIN_HASH_KEY);
    if (!raw) return null;
    try {
      return (JSON.parse(raw) as string | null) ?? null;
    } catch {
      return null;
    }
  }

  setAppLockPinHash(hash: string | null): void {
    this.setRaw(APP_LOCK_PIN_HASH_KEY, hash);
  }

  getAiApiKey(): string | null {
    const raw = this.getRaw(AI_KEY_SECRET_KEY);
    if (!raw) return null;
    try {
      const encrypted = JSON.parse(raw) as string | null;
      if (!encrypted || !this.credentialStore) return null;
      return this.credentialStore.decryptString(encrypted);
    } catch {
      return null;
    }
  }

  getGoogleClientSecret(): string | null {
    const raw = this.getRaw(GOOGLE_SECRET_KEY);
    if (!raw) return null;
    try {
      const encrypted = JSON.parse(raw) as string | null;
      if (!encrypted || !this.credentialStore) return null;
      return this.credentialStore.decryptString(encrypted);
    } catch {
      return null;
    }
  }
}

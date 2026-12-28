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
  updateFeedUrl: '',
  mobileCompanionEnabled: false,
  mobileCompanionPort: 3847
};

const GOOGLE_SECRET_KEY = 'googleClientSecretRef';
const AI_KEY_SECRET_KEY = 'aiApiKeyRef';
const APP_LOCK_PIN_HASH_KEY = 'appLockPinHash';
const APP_LOCK_FAILED_ATTEMPTS_KEY = 'appLockFailedAttempts';
const APP_LOCK_LOCKED_UNTIL_KEY = 'appLockLockedUntilMs';
const COMPANION_TOKEN_SECRET_KEY = 'companionTokenRef';

export const ALLOWED_RESTORE_SETTING_KEYS = new Set(
  Object.keys(DEFAULT_SETTINGS).filter(
    (k) =>
      k !== 'googleClientSecretConfigured' &&
      k !== 'aiApiKeyConfigured' &&
      k !== 'appLockEnabled'
  )
);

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
      let parsed: unknown;
      try {
        parsed = JSON.parse(row.value_json);
      } catch {
        continue;
      }
      if (row.key === GOOGLE_SECRET_KEY) {
        hasGoogleSecret = Boolean(parsed as string | null);
        continue;
      }
      if (row.key === AI_KEY_SECRET_KEY) {
        hasAiKey = Boolean(parsed as string | null);
        continue;
      }
      if (row.key === APP_LOCK_PIN_HASH_KEY) {
        hasPinHash = Boolean(parsed as string | null);
        continue;
      }
      if (
        row.key === APP_LOCK_FAILED_ATTEMPTS_KEY ||
        row.key === APP_LOCK_LOCKED_UNTIL_KEY ||
        row.key === COMPANION_TOKEN_SECRET_KEY
      ) {
        continue;
      }
      if (ALLOWED_RESTORE_SETTING_KEYS.has(row.key)) {
        (result as unknown as Record<string, unknown>)[row.key] = parsed;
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

  getAppLockCooldownState(): { failedAttempts: number; lockedUntilMs: number } {
    const readNum = (key: string): number => {
      const raw = this.getRaw(key);
      if (!raw) return 0;
      try {
        const n = Number(JSON.parse(raw));
        return Number.isFinite(n) && n > 0 ? n : 0;
      } catch {
        return 0;
      }
    };
    return {
      failedAttempts: readNum(APP_LOCK_FAILED_ATTEMPTS_KEY),
      lockedUntilMs: readNum(APP_LOCK_LOCKED_UNTIL_KEY)
    };
  }

  setAppLockCooldownState(failedAttempts: number, lockedUntilMs: number): void {
    this.setRaw(APP_LOCK_FAILED_ATTEMPTS_KEY, Math.max(0, Math.floor(failedAttempts)));
    this.setRaw(APP_LOCK_LOCKED_UNTIL_KEY, Math.max(0, Math.floor(lockedUntilMs)));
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

  getCompanionToken(): string | null {
    const raw = this.getRaw(COMPANION_TOKEN_SECRET_KEY);
    if (!raw) return null;
    try {
      const stored = JSON.parse(raw) as string | null;
      if (!stored) return null;
      return this.credentialStore ? this.credentialStore.decryptString(stored) : stored;
    } catch {
      return null;
    }
  }

  setCompanionToken(token: string | null): void {
    if (!token) {
      this.setRaw(COMPANION_TOKEN_SECRET_KEY, null);
      return;
    }
    const encoded = this.credentialStore ? this.credentialStore.encryptString(token) : token;
    this.setRaw(COMPANION_TOKEN_SECRET_KEY, encoded);
  }
}

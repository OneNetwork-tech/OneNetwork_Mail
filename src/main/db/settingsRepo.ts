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
  microsoftTenant: 'common'
};

const GOOGLE_SECRET_KEY = 'googleClientSecretRef';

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

    for (const row of rows) {
      if (row.key === GOOGLE_SECRET_KEY) {
        const val = JSON.parse(row.value_json) as string | null;
        hasGoogleSecret = Boolean(val);
        continue;
      }
      if (row.key in DEFAULT_SETTINGS && row.key !== 'googleClientSecretConfigured') {
        (result as unknown as Record<string, unknown>)[row.key] = JSON.parse(row.value_json);
      }
    }

    result.googleClientSecretConfigured = hasGoogleSecret;
    return result;
  }

  updateSettings(patch: UpdateSettingsInput): AppSettings {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (key === 'googleClientSecret') {
        const secretStr = String(value).trim();
        if (!secretStr) {
          this.setRaw(GOOGLE_SECRET_KEY, null);
        } else {
          if (!this.credentialStore) {
            throw new Error('CredentialStore required to encrypt Google Client Secret');
          }
          const encrypted = this.credentialStore.encryptString(secretStr);
          this.setRaw(GOOGLE_SECRET_KEY, encrypted);
        }
        continue;
      }
      if (key in DEFAULT_SETTINGS && key !== 'googleClientSecretConfigured') {
        this.setRaw(key, value);
      }
    }

    return this.getSettings();
  }

  getGoogleClientSecret(): string | null {
    const raw = this.getRaw(GOOGLE_SECRET_KEY);
    if (!raw) return null;
    const encrypted = JSON.parse(raw) as string | null;
    if (!encrypted) return null;
    if (!this.credentialStore) return null;
    return this.credentialStore.decryptString(encrypted);
  }
}

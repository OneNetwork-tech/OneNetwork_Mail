import type { AccountSecretBundle } from '../../shared/types';

export interface CipherAdapter {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export function createElectronCipherAdapter(): CipherAdapter {
  // Dynamically require electron so headless Vitest tests can import CredentialStore cleanly
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { safeStorage } = require('electron') as typeof import('electron');
  return {
    isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encryptString: (plainText: string) => safeStorage.encryptString(plainText),
    decryptString: (encrypted: Buffer) => safeStorage.decryptString(encrypted)
  };
}

export class CredentialStore {
  private readonly cipher: CipherAdapter;

  constructor(cipher?: CipherAdapter) {
    this.cipher = cipher ?? createElectronCipherAdapter();
  }

  private assertAvailable(): void {
    if (!this.cipher.isEncryptionAvailable()) {
      throw new Error(
        'OS-level credential encryption is unavailable (safeStorage disabled); refusing to store secrets in plaintext.'
      );
    }
  }

  encryptString(plainText: string): string {
    this.assertAvailable();
    const buf = this.cipher.encryptString(plainText);
    return buf.toString('base64');
  }

  decryptString(cipherBase64: string): string {
    this.assertAvailable();
    const buf = Buffer.from(cipherBase64, 'base64');
    return this.cipher.decryptString(buf);
  }

  encryptBundle(bundle: AccountSecretBundle): string {
    return this.encryptString(JSON.stringify(bundle));
  }

  decryptBundle(cipherBase64: string): AccountSecretBundle {
    const raw = this.decryptString(cipherBase64);
    return JSON.parse(raw) as AccountSecretBundle;
  }
}

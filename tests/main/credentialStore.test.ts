import { describe, expect, it } from 'vitest';
import { CredentialStore, type CipherAdapter } from '../../src/main/security/credentialStore';

function createTestCipher(available = true): CipherAdapter {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plain: string) => {
      // Deterministic XOR transform for test verification (ensures ciphertext != plaintext)
      const buf = Buffer.from(plain, 'utf8');
      for (let i = 0; i < buf.length; i += 1) {
        buf[i] = buf[i] ^ 0x5a;
      }
      return buf;
    },
    decryptString: (cipher: Buffer) => {
      const buf = Buffer.from(cipher);
      for (let i = 0; i < buf.length; i += 1) {
        buf[i] = buf[i] ^ 0x5a;
      }
      return buf.toString('utf8');
    }
  };
}

describe('CredentialStore', () => {
  it('encrypts and decrypts an AccountSecretBundle without exposing plaintext', () => {
    const store = new CredentialStore(createTestCipher(true));
    const secretBundle = {
      imapPassword: 'super-secret-imap-pass',
      caldavPassword: 'caldav-app-password-99',
      oauthTokens: {
        accessToken: 'ya29.access-token',
        refreshToken: '1//refresh-token',
        expiresAt: 1900000000000
      }
    };

    const encrypted = store.encryptBundle(secretBundle);
    expect(encrypted).not.toContain('super-secret-imap-pass');
    expect(encrypted).not.toContain('ya29.access-token');
    expect(encrypted).not.toContain('caldav-app-password-99');

    const decrypted = store.decryptBundle(encrypted);
    expect(decrypted).toEqual(secretBundle);
  });

  it('refuses to store secrets when OS encryption is unavailable', () => {
    const store = new CredentialStore(createTestCipher(false));
    expect(() => store.encryptString('secret-value')).toThrow(/encryption is unavailable/i);
  });
});

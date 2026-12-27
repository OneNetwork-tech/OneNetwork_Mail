import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import type { AppLockVerifyResult } from '../../shared/types';
import type { SettingsRepo } from '../db/settingsRepo';

const SCRYPT_KEYLEN = 32;
const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 30_000;

export function hashPin(pin: string): string {
  const clean = pin.trim();
  if (clean.length < 4 || clean.length > 32) {
    throw new Error('PIN must be between 4 and 32 characters');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(clean, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = scryptSync(pin.trim(), salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export class AppLockService {
  private failedAttempts = 0;
  private lockedUntilMs = 0;

  constructor(private readonly settingsRepo: SettingsRepo) {}

  setPin(pin: string, idleMinutes?: number): { enabled: boolean } {
    const hashed = hashPin(pin);
    this.settingsRepo.setAppLockPinHash(hashed);
    if (idleMinutes !== undefined && Number.isFinite(idleMinutes)) {
      const clamped = Math.min(240, Math.max(1, Math.round(idleMinutes)));
      this.settingsRepo.updateSettings({ appLockIdleMinutes: clamped });
    }
    this.failedAttempts = 0;
    this.lockedUntilMs = 0;
    return { enabled: true };
  }

  verify(pin: string, nowMs = Date.now()): AppLockVerifyResult {
    const stored = this.settingsRepo.getAppLockPinHash();
    if (!stored) return { ok: true };

    if (this.lockedUntilMs > nowMs) {
      return {
        ok: false,
        remainingAttempts: 0,
        lockedUntilMs: this.lockedUntilMs,
        error: 'Too many failed PIN attempts. Please wait a moment and try again.'
      };
    }

    if (verifyPin(pin, stored)) {
      this.failedAttempts = 0;
      this.lockedUntilMs = 0;
      return { ok: true };
    }

    this.failedAttempts += 1;
    if (this.failedAttempts >= MAX_ATTEMPTS) {
      this.lockedUntilMs = nowMs + COOLDOWN_MS;
      this.failedAttempts = 0;
      return {
        ok: false,
        remainingAttempts: 0,
        lockedUntilMs: this.lockedUntilMs,
        error: 'Too many failed attempts. Locked for 30 seconds.'
      };
    }

    return {
      ok: false,
      remainingAttempts: MAX_ATTEMPTS - this.failedAttempts,
      error: `Incorrect PIN (${MAX_ATTEMPTS - this.failedAttempts} attempt(s) remaining).`
    };
  }

  disablePin(currentPin: string, nowMs = Date.now()): { enabled: boolean } {
    const stored = this.settingsRepo.getAppLockPinHash();
    if (!stored) return { enabled: false };
    const check = this.verify(currentPin, nowMs);
    if (!check.ok) {
      throw new Error(check.error || 'Incorrect current PIN');
    }
    this.settingsRepo.setAppLockPinHash(null);
    return { enabled: false };
  }
}

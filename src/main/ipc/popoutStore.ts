import { randomUUID } from 'crypto';
import type { PopoutComposerPayload } from '../../shared/types';

interface StoredDraft {
  payload: Partial<PopoutComposerPayload>;
  expiresAt: number;
}

export class PopoutDraftStore {
  private readonly entries = new Map<string, StoredDraft>();

  constructor(private readonly ttlMs = 5 * 60_000) {}

  put(payload: Partial<PopoutComposerPayload>, nowMs = Date.now()): string {
    this.prune(nowMs);
    const token = randomUUID();
    this.entries.set(token, {
      payload,
      expiresAt: nowMs + this.ttlMs
    });
    return token;
  }

  consume(token: string, nowMs = Date.now()): Partial<PopoutComposerPayload> | null {
    this.prune(nowMs);
    const entry = this.entries.get(token);
    if (!entry) return null;
    this.entries.delete(token);
    if (entry.expiresAt < nowMs) return null;
    return entry.payload;
  }

  private prune(nowMs: number): void {
    for (const [k, v] of this.entries.entries()) {
      if (v.expiresAt < nowMs) {
        this.entries.delete(k);
      }
    }
  }
}

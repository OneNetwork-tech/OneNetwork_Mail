import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { IPC_CHANNELS, IPC_EVENTS } from '../../src/shared/ipc';
import { PROVIDER_PRESETS } from '../../src/shared/presets';

describe('shared contracts and runtime', () => {
  it('exposes unique IPC channel names and required presets', () => {
    const channels = Object.values(IPC_CHANNELS);
    expect(new Set(channels).size).toBe(channels.length);
    expect(channels.length).toBeGreaterThan(20);
    expect(Object.values(IPC_EVENTS)).toContain('sync:status');
    expect(PROVIDER_PRESETS.gmail.imap?.host).toBe('imap.gmail.com');
    expect(PROVIDER_PRESETS.icloud.caldavUrl).toContain('caldav.icloud.com');
  });

  it('supports node:sqlite with FTS5 enabled in this runtime', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE VIRTUAL TABLE docs USING fts5(title, body)');
    db.prepare('INSERT INTO docs (title, body) VALUES (?, ?)').run('Meridian', 'Unified inbox');
    const row = db
      .prepare("SELECT title FROM docs WHERE docs MATCH 'Unified'")
      .get() as { title: string };
    expect(row.title).toBe('Meridian');
    db.close();
  });
});

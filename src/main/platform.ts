import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';
import type { BrowserWindowConstructorOptions } from 'electron';

export interface DbMigrationResult {
  dbPath: string;
  migratedFrom: string | null;
}

/**
 * Resolves the primary OneNetwork Mail SQLite database path and atomically
 * migrates any legacy Meridian desktop database (+ WAL sidecar) on first
 * launch without deleting or overwriting existing data.
 */
export function resolveDatabasePathWithMigration(
  userDataDir: string,
  legacyAppNames: string[] = ['meridian-desktop', 'Meridian']
): DbMigrationResult {
  mkdirSync(userDataDir, { recursive: true });
  const dbPath = join(userDataDir, 'onenetwork-mail.sqlite');
  if (existsSync(dbPath)) {
    return { dbPath, migratedFrom: null };
  }

  const candidates: string[] = [
    join(userDataDir, 'meridian.sqlite'),
    ...legacyAppNames.map((name) => join(dirname(userDataDir), name, 'meridian.sqlite'))
  ];

  for (const legacyPath of candidates) {
    if (!existsSync(legacyPath)) continue;
    const tmpDb = `${dbPath}.migrating.tmp`;
    const legacyWal = `${legacyPath}-wal`;
    const hasWal = existsSync(legacyWal);
    const tmpWal = `${dbPath}-wal.migrating.tmp`;

    try {
      copyFileSync(legacyPath, tmpDb);
      if (hasWal) {
        copyFileSync(legacyWal, tmpWal);
        renameSync(tmpWal, `${dbPath}-wal`);
      }
      renameSync(tmpDb, dbPath);
      return { dbPath, migratedFrom: legacyPath };
    } catch (err) {
      rmSync(tmpDb, { force: true });
      rmSync(tmpWal, { force: true });
      if (hasWal && !existsSync(dbPath)) {
        rmSync(`${dbPath}-wal`, { force: true });
      }
      throw err;
    }
  }

  return { dbPath, migratedFrom: null };
}

export function getWindowChromeOptions(
  platform: NodeJS.Platform = process.platform
): Pick<BrowserWindowConstructorOptions, 'frame' | 'titleBarStyle' | 'trafficLightPosition'> {
  if (platform === 'darwin') {
    return {
      frame: true,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 14, y: 15 }
    };
  }
  return { frame: false };
}

export function syncLinuxAutostart(
  enabled: boolean,
  opts: { execPath: string; configHome?: string; appName?: string }
): string {
  const configHome = opts.configHome || process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const autostartDir = join(configHome, 'autostart');
  const desktopPath = join(autostartDir, 'onenetwork-mail.desktop');

  if (!enabled) {
    if (existsSync(desktopPath)) {
      rmSync(desktopPath, { force: true });
    }
    return desktopPath;
  }

  mkdirSync(autostartDir, { recursive: true });
  const escapedExec = opts.execPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const name = opts.appName || 'OneNetwork Mail';
  const entry = [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    `Name=${name}`,
    'Comment=Unified Multi-Account Email & Calendar Desktop App',
    `Exec="${escapedExec}" --hidden`,
    'Icon=onenetwork-mail',
    'Terminal=false',
    'Categories=Network;Email;Calendar;',
    'X-GNOME-Autostart-enabled=true',
    ''
  ].join('\n');

  writeFileSync(desktopPath, entry, 'utf8');
  return desktopPath;
}

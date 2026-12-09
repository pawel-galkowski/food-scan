// The explicit extension is what Node's type stripping needs to resolve these
// modules when the tests run against the source.
import { toDayKey } from './date.ts';
import { parseMealLog } from './meal-log.ts';
import type { Meal } from './types';

/** Marks a file as this app's backup, so another app's JSON is not offered a
 * restore, and says which layout the file uses. */
const BACKUP_FORMAT = 'food-scan-log';
const BACKUP_VERSION = 1;

/** Raised when a picked file cannot be read as a meal log. The message is meant
 * for the user: it says what went wrong without changing the current log. */
export class BackupUnreadableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupUnreadableError';
  }
}

/** `food-scan-log-2026-12-09.json` — the day of the export, so two backups from
 * different days do not overwrite each other in a downloads folder. */
export function backupFileName(date: Date): string {
  return `food-scan-log-${toDayKey(date)}.json`;
}

/** The file the app shares: a small envelope around the same records that are
 * stored in the app, so a later version can read an older file. */
export function buildBackup(meals: Meal[], exportedAt: Date): string {
  return JSON.stringify(
    { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: exportedAt.toISOString(), meals },
    null,
    2,
  );
}

/** Reads a backup file back into meals. Accepts the envelope above and a bare
 * list of meals (what an older export or a hand-made file holds). Records go
 * through parseMealLog, so the same validation and defaults apply as on load. */
export function parseBackup(raw: string): Meal[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BackupUnreadableError('This file is not valid JSON. Pick the .json file the app exported.');
  }

  // A bare list is what an older export or a hand-made file holds; anything else
  // has to carry this app's envelope.
  let list: unknown = parsed;
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    const envelope = parsed as { format?: unknown; version?: unknown; meals?: unknown };
    if (typeof envelope.format === 'string' && envelope.format !== BACKUP_FORMAT) {
      throw new BackupUnreadableError('This file was not made by food-scan. Pick a backup of your meal log.');
    }
    if (typeof envelope.version === 'number' && envelope.version > BACKUP_VERSION) {
      throw new BackupUnreadableError(
        'This backup comes from a newer version of the app. Update the app, then restore it.',
      );
    }
    list = envelope.meals;
  }

  if (!Array.isArray(list)) {
    throw new BackupUnreadableError('This file does not contain a meal log. Nothing was changed.');
  }

  try {
    return parseMealLog(JSON.stringify(list));
  } catch {
    throw new BackupUnreadableError('This file holds a meal log that cannot be read. Nothing was changed.');
  }
}

export type RestoreResult = {
  /** The merged log, oldest entry first. */
  meals: Meal[];
  /** Meals the file added to the log. */
  added: number;
  /** Meals the log already held, matched by id. */
  skipped: number;
};

/** Adds the meals of a backup the log does not have yet. A meal already in the
 * log wins, so restoring the same file twice changes nothing and a restore can
 * never undo an edit made after the backup. */
export function mergeMeals(current: Meal[], incoming: Meal[]): RestoreResult {
  const known = new Set(current.map((meal) => meal.id));
  const fresh = incoming.filter((meal) => !known.has(meal.id));

  return {
    meals: [...current, ...fresh].sort((first, second) => first.createdAt.localeCompare(second.createdAt)),
    added: fresh.length,
    skipped: incoming.length - fresh.length,
  };
}

// The explicit extension is what Node's type stripping needs to resolve these
// modules when the tests run against the source.
import { toDayKey } from './date.ts';
import { normalizeDailyGoal, normalizeMacroGoal, type Goal } from './goals.ts';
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

/** The goal the file carries: the calorie goal and the macro targets. */
export type BackupGoal = Goal;

export type BackupContents = {
  meals: Meal[];
  /** The goal stored in the file, or null for a file that has none. */
  goal: BackupGoal | null;
};

/** `food-scan-log-2026-12-09.json` — the day of the export, so two backups from
 * different days do not overwrite each other in a downloads folder. */
export function backupFileName(date: Date): string {
  return `food-scan-log-${toDayKey(date)}.json`;
}

/** The file the app shares: a small envelope around the same records that are
 * stored in the app, so a later version can read an older file. The goal travels
 * with the log, so a new phone does not start from the default. */
export function buildBackup(meals: Meal[], goal: BackupGoal, exportedAt: Date): string {
  return JSON.stringify(
    { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: exportedAt.toISOString(), goal, meals },
    null,
    2,
  );
}

/** A goal from a file, or null when the file has none or its calorie goal is not
 * usable. A bad macro target is dropped instead of failing the whole file. */
function readGoal(value: unknown): BackupGoal | null {
  if (typeof value !== 'object' || value === null) return null;

  const raw = value as Record<string, unknown>;
  const calories = normalizeDailyGoal(raw.calories);
  if (calories === null) return null;

  return {
    calories,
    protein: normalizeMacroGoal(raw.protein),
    carbs: normalizeMacroGoal(raw.carbs),
    fat: normalizeMacroGoal(raw.fat),
  };
}

/** Reads a backup file back into meals and a goal. Accepts the envelope above and
 * a bare list of meals (what an older export or a hand-made file holds). Records
 * go through parseMealLog, so the same validation and defaults apply as on load. */
export function parseBackup(raw: string): BackupContents {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BackupUnreadableError('This file is not valid JSON. Pick the .json file the app exported.');
  }

  // A bare list is what an older export or a hand-made file holds; anything else
  // has to carry this app's envelope.
  let list: unknown = parsed;
  let goal: BackupGoal | null = null;
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    const envelope = parsed as { format?: unknown; version?: unknown; goal?: unknown; meals?: unknown };
    if (typeof envelope.format === 'string' && envelope.format !== BACKUP_FORMAT) {
      throw new BackupUnreadableError('This file was not made by food-scan. Pick a backup of your meal log.');
    }
    if (typeof envelope.version === 'number' && envelope.version > BACKUP_VERSION) {
      throw new BackupUnreadableError(
        'This backup comes from a newer version of the app. Update the app, then restore it.',
      );
    }
    list = envelope.meals;
    goal = readGoal(envelope.goal);
  }

  if (!Array.isArray(list)) {
    throw new BackupUnreadableError('This file does not contain a meal log. Nothing was changed.');
  }

  try {
    return { meals: parseMealLog(JSON.stringify(list)), goal };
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

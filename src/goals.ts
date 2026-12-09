/** The daily calorie goal and the optional macro goals. The rules live here, in
 * a module with no storage import, so the backup reader and the tests can use
 * them without AsyncStorage. */

export type MacroGoals = {
  /** Grams a day, or null when the user set no target for that macro. */
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};

export const NO_MACRO_GOALS: MacroGoals = { protein: null, carbs: null, fat: null };

/** The calorie goal together with the macro targets, as the app holds it and as
 * a backup file carries it. */
export type Goal = { calories: number } & MacroGoals;

export const DEFAULT_DAILY_GOAL = 2200;
export const MIN_DAILY_GOAL = 500;
export const MAX_DAILY_GOAL = 10000;

export const MIN_MACRO_GOAL = 1;
export const MAX_MACRO_GOAL = 1000;

/** A usable daily goal: a whole number inside the supported range. Accepts the
 * stored string and the raw editor input; anything else returns null. */
export function normalizeDailyGoal(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;

  const goal = Math.round(numeric);
  return goal >= MIN_DAILY_GOAL && goal <= MAX_DAILY_GOAL ? goal : null;
}

/** A macro target in whole grams, or null when the value is not usable. An empty
 * field means "no target", which the caller spots before calling this. */
export function normalizeMacroGoal(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;

  const goal = Math.round(numeric);
  return goal >= MIN_MACRO_GOAL && goal <= MAX_MACRO_GOAL ? goal : null;
}

/** True while the phone still holds the goal it starts with, so the user never
 * set one. */
export function isDefaultGoal(goal: Goal): boolean {
  return (
    goal.calories === DEFAULT_DAILY_GOAL &&
    goal.protein === null &&
    goal.carbs === null &&
    goal.fat === null
  );
}

/** The goal a restore should leave on the phone. A goal the user set on this
 * phone wins over the file, because it may be newer than the backup. Only a
 * phone that still holds the default takes the file's goal.
 *
 * Returns null when nothing should change: the file has no goal, or the phone
 * keeps its own. */
export function goalAfterRestore(current: Goal, fromFile: Goal | null): Goal | null {
  if (!fromFile) return null;
  return isDefaultGoal(current) ? fromFile : null;
}

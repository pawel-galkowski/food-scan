// The explicit extension is what Node's type stripping needs to resolve this
// module when the parser is tested directly from source.
import { normalizeCalories, normalizeMacro, normalizePortion } from './nutrition.ts';
import type { Meal } from './types';

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Meals stored before portions existed have no portion field at all. */
type StoredMeal = Omit<Meal, 'portion'> & { portion?: unknown };

/** Raised when the stored value cannot be read as a meal list at all. The caller
 * keeps a copy of the raw value, because falling back to an empty list would make
 * the failure look like a day on which nothing was logged. */
export class MealLogUnreadableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MealLogUnreadableError';
  }
}

/** A day key must name a real calendar day, so 2026-02-31 is rejected instead of
 * being silently rolled over to March and lost from every month grid. */
function isRealDayKey(value: string): boolean {
  if (!DAY_KEY_PATTERN.test(value)) return false;

  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

/** Stored meals must survive a round trip through normalizeCalories and carry a
 * real day key and timestamp, so corrupt records never reach the calendar totals. */
function isStoredMeal(value: unknown): value is StoredMeal {
  if (typeof value !== 'object' || value === null) return false;

  const meal = value as Partial<Meal>;
  return (
    typeof meal.id === 'string' &&
    typeof meal.name === 'string' &&
    meal.name.trim().length > 0 &&
    typeof meal.calories === 'number' &&
    normalizeCalories(meal.calories) === meal.calories &&
    typeof meal.date === 'string' &&
    isRealDayKey(meal.date) &&
    typeof meal.createdAt === 'string' &&
    !Number.isNaN(Date.parse(meal.createdAt)) &&
    Array.isArray(meal.ingredients) &&
    meal.ingredients.every((item) => typeof item === 'string') &&
    typeof meal.confidence === 'number' &&
    Number.isFinite(meal.confidence)
  );
}

/** Reads the stored JSON back into meals. A value that is not a meal list throws
 * instead of returning [], so the app can tell "nothing logged" apart from "could
 * not read the log"; single bad records are still dropped rather than shown. */
export function parseMealLog(raw: string): Meal[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MealLogUnreadableError('The stored meal log is not valid JSON.');
  }

  if (!Array.isArray(parsed)) throw new MealLogUnreadableError('The stored meal log is not a list.');

  return parsed
    .filter(isStoredMeal)
    .map((meal) => ({
      ...meal,
      portion: normalizePortion(meal.portion) ?? 1,
      // Older entries predate macros; default them so the totals stay defined.
      protein: normalizeMacro(meal.protein) ?? 0,
      carbs: normalizeMacro(meal.carbs) ?? 0,
      fat: normalizeMacro(meal.fat) ?? 0,
    }))
    .sort((first, second) => first.createdAt.localeCompare(second.createdAt));
}

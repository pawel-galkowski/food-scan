// The import attribute keeps this file loadable by Node's test runner; Metro drops it.
import limits from '../shared/limits.json' with { type: 'json' };
import type { MealDraft } from './types';

/** Read from shared/limits.json, which the API server uses for the same check. */
export const MIN_MEAL_CALORIES = limits.minMealCalories;
export const MAX_MEAL_CALORIES = limits.maxMealCalories;

const MAX_ITEMS_PER_SCAN = limits.maxItemsPerScan;

export const MIN_PORTION = 0.5;
export const MAX_PORTION = 3;

/** A macro amount in grams: a finite, non-negative number rounded to a whole
 * gram. Anything else becomes null so callers can drop it instead of storing a
 * value that would poison the totals. */
export function normalizeMacro(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  return rounded < 0 ? null : rounded;
}

/**
 * Accepts only a usable calorie count: a finite number that rounds to an
 * integer inside the supported per-meal range. Anything else returns null so
 * callers can reject the meal instead of storing a value that breaks totals.
 */
export function normalizeCalories(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;

  const rounded = Math.round(numeric);
  if (rounded < MIN_MEAL_CALORIES || rounded > MAX_MEAL_CALORIES) return null;
  return rounded;
}

/** Moves a portion count by one half step, staying inside the supported range. */
export function stepPortion(portion: number, delta: number): number {
  return Math.min(MAX_PORTION, Math.max(MIN_PORTION, portion + delta));
}

/** A portion count snapped to half steps inside the supported range, or null. */
export function normalizePortion(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;

  const portion = Math.round(numeric * 2) / 2;
  return portion >= MIN_PORTION && portion <= MAX_PORTION ? portion : null;
}

/** One food from a photo analysis: a name, the low/high range the server
 * estimated and the midpoint total a saved entry keeps. */
function normalizeEstimateItem(value: unknown): MealDraft | null {
  if (typeof value !== 'object' || value === null) return null;

  const raw = value as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 120) : '';
  const low = normalizeCalories(raw.minCalories);
  const high = normalizeCalories(raw.maxCalories);
  if (name.length === 0 || low === null || high === null) return null;

  const caloriesLow = Math.min(low, high);
  const caloriesHigh = Math.max(low, high);
  const protein = normalizeMacro(raw.protein);
  const carbs = normalizeMacro(raw.carbs);
  const fat = normalizeMacro(raw.fat);
  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients.filter((item): item is string => typeof item === 'string').slice(0, 8)
    : [];
  const confidenceValue =
    typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) ? raw.confidence : 0;

  return {
    name,
    calories: Math.round((caloriesLow + caloriesHigh) / 2),
    caloriesLow,
    caloriesHigh,
    protein: protein ?? 0,
    carbs: carbs ?? 0,
    fat: fat ?? 0,
    portion: 1,
    ingredients,
    confidence: Math.min(Math.max(confidenceValue, 0), 1),
  };
}

/** The names an /analyze error says the photo may show, joined into the one name
 * field of the meal editor, or '' when the server named nothing. */
export function guessedNameHint(value: unknown): string {
  if (!Array.isArray(value)) return '';

  const names = value
    .filter((item): item is string => typeof item === 'string')
    .map((name) => name.trim().slice(0, 120))
    .filter((name) => name.length > 0)
    .slice(0, MAX_ITEMS_PER_SCAN);

  return names.join(', ');
}

/** Turns an /analyze response into one draft per food on the plate, or null when
 * nothing usable came back. */
export function normalizeEstimate(value: unknown): MealDraft[] | null {
  if (typeof value !== 'object' || value === null) return null;

  const rawItems = (value as { items?: unknown }).items;
  if (!Array.isArray(rawItems)) return null;

  const items = rawItems
    .map(normalizeEstimateItem)
    .filter((item): item is MealDraft => item !== null)
    .slice(0, MAX_ITEMS_PER_SCAN);

  return items.length > 0 ? items : null;
}

/** An estimate scaled to the portions actually eaten, ready to save; null when
 * that portion would break the per-entry calorie limit. */
export function scaleEstimate(item: MealDraft, portion: number): MealDraft | null {
  const calories = normalizeCalories(item.calories * portion);
  if (calories === null) return null;

  // A range bound stops at the per-entry ceiling: a high end scaled past 5,000
  // kcal is clipped, not dropped, so the saved entry still shows a range.
  const bound = (value: number) =>
    Math.min(MAX_MEAL_CALORIES, Math.max(MIN_MEAL_CALORIES, Math.round(value * portion)));
  const macro = (value: number | undefined) => Math.max(0, Math.round((value ?? 0) * portion));

  return {
    ...item,
    calories,
    portion: normalizePortion(portion) ?? 1,
    caloriesLow: bound(item.caloriesLow ?? item.calories),
    caloriesHigh: bound(item.caloriesHigh ?? item.calories),
    protein: macro(item.protein),
    carbs: macro(item.carbs),
    fat: macro(item.fat),
  };
}

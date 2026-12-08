import AsyncStorage from '@react-native-async-storage/async-storage';

import { normalizeCalories, normalizePortion } from './nutrition';
import type { Meal } from './types';

const MEALS_KEY = 'food-scan:meals:v1';
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Meals stored before portions existed have no portion field at all. */
type StoredMeal = Omit<Meal, 'portion'> & { portion?: unknown };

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

export async function loadMeals(): Promise<Meal[]> {
  const raw = await AsyncStorage.getItem(MEALS_KEY);
  if (!raw) return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];

  return parsed
    .filter(isStoredMeal)
    .map((meal) => ({ ...meal, portion: normalizePortion(meal.portion) ?? 1 }))
    .sort((first, second) => first.createdAt.localeCompare(second.createdAt));
}

export async function saveMeals(meals: Meal[]): Promise<void> {
  await AsyncStorage.setItem(MEALS_KEY, JSON.stringify(meals));
}

const GOAL_KEY = 'food-scan:goal:v1';

export const DEFAULT_DAILY_GOAL = 2200;
export const MIN_DAILY_GOAL = 500;
export const MAX_DAILY_GOAL = 10000;

/** A usable daily goal: a whole number inside the supported range. Accepts the
 * stored string and the raw editor input; anything else returns null. */
export function normalizeDailyGoal(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;

  const goal = Math.round(numeric);
  return goal >= MIN_DAILY_GOAL && goal <= MAX_DAILY_GOAL ? goal : null;
}

export async function loadDailyGoal(): Promise<number> {
  const stored = await AsyncStorage.getItem(GOAL_KEY);
  return normalizeDailyGoal(stored) ?? DEFAULT_DAILY_GOAL;
}

export async function saveDailyGoal(goal: number): Promise<void> {
  await AsyncStorage.setItem(GOAL_KEY, String(goal));
}

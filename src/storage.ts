import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseMealLog } from './meal-log';
import type { Meal } from './types';

const MEALS_KEY = 'food-scan:meals:v1';
/** Where a stored value that could not be parsed is copied, so the next save does
 * not destroy the only copy of a log the user may still recover by hand. */
const UNREADABLE_KEY = 'food-scan:meals:v1:unreadable';

export async function loadMeals(): Promise<Meal[]> {
  const raw = await AsyncStorage.getItem(MEALS_KEY);
  if (!raw) return [];

  try {
    return parseMealLog(raw);
  } catch (error) {
    // Rethrow instead of returning []: an unreadable log must not pass for a day
    // on which nothing was eaten.
    await AsyncStorage.setItem(UNREADABLE_KEY, raw).catch((storeError) =>
      console.warn('Could not set aside the unreadable meal log', storeError),
    );
    throw error;
  }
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
